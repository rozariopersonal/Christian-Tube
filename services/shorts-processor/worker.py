#!/usr/bin/env python3
"""Shorts Processor Worker for ChristianApp.

Polls PostgreSQL ``ShortRequest`` jobs, downloads the requested clip slice from
YouTube via ``yt-dlp``, crops/encodes with ``ffmpeg``, uploads the resulting MP4
to YouTube via resumable OAuth upload, and completes publication either through
the backend internal webhook or direct PostgreSQL updates.
"""

from __future__ import annotations

import dataclasses
import datetime
import json
import logging
import math
import os
import re
import shutil
import signal
import subprocess
import tempfile
import threading
import urllib.parse
import uuid
from pathlib import Path
from typing import Any, Mapping

import psycopg2
import requests

logging.basicConfig(
    level=os.environ.get("LOG_LEVEL", "INFO"),
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
log = logging.getLogger("shorts-processor")

YOUTUBE_TOKEN_URL = "https://oauth2.googleapis.com/token"
YOUTUBE_RESUMABLE_UPLOAD_URL = (
    "https://www.googleapis.com/upload/youtube/v3/videos"
    "?uploadType=resumable&part=snippet,status"
)
DEFAULT_CUSTOM_CHANNEL_ID = "UCSaJppP4zb2vivjxYfTqOKw"
MAX_TITLE_LENGTH = 100
MAX_DESCRIPTION_LENGTH = 5000
STALE_CLAIM_INTERVAL = "30 minutes"
QUOTA_DEFER_INTERVAL = "5 hours"

PERMANENT_ERROR_MARKERS: tuple[str, ...] = (
    "this video is not available",
    "video unavailable",
    "has been removed by the uploader",
    "this video has been removed",
    "this video is private",
    "video is private",
    "private video",
    "sign in to confirm your age",
    "video is age-restricted",
    "not available in your country",
    "may not be available in your country",
    "content is not available",
    "unsupported url",
    "this video does not exist",
    "the video is currently unavailable",
    "invalid video id",
    "video id not found",
    "no video id",
    "video not found",
    "isn't available for playback",
    "playback on other websites",
    "watch on youtube",
    "copyright",
    "taken down",
)

LIBPQ_PARAMS = {
    "host", "port", "dbname", "user", "password", "sslmode", "sslcert",
    "sslkey", "sslrootcert", "sslcrl", "sslcrldir", "connect_timeout",
    "application_name", "fallback_application_name", "client_encoding",
    "options", "keepalives", "keepalives_idle", "keepalives_interval",
    "keepalives_count", "target_session_attrs", "channel_binding",
    "replication", "gssencmode", "krbsrvname", "gsslib", "service",
    "requiressl", "sslcompression",
}

DEFAULT_SHORT_REQUEST_COLS: frozenset[str] = frozenset({
    "id",
    "status",
    "userId",
    "userEmail",
    "creatorName",
    "sourceVideoId",
    "sourceVideoTitle",
    "sourceVideoThumbnail",
    "sourceChannelId",
    "sourceChannelName",
    "sourceChannelThumbnail",
    "language",
    "category",
    "title",
    "description",
    "clipStartTime",
    "clipEndTime",
    "durationSeconds",
    "cropOffsetX",
    "framingMode",
    "publishedYoutubeId",
    "errorMessage",
    "attempts",
    "claimedAt",
    "nextRetryAt",
    "processedAt",
    "createdAt",
    "updatedAt",
})


class QuotaExceededError(RuntimeError):
    """Raised when YouTube Data API rejects an upload due to quota exhaustion."""


class PermanentFailureError(RuntimeError):
    """Raised when a job error is terminal and should not be retried."""


@dataclasses.dataclass
class Config:
    database_url: str
    youtube_client_id: str = ""
    youtube_client_secret: str = ""
    youtube_refresh_token: str = ""
    custom_channel_id: str = DEFAULT_CUSTOM_CHANNEL_ID
    default_privacy: str = "unlisted"
    poll_seconds: int = 15
    work_dir: Path = Path("/work")
    backend_internal_url: str = ""
    internal_worker_secret: str = ""
    ytdlp_cookies_file: str = ""
    daily_quota_units: int = 10000
    upload_cost_units: int = 1600
    max_attempts: int = 3


def _parse_int_env(env: Mapping[str, str], name: str, default: int, minimum: int = 1) -> int:
    raw = (env.get(name) or "").strip()
    if not raw:
        return default
    try:
        return max(minimum, int(raw))
    except ValueError:
        log.warning("Invalid integer for %s=%r; using default %d", name, raw, default)
        return default


def load_config(environ: Mapping[str, str] | None = None) -> Config:
    """Loads worker configuration from environment variables."""
    env = os.environ if environ is None else environ

    def _get(name: str, default: str = "") -> str:
        return (env.get(name) or default).strip()

    privacy = _get("SHORTS_DEFAULT_PRIVACY", "unlisted").lower()
    if privacy not in {"public", "unlisted", "private"}:
        log.warning("Unsupported SHORTS_DEFAULT_PRIVACY=%r; defaulting to 'unlisted'", privacy)
        privacy = "unlisted"

    return Config(
        database_url=_get("DATABASE_URL"),
        youtube_client_id=_get("YOUTUBE_CLIENT_ID"),
        youtube_client_secret=_get("YOUTUBE_CLIENT_SECRET"),
        youtube_refresh_token=_get("YOUTUBE_REFRESH_TOKEN"),
        custom_channel_id=_get("SHORTS_CUSTOM_CHANNEL_ID", DEFAULT_CUSTOM_CHANNEL_ID) or DEFAULT_CUSTOM_CHANNEL_ID,
        default_privacy=privacy,
        poll_seconds=_parse_int_env(env, "SHORTS_POLL_SECONDS", 15, minimum=1),
        work_dir=Path(_get("SHORTS_WORK_DIR", "/work") or "/work"),
        backend_internal_url=_get("BACKEND_INTERNAL_URL").rstrip("/"),
        internal_worker_secret=_get("INTERNAL_WORKER_SECRET"),
        ytdlp_cookies_file=_get("YTDLP_COOKIES_FILE"),
        daily_quota_units=_parse_int_env(env, "SHORTS_DAILY_QUOTA_UNITS", 10000, minimum=1),
        upload_cost_units=_parse_int_env(env, "SHORTS_UPLOAD_COST_UNITS", 1600, minimum=1),
        max_attempts=_parse_int_env(env, "SHORTS_MAX_ATTEMPTS", 3, minimum=1),
    )


def sanitize_db_url(url: str) -> str:
    """Strips Prisma-specific query parameters (e.g. schema, pgbouncer) unsupported by psycopg2."""
    parsed = urllib.parse.urlsplit(url)
    if not parsed.query:
        return url
    q = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
    keep = [f"{k}={v[0]}" for k, v in q.items() if k.lower() in LIBPQ_PARAMS]
    return urllib.parse.urlunsplit(
        (parsed.scheme, parsed.netloc, parsed.path, "&".join(keep), parsed.fragment)
    )


def _safe_float(value: Any, default: float = 0.0) -> float:
    if value is None:
        return default
    try:
        parsed = float(value)
        return parsed if math.isfinite(parsed) else default
    except (TypeError, ValueError):
        return default


def _req_field(req: Mapping[str, Any], *keys: str, default: Any = None) -> Any:
    for key in keys:
        if key in req and req[key] is not None:
            return req[key]
    return default


def build_crop_filter(framing_mode: str, crop_offset_x: float = 0.0) -> str:
    """Returns the ffmpeg video filter string for the requested framing mode."""
    mode = (framing_mode or "portrait9x16").strip()
    if mode == "landscape16x9":
        return "scale=-2:720"
    val = max(-1.0, min(1.0, _safe_float(crop_offset_x, 0.0)))
    offset = f"{val:.3f}"
    return (
        f"crop=ih*9/16:ih:(iw-ih*9/16)/2*(1+{offset}):0,"
        "scale=720:1280:force_original_aspect_ratio=decrease,"
        "pad=720:1280:(ow-iw)/2:(oh-ih)/2"
    )


def build_youtube_metadata(req: dict[str, Any], privacy_status: str = "unlisted") -> dict[str, Any]:
    """Builds the YouTube Data API v3 upload snippet and status payload with CT_META."""
    raw_title = _req_field(req, "title", default="")
    clean_title = re.sub(r"\s+", " ", str(raw_title)).strip()
    clean_title = re.sub(r"(?:\s*#shorts)+\s*$", "", clean_title, flags=re.IGNORECASE).strip()
    if not clean_title:
        clean_title = "Inspirational Christian Clip"

    suffix = " #Shorts"
    max_base_len = MAX_TITLE_LENGTH - len(suffix)
    if len(clean_title) > max_base_len:
        safe_title = f"{clean_title[:max_base_len - 3].rstrip()}...{suffix}"
    else:
        safe_title = f"{clean_title}{suffix}"

    source_video_id = _req_field(req, "sourceVideoId", "source_video_id")
    source_channel_id = _req_field(req, "sourceChannelId", "source_channel_id")
    source_channel_name = _req_field(req, "sourceChannelName", "source_channel_name")
    language = _req_field(req, "language")
    creator_user_id = _req_field(req, "creatorUserId", "userId", "creator_user_id", "user_id")
    creator_name = _req_field(req, "creatorName", "creator_name", default="Anonymous") or "Anonymous"
    start_time = _safe_float(_req_field(req, "clipStartTime", "startTime", "clip_start_time", "start_time"), 0.0)
    end_time = _safe_float(_req_field(req, "clipEndTime", "endTime", "clip_end_time", "end_time"), 0.0)
    crop_offset_x = _safe_float(_req_field(req, "cropOffsetX", "crop_offset_x"), 0.0)

    meta_payload = {
        "sourceVideoId": source_video_id,
        "sourceChannelId": source_channel_id,
        "sourceChannelName": source_channel_name,
        "language": language,
        "creatorUserId": creator_user_id,
        "creatorName": creator_name,
        "startTime": start_time,
        "endTime": end_time,
        "cropOffsetX": crop_offset_x,
        "isCustomShort": True,
    }
    meta_json = json.dumps(meta_payload, ensure_ascii=False).replace("-->", "-- >")
    ct_meta_comment = f"<!-- CT_META: {meta_json} -->"

    footer_lines = [
        "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
        "✂️ Clipped via ChristianApp",
        f"📺 Channel: {source_channel_name}" if source_channel_name else "",
        f"👤 Clipped by: {creator_name}" if creator_name else "",
        f"📖 Original Video: https://www.youtube.com/watch?v={source_video_id}" if source_video_id else "",
        "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
        "#Shorts #ChristianApp #Faith #Sermon",
        "",
        ct_meta_comment,
    ]
    # Preserve non-empty lines plus the single blank spacer before CT_META.
    filtered_footer = [line for line in footer_lines[:-2] if line] + ["", ct_meta_comment]
    footer_text = "\n".join(filtered_footer)

    user_desc = str(_req_field(req, "description", default="") or "").strip() or clean_title
    separator = "\n\n"
    max_body_len = max(0, MAX_DESCRIPTION_LENGTH - len(footer_text) - len(separator))
    if len(user_desc) > max_body_len:
        user_desc = f"{user_desc[:max(0, max_body_len - 3)].rstrip()}..." if max_body_len >= 3 else ""
    description = f"{user_desc}{separator}{footer_text}".strip()

    privacy = (privacy_status or "unlisted").strip().lower()
    if privacy not in {"public", "unlisted", "private"}:
        privacy = "unlisted"

    return {
        "snippet": {
            "title": safe_title,
            "description": description,
            "categoryId": "22",
            "tags": ["Shorts", "Christian", "Sermon", "Faith"],
        },
        "status": {
            "privacyStatus": privacy,
            "selfDeclaredMadeForKids": False,
        },
    }


def is_permanent_failure(error_text: str) -> bool:
    """True when the error indicates the source video can never be re-downloaded."""
    if not error_text:
        return False
    lowered = error_text.lower()
    return any(marker in lowered for marker in PERMANENT_ERROR_MARKERS)


def _extract_response_error_reason(resp: requests.Response) -> str:
    try:
        payload = resp.json()
    except Exception:
        return ""
    err = payload.get("error") if isinstance(payload, dict) else None
    if isinstance(err, dict):
        errors = err.get("errors")
        if isinstance(errors, list):
            reasons = [str(item.get("reason", "")) for item in errors if isinstance(item, dict)]
            if reasons:
                return ",".join(reasons)
        return str(err.get("message") or "")
    return ""


def _is_youtube_quota_error(resp: requests.Response) -> bool:
    if resp.status_code != 403:
        return False
    combined = f"{_extract_response_error_reason(resp)} {resp.text[:500]}".lower()
    return "quotaexceeded" in combined or "uploadlimitexceeded" in combined or "dailylimitexceeded" in combined


def _row_to_dict(cur: Any, row: Any) -> dict[str, Any]:
    if isinstance(row, dict):
        return dict(row)
    cols = [desc[0] for desc in (getattr(cur, "description", None) or [])]
    if cols and len(cols) == len(row):
        return dict(zip(cols, row))
    raise RuntimeError("Cannot map ShortRequest row without cursor column metadata")


class ShortsDatabase:
    """PostgreSQL data access layer for ShortRequest claiming, quota, and completion."""

    def __init__(self, url: str):
        self.url = url
        self.conn = psycopg2.connect(sanitize_db_url(url), connect_timeout=30)
        self.conn.autocommit = False
        self.short_request_cols: set[str] = set(DEFAULT_SHORT_REQUEST_COLS)

    def close(self) -> None:
        try:
            self.conn.close()
        except Exception:
            pass

    def rollback(self) -> None:
        try:
            self.conn.rollback()
        except Exception:
            pass

    def table_exists(self) -> bool:
        with self.conn.cursor() as cur:
            cur.execute("""SELECT to_regclass('"ShortRequest"')""")
            row = cur.fetchone()
        self.conn.commit()
        return bool(row and row[0])

    def refresh_short_request_columns(self) -> set[str]:
        with self.conn.cursor() as cur:
            cur.execute(
                """SELECT column_name
                   FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = 'ShortRequest'"""
            )
            rows = cur.fetchall()
        self.conn.commit()
        if rows:
            self.short_request_cols = {r[0] for r in rows}
        return self.short_request_cols

    def _error_column(self) -> str:
        for candidate in ("errorMessage", "lastError", "error"):
            if candidate in self.short_request_cols:
                return candidate
        return "errorMessage"

    def _published_id_column(self) -> str | None:
        for candidate in ("publishedYoutubeId", "youtubeVideoId"):
            if candidate in self.short_request_cols:
                return candidate
        return None

    def _update_short_request(
        self,
        cur: Any,
        request_id: str,
        assignments: list[tuple[str, Any]],
        raw_assignments: list[str] | None = None,
    ) -> None:
        set_parts: list[str] = []
        params: list[Any] = []
        for col, val in assignments:
            set_parts.append(f'"{col}" = %s')
            params.append(val)
        for expr in raw_assignments or []:
            set_parts.append(expr)
        if "updatedAt" in self.short_request_cols:
            set_parts.append('"updatedAt" = NOW()')
        params.append(request_id)
        cur.execute(
            f'UPDATE "ShortRequest" SET {", ".join(set_parts)} WHERE "id" = %s',
            tuple(params),
        )

    def recover_stale_jobs(self, max_attempts: int) -> int:
        """Resets stale PROCESSING/UPLOADING rows claimed over 30 minutes ago."""
        err_col = self._error_column()
        updated_clause = ', "updatedAt" = NOW()' if "updatedAt" in self.short_request_cols else ""
        sql = f"""
            UPDATE "ShortRequest"
            SET "status" = CASE WHEN COALESCE("attempts", 0) < %s THEN 'PENDING' ELSE 'FAILED' END,
                "claimedAt" = NULL,
                "{err_col}" = CASE
                  WHEN COALESCE("attempts", 0) < %s THEN "{err_col}"
                  ELSE COALESCE(NULLIF("{err_col}", ''), 'Worker timed out before completion')
                END{updated_clause}
            WHERE "status" IN ('PROCESSING', 'UPLOADING')
              AND "claimedAt" < NOW() - INTERVAL '{STALE_CLAIM_INTERVAL}'
        """
        with self.conn.cursor() as cur:
            cur.execute(sql, (max_attempts, max_attempts))
            count = cur.rowcount or 0
        self.conn.commit()
        if count:
            log.info("Recovered %d stale ShortRequest row(s)", count)
        return count

    def claim_next_job(self) -> dict[str, Any] | None:
        """Atomically claims the oldest PENDING or due QUOTA_DEFERRED ShortRequest."""
        with self.conn.cursor() as cur:
            cur.execute(
                """SELECT * FROM "ShortRequest"
                   WHERE status = 'PENDING'
                      OR (status = 'QUOTA_DEFERRED' AND "nextRetryAt" <= NOW())
                   ORDER BY "createdAt" ASC
                   FOR UPDATE SKIP LOCKED
                   LIMIT 1"""
            )
            row = cur.fetchone()
            if not row:
                self.conn.commit()
                return None
            req = _row_to_dict(cur, row)
            updated_clause = ', "updatedAt" = NOW()' if "updatedAt" in self.short_request_cols else ""
            cur.execute(
                f"""UPDATE "ShortRequest"
                    SET status = 'PROCESSING',
                        "claimedAt" = NOW(),
                        attempts = COALESCE(attempts, 0) + 1{updated_clause}
                    WHERE "id" = %s""",
                (req["id"],),
            )
        self.conn.commit()
        req["status"] = "PROCESSING"
        req["attempts"] = int(req.get("attempts") or 0) + 1
        return req

    def check_quota_available(self, daily_quota_units: int, upload_cost_units: int) -> tuple[bool, int]:
        """Checks DailyQuotaLog for today's UTC date and returns (allowed, remaining_units)."""
        today_utc = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d")
        with self.conn.cursor() as cur:
            cur.execute(
                """SELECT "unitsConsumed", "unitsLimit"
                   FROM "DailyQuotaLog"
                   WHERE "date" = %s""",
                (today_utc,),
            )
            row = cur.fetchone()
        self.conn.commit()
        if not row:
            remaining = daily_quota_units
            return remaining >= upload_cost_units, remaining
        consumed = int(row[0] or 0)
        limit = int(row[1] or daily_quota_units)
        remaining = max(0, limit - consumed)
        return remaining >= upload_cost_units, remaining

    def defer_for_quota(self, request_id: str, message: str = "Daily YouTube upload quota reached") -> None:
        """Marks a job QUOTA_DEFERRED for 5 hours without consuming a retry attempt."""
        err_col = self._error_column()
        with self.conn.cursor() as cur:
            self._update_short_request(
                cur,
                request_id,
                assignments=[
                    ("status", "QUOTA_DEFERRED"),
                    ("claimedAt", None),
                    (err_col, message[:2000]),
                ],
                raw_assignments=[
                    f'"nextRetryAt" = NOW() + INTERVAL \'{QUOTA_DEFER_INTERVAL}\'',
                    'attempts = GREATEST(0, COALESCE(attempts, 1) - 1)',
                ],
            )
        self.conn.commit()

    def mark_uploading(self, request_id: str) -> None:
        with self.conn.cursor() as cur:
            self._update_short_request(cur, request_id, assignments=[("status", "UPLOADING")])
        self.conn.commit()

    def mark_transient_failure(
        self,
        request_id: str,
        error: str,
        attempts: int,
        max_attempts: int,
    ) -> str:
        """Defers with exponential backoff if attempts remain; otherwise marks FAILED."""
        err_col = self._error_column()
        truncated = (error or "Unknown transient error")[:2000]
        if attempts < max_attempts:
            backoff_seconds = min(3600, 60 * (2 ** max(0, attempts - 1)))
            with self.conn.cursor() as cur:
                updated_clause = ', "updatedAt" = NOW()' if "updatedAt" in self.short_request_cols else ""
                cur.execute(
                    f"""UPDATE "ShortRequest"
                        SET status = 'QUOTA_DEFERRED',
                            "nextRetryAt" = NOW() + (%s * INTERVAL '1 second'),
                            "claimedAt" = NULL,
                            "{err_col}" = %s{updated_clause}
                        WHERE "id" = %s""",
                    (backoff_seconds, truncated, request_id),
                )
            self.conn.commit()
            return "QUOTA_DEFERRED"

        self.mark_permanent_failure(request_id, truncated)
        return "FAILED"

    def mark_permanent_failure(self, request_id: str, error: str) -> None:
        err_col = self._error_column()
        with self.conn.cursor() as cur:
            self._update_short_request(
                cur,
                request_id,
                assignments=[
                    ("status", "FAILED"),
                    ("claimedAt", None),
                    ("nextRetryAt", None),
                    (err_col, (error or "Failed")[:2000]),
                ],
            )
        self.conn.commit()

    def complete_directly(
        self,
        req: dict[str, Any],
        youtube_video_id: str,
        metadata: dict[str, Any],
        duration_seconds: int,
        cfg: Config,
    ) -> None:
        """Direct Postgres fallback completion: Video + ShortCreation + DailyQuotaLog + ShortRequest."""
        source_video_id = _req_field(req, "sourceVideoId", "source_video_id")
        channel_id = _req_field(req, "sourceChannelId", "source_channel_id")
        channel_name = _req_field(req, "sourceChannelName", "source_channel_name")
        channel_thumbnail: str | None = _req_field(req, "sourceChannelThumbnail", "source_channel_thumbnail")
        language: str | None = _req_field(req, "language")
        category: str | None = _req_field(req, "category")

        creator_user_id = _req_field(req, "creatorUserId", "userId", "creator_user_id", "user_id")
        creator_name = _req_field(req, "creatorName", "creator_name")
        creator_email = _req_field(req, "creatorEmail", "userEmail", "creator_email", "user_email")
        start_time = _safe_float(_req_field(req, "clipStartTime", "startTime", "clip_start_time", "start_time"), 0.0)
        end_time = _safe_float(_req_field(req, "clipEndTime", "endTime", "clip_end_time", "end_time"), 0.0)
        crop_offset_x = _safe_float(_req_field(req, "cropOffsetX", "crop_offset_x"), 0.0)

        snippet = metadata.get("snippet") or {}
        title = snippet.get("title") or _req_field(req, "title", default="Christian Short #Shorts")
        description = snippet.get("description") or ""
        thumbnail = _req_field(req, "thumbnail") or f"https://img.youtube.com/vi/{youtube_video_id}/hqdefault.jpg"
        today_utc = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d")

        with self.conn.cursor() as cur:
            if source_video_id and (not channel_id or not channel_name or not language or not category):
                cur.execute(
                    """SELECT v."channelId", v."channelName", v."channelThumbnail", v."category",
                              c."name", c."thumbnail", c."category", c."language"
                       FROM "Video" v
                       LEFT JOIN "Channel" c ON c."id" = v."channelId"
                       WHERE v."id" = %s
                       LIMIT 1""",
                    (source_video_id,),
                )
                src_row = cur.fetchone()
                if src_row:
                    channel_id = channel_id or src_row[0]
                    channel_name = channel_name or src_row[1] or src_row[4]
                    channel_thumbnail = channel_thumbnail or src_row[2] or src_row[5]
                    category = category or src_row[3] or src_row[6]
                    language = language or src_row[7]

            channel_id = channel_id or cfg.custom_channel_id or DEFAULT_CUSTOM_CHANNEL_ID
            channel_name = channel_name or "Community Shorts"
            category = category or "General"

            if channel_id and not channel_thumbnail:
                cur.execute(
                    """SELECT "name", "thumbnail", "category", "language" FROM "Channel" WHERE "id" = %s LIMIT 1""",
                    (channel_id,),
                )
                ch_row = cur.fetchone()
                if ch_row:
                    channel_name = channel_name or ch_row[0]
                    channel_thumbnail = ch_row[1] or channel_thumbnail
                    category = category or ch_row[2]
                    language = language or ch_row[3]

            cur.execute(
                """INSERT INTO "Channel" ("id", "name", "thumbnail", "category", "language", "isActive", "createdAt", "updatedAt")
                   VALUES (%s, %s, %s, %s, %s, TRUE, NOW(), NOW())
                   ON CONFLICT ("id") DO NOTHING""",
                (channel_id, channel_name, channel_thumbnail, category, language),
            )

            video_metadata = json.dumps({
                "language": language,
                "isCustomShort": True,
                "hostedChannelId": cfg.custom_channel_id or DEFAULT_CUSTOM_CHANNEL_ID,
            })

            cur.execute(
                """INSERT INTO "Video" (
                     "id", "type", "mediaKind", "title", "description", "thumbnail",
                     "channelId", "channelName", "channelThumbnail", "publishedAt",
                     "duration", "viewCount", "tags", "category", "metadata",
                     "creatorUserId", "creatorName", "creatorEmail", "sourceVideoId",
                     "clipStartTime", "clipEndTime", "cropOffsetX", "clippedAt",
                     "createdAt", "updatedAt"
                   )
                   VALUES (
                     %s, 'SHORT', 'SHORT', %s, %s, %s,
                     %s, %s, %s, NOW(),
                     %s, 0, ARRAY['#Shorts', 'Christian']::text[], %s, %s::jsonb,
                     %s, %s, %s, %s,
                     %s, %s, %s, NOW(),
                     NOW(), NOW()
                   )
                   ON CONFLICT ("id") DO UPDATE SET
                     "type" = 'SHORT',
                     "mediaKind" = 'SHORT',
                     "title" = EXCLUDED."title",
                     "description" = EXCLUDED."description",
                     "thumbnail" = EXCLUDED."thumbnail",
                     "channelId" = COALESCE(EXCLUDED."channelId", "Video"."channelId"),
                     "channelName" = EXCLUDED."channelName",
                     "channelThumbnail" = COALESCE(EXCLUDED."channelThumbnail", "Video"."channelThumbnail"),
                     "duration" = EXCLUDED."duration",
                     "category" = COALESCE(EXCLUDED."category", "Video"."category"),
                     "metadata" = COALESCE("Video"."metadata", '{}'::jsonb) || EXCLUDED."metadata",
                     "creatorUserId" = COALESCE(EXCLUDED."creatorUserId", "Video"."creatorUserId"),
                     "creatorName" = COALESCE(EXCLUDED."creatorName", "Video"."creatorName"),
                     "creatorEmail" = COALESCE(EXCLUDED."creatorEmail", "Video"."creatorEmail"),
                     "sourceVideoId" = COALESCE(EXCLUDED."sourceVideoId", "Video"."sourceVideoId"),
                     "clipStartTime" = EXCLUDED."clipStartTime",
                     "clipEndTime" = EXCLUDED."clipEndTime",
                     "cropOffsetX" = EXCLUDED."cropOffsetX",
                     "clippedAt" = NOW(),
                     "updatedAt" = NOW()""",
                (
                    youtube_video_id,
                    title,
                    description,
                    thumbnail,
                    channel_id,
                    channel_name,
                    channel_thumbnail,
                    f"PT{max(1, int(duration_seconds))}S",
                    category,
                    video_metadata,
                    creator_user_id,
                    creator_name,
                    creator_email,
                    source_video_id,
                    start_time,
                    end_time,
                    crop_offset_x,
                ),
            )

            short_creation_user_id = None
            if creator_user_id:
                cur.execute("""SELECT 1 FROM "User" WHERE "id" = %s LIMIT 1""", (creator_user_id,))
                if cur.fetchone():
                    short_creation_user_id = creator_user_id

            cur.execute(
                """INSERT INTO "ShortCreation" (
                     "id", "userId", "userEmail", "creatorName", "youtubeVideoId",
                     "sourceVideoId", "title", "description", "thumbnail",
                     "durationSeconds", "clipStartTime", "clipEndTime", "cropOffsetX",
                     "createdAt", "updatedAt"
                   )
                   VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, NOW(), NOW())
                   ON CONFLICT ("youtubeVideoId") DO UPDATE SET
                     "userId" = COALESCE(EXCLUDED."userId", "ShortCreation"."userId"),
                     "userEmail" = COALESCE(EXCLUDED."userEmail", "ShortCreation"."userEmail"),
                     "creatorName" = COALESCE(EXCLUDED."creatorName", "ShortCreation"."creatorName"),
                     "sourceVideoId" = COALESCE(EXCLUDED."sourceVideoId", "ShortCreation"."sourceVideoId"),
                     "title" = EXCLUDED."title",
                     "description" = EXCLUDED."description",
                     "thumbnail" = COALESCE(EXCLUDED."thumbnail", "ShortCreation"."thumbnail"),
                     "durationSeconds" = EXCLUDED."durationSeconds",
                     "clipStartTime" = EXCLUDED."clipStartTime",
                     "clipEndTime" = EXCLUDED."clipEndTime",
                     "cropOffsetX" = EXCLUDED."cropOffsetX",
                     "updatedAt" = NOW()""",
                (
                    str(uuid.uuid4()),
                    short_creation_user_id,
                    creator_email,
                    creator_name,
                    youtube_video_id,
                    source_video_id,
                    title,
                    description,
                    thumbnail,
                    max(1, int(duration_seconds)),
                    start_time,
                    end_time,
                    crop_offset_x,
                ),
            )

            cur.execute(
                """INSERT INTO "DailyQuotaLog" ("date", "unitsConsumed", "unitsLimit", "lastUpdated")
                   VALUES (%s, %s, %s, NOW())
                   ON CONFLICT ("date") DO UPDATE SET
                     "unitsConsumed" = "DailyQuotaLog"."unitsConsumed" + EXCLUDED."unitsConsumed",
                     "lastUpdated" = NOW()""",
                (today_utc, cfg.upload_cost_units, cfg.daily_quota_units),
            )

            err_col = self._error_column()
            assignments: list[tuple[str, Any]] = [
                ("status", "PUBLISHED"),
                ("claimedAt", None),
                ("nextRetryAt", None),
                (err_col, None),
            ]
            pub_col = self._published_id_column()
            if pub_col:
                assignments.append((pub_col, youtube_video_id))
            raw_assignments = ['"processedAt" = NOW()'] if "processedAt" in self.short_request_cols else []
            self._update_short_request(cur, req["id"], assignments=assignments, raw_assignments=raw_assignments)
        self.conn.commit()


def sweep_stale_work_dirs(work_dir: Path) -> int:
    """Removes orphaned short_* temp directories left behind by abrupt shutdowns."""
    removed = 0
    if not work_dir.exists():
        return 0
    for entry in work_dir.iterdir():
        if entry.is_dir() and entry.name.startswith("short_"):
            try:
                shutil.rmtree(entry, ignore_errors=True)
                removed += 1
            except Exception as exc:
                log.warning("Could not remove stale work dir %s: %s", entry, exc)
    if removed:
        log.info("Swept %d stale short_* temp director(y/ies) from %s", removed, work_dir)
    return removed


def _find_downloaded_file(job_dir: Path, prefix: str) -> Path | None:
    ignored_suffixes = (".part", ".ytdl", ".info.json", ".description", ".annotations.xml")
    candidates = [
        p for p in sorted(job_dir.glob(f"{prefix}.*"))
        if p.is_file()
        and not any(p.name.endswith(sfx) for sfx in ignored_suffixes)
        and p.stat().st_size > 0
    ]
    return candidates[0] if candidates else None


def download_clip(
    source_video_id: str,
    start_time: float,
    end_time: float,
    job_dir: Path,
    cookies_file: str = "",
) -> tuple[Path, bool]:
    """Downloads a trimmed section via yt-dlp, falling back to full download on section error.

    Returns ``(downloaded_path, is_trimmed)`` where ``is_trimmed`` is True if
    ``--download-sections`` already sliced the clip, or False when a full video
    was downloaded and requires ``ffmpeg -ss`` seeking.
    """
    clean_id = (source_video_id or "").strip()
    if not clean_id or clean_id.startswith("-"):
        raise PermanentFailureError(f"Invalid video ID: {source_video_id!r}")
    if not math.isfinite(start_time) or not math.isfinite(end_time) or end_time <= start_time:
        raise PermanentFailureError(f"Invalid clip timestamps: start={start_time}, end={end_time}")

    start = max(0.0, start_time)
    url = f"https://www.youtube.com/watch?v={clean_id}"
    cookie_args: list[str] = []
    if cookies_file and Path(cookies_file).is_file():
        cookie_args = ["--cookies", cookies_file]

    format_spec = "bestvideo[height<=1080]+bestaudio/best[height<=1080]/best"
    section_cmd = [
        "yt-dlp",
        "--no-playlist",
        "--no-progress",
        "--download-sections", f"*{start:.3f}-{end_time:.3f}",
        "--force-keyframes-at-cuts",
        "-f", format_spec,
        "--merge-output-format", "mp4",
        *cookie_args,
        "-o", str(job_dir / "clip.%(ext)s"),
        "--",
        url,
    ]
    res = subprocess.run(section_cmd, capture_output=True, text=True, timeout=600)
    if res.returncode == 0:
        clip_path = _find_downloaded_file(job_dir, "clip")
        if clip_path is not None:
            return clip_path, True

    section_err = (res.stderr or res.stdout or "").strip()
    if is_permanent_failure(section_err):
        raise PermanentFailureError(section_err[-1000:] or "Source video unavailable")

    log.warning(
        "yt-dlp --download-sections failed for %s (%s); falling back to full download",
        clean_id,
        section_err[-200:] or f"exit={res.returncode}",
    )
    for leftover in job_dir.glob("clip.*"):
        leftover.unlink(missing_ok=True)

    full_cmd = [
        "yt-dlp",
        "--no-playlist",
        "--no-progress",
        "-f", format_spec,
        "--merge-output-format", "mp4",
        *cookie_args,
        "-o", str(job_dir / "full.%(ext)s"),
        "--",
        url,
    ]
    full_res = subprocess.run(full_cmd, capture_output=True, text=True, timeout=1800)
    if full_res.returncode == 0:
        full_path = _find_downloaded_file(job_dir, "full")
        if full_path is not None:
            return full_path, False

    full_err = (full_res.stderr or full_res.stdout or section_err or "yt-dlp failed").strip()
    if is_permanent_failure(full_err):
        raise PermanentFailureError(full_err[-1000:])
    raise RuntimeError(f"yt-dlp download failed: {full_err[-1000:]}")


def encode_clip(
    source_path: Path,
    output_path: Path,
    framing_mode: str,
    crop_offset_x: float,
    start_time: float,
    end_time: float,
    is_trimmed: bool,
) -> Path:
    """Crops and transcodes the downloaded video into a faststart H.264/AAC MP4."""
    duration = end_time - start_time
    if duration <= 0:
        raise PermanentFailureError(f"Invalid clip duration: {duration}")

    crop_filter = build_crop_filter(framing_mode, crop_offset_x)
    cmd: list[str] = ["ffmpeg", "-y"]
    if not is_trimmed:
        cmd.extend(["-ss", f"{max(0.0, start_time):.3f}"])
    cmd.extend([
        "-i", str(source_path),
        "-t", f"{duration:.3f}",
        "-vf", crop_filter,
        "-c:v", "libx264", "-preset", "fast", "-crf", "23",
        "-c:a", "aac", "-b:a", "128k",
        "-movflags", "+faststart",
        "-pix_fmt", "yuv420p",
        str(output_path),
    ])
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    if res.returncode != 0:
        err = (res.stderr or res.stdout or "").strip()
        raise RuntimeError(f"ffmpeg encode failed (exit {res.returncode}): {err[-1000:]}")
    if not output_path.exists() or output_path.stat().st_size == 0:
        raise RuntimeError(f"ffmpeg produced missing or empty output: {output_path}")
    return output_path


def refresh_access_token(session: requests.Session, cfg: Config) -> str:
    """Exchanges the configured YouTube OAuth refresh token for an access token."""
    if not cfg.youtube_client_id or not cfg.youtube_client_secret or not cfg.youtube_refresh_token:
        raise RuntimeError(
            "YouTube OAuth credentials (YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, "
            "YOUTUBE_REFRESH_TOKEN) are required to upload Shorts"
        )
    resp = session.post(
        YOUTUBE_TOKEN_URL,
        data={
            "client_id": cfg.youtube_client_id,
            "client_secret": cfg.youtube_client_secret,
            "refresh_token": cfg.youtube_refresh_token,
            "grant_type": "refresh_token",
        },
        timeout=20,
    )
    if resp.status_code >= 400:
        raise RuntimeError(f"YouTube OAuth token refresh failed: HTTP {resp.status_code} {resp.text[:300]}")
    data = resp.json() or {}
    token = (data.get("access_token") or "").strip()
    if not token:
        raise RuntimeError("YouTube OAuth token response missing access_token")
    return token


def upload_to_youtube(
    session: requests.Session,
    mp4_path: Path,
    metadata: dict[str, Any],
    cfg: Config,
) -> str:
    """Uploads an MP4 via YouTube Resumable Upload API and returns the new youtubeVideoId."""
    access_token = refresh_access_token(session, cfg)
    file_size = mp4_path.stat().st_size

    init_resp = session.post(
        YOUTUBE_RESUMABLE_UPLOAD_URL,
        json=metadata,
        headers={
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json; charset=UTF-8",
            "X-Upload-Content-Type": "video/mp4",
            "X-Upload-Content-Length": str(file_size),
        },
        timeout=30,
    )
    if _is_youtube_quota_error(init_resp):
        raise QuotaExceededError(f"YouTube quota exceeded during upload initiation: {init_resp.text[:300]}")
    if init_resp.status_code not in (200, 201):
        raise RuntimeError(
            f"YouTube resumable upload initiation failed: HTTP {init_resp.status_code} {init_resp.text[:300]}"
        )

    upload_url = init_resp.headers.get("Location") or init_resp.headers.get("location")
    if not upload_url:
        raise RuntimeError("YouTube resumable upload response missing Location header")

    with open(mp4_path, "rb") as mp4_file:
        put_resp = session.put(
            upload_url,
            data=mp4_file,
            headers={
                "Content-Type": "video/mp4",
                "Content-Length": str(file_size),
            },
            timeout=600,
        )
    if _is_youtube_quota_error(put_resp):
        raise QuotaExceededError(f"YouTube quota exceeded during binary upload: {put_resp.text[:300]}")
    if put_resp.status_code not in (200, 201):
        raise RuntimeError(
            f"YouTube binary upload failed: HTTP {put_resp.status_code} {put_resp.text[:300]}"
        )

    body = put_resp.json() or {}
    youtube_video_id = str(body.get("id") or "").strip()
    if not youtube_video_id:
        raise RuntimeError("YouTube upload succeeded without returning a video id")
    return youtube_video_id


def notify_backend_complete(
    session: requests.Session,
    cfg: Config,
    req: dict[str, Any],
    youtube_video_id: str,
    metadata: dict[str, Any],
    duration_seconds: int,
) -> bool:
    """Calls backend internal completion endpoint; returns False when disabled or on failure."""
    if not cfg.backend_internal_url or not cfg.internal_worker_secret:
        return False

    snippet = metadata.get("snippet") or {}
    payload = {
        "requestId": req["id"],
        "youtubeVideoId": youtube_video_id,
        "title": snippet.get("title") or _req_field(req, "title", default="Christian Short #Shorts"),
        "description": snippet.get("description") or "",
        "thumbnail": _req_field(req, "thumbnail") or f"https://img.youtube.com/vi/{youtube_video_id}/hqdefault.jpg",
        "durationSeconds": duration_seconds,
        "sourceVideoId": _req_field(req, "sourceVideoId", "source_video_id"),
        "sourceChannelId": _req_field(req, "sourceChannelId", "source_channel_id"),
        "sourceChannelName": _req_field(req, "sourceChannelName", "source_channel_name"),
        "language": _req_field(req, "language"),
        "creatorUserId": _req_field(req, "creatorUserId", "userId", "creator_user_id", "user_id"),
        "creatorName": _req_field(req, "creatorName", "creator_name"),
        "creatorEmail": _req_field(req, "creatorEmail", "userEmail", "creator_email", "user_email"),
        "clipStartTime": _safe_float(_req_field(req, "clipStartTime", "startTime", "clip_start_time", "start_time"), 0.0),
        "clipEndTime": _safe_float(_req_field(req, "clipEndTime", "endTime", "clip_end_time", "end_time"), 0.0),
        "cropOffsetX": _safe_float(_req_field(req, "cropOffsetX", "crop_offset_x"), 0.0),
        "framingMode": _req_field(req, "framingMode", "framing_mode", default="portrait9x16"),
        "privacyStatus": cfg.default_privacy,
    }
    url = f"{cfg.backend_internal_url}/api/shorts/internal/complete"
    try:
        resp = session.post(
            url,
            json=payload,
            headers={
                "X-Internal-Secret": cfg.internal_worker_secret,
                "Content-Type": "application/json",
            },
            timeout=20,
        )
        if 200 <= resp.status_code < 300:
            return True
        log.warning(
            "Backend internal completion returned HTTP %d for request %s (%s); falling back to direct Postgres completion",
            resp.status_code,
            req["id"],
            resp.text[:300],
        )
    except Exception as exc:
        log.warning(
            "Backend internal completion request failed for request %s (%s); falling back to direct Postgres completion",
            req["id"],
            exc,
        )
    return False


def process_request(
    db: ShortsDatabase,
    session: requests.Session,
    cfg: Config,
    req: dict[str, Any],
) -> str:
    """Executes one claimed ShortRequest end-to-end and returns its terminal/deferred state."""
    req_id = str(req["id"])
    attempts = int(req.get("attempts") or 1)
    source_video_id = str(_req_field(req, "sourceVideoId", "source_video_id", default="")).strip()
    start_time = _safe_float(_req_field(req, "clipStartTime", "startTime", "clip_start_time", "start_time"), 0.0)
    end_time = _safe_float(_req_field(req, "clipEndTime", "endTime", "clip_end_time", "end_time"), 0.0)
    crop_offset_x = _safe_float(_req_field(req, "cropOffsetX", "crop_offset_x"), 0.0)
    framing_mode = str(_req_field(req, "framingMode", "framing_mode", default="portrait9x16") or "portrait9x16")
    duration_seconds = max(1, int(round(max(1.0, end_time - start_time))))

    allowed, remaining = db.check_quota_available(cfg.daily_quota_units, cfg.upload_cost_units)
    if not allowed:
        log.info(
            "Deferring ShortRequest %s due to daily quota (%d remaining < %d required)",
            req_id,
            remaining,
            cfg.upload_cost_units,
        )
        db.defer_for_quota(req_id, f"Daily YouTube upload quota exhausted ({remaining} units remaining)")
        return "QUOTA_DEFERRED"

    cfg.work_dir.mkdir(parents=True, exist_ok=True)
    tmp_dir = Path(tempfile.mkdtemp(prefix=f"short_{req_id}_", dir=str(cfg.work_dir)))
    try:
        downloaded_path, is_trimmed = download_clip(
            source_video_id=source_video_id,
            start_time=start_time,
            end_time=end_time,
            job_dir=tmp_dir,
            cookies_file=cfg.ytdlp_cookies_file,
        )
        encoded_path = tmp_dir / "short.mp4"
        encode_clip(
            source_path=downloaded_path,
            output_path=encoded_path,
            framing_mode=framing_mode,
            crop_offset_x=crop_offset_x,
            start_time=start_time,
            end_time=end_time,
            is_trimmed=is_trimmed,
        )

        db.mark_uploading(req_id)
        metadata = build_youtube_metadata(req, cfg.default_privacy)
        youtube_video_id = upload_to_youtube(session, encoded_path, metadata, cfg)
        log.info("Uploaded ShortRequest %s -> YouTube ID %s", req_id, youtube_video_id)

        if not notify_backend_complete(session, cfg, req, youtube_video_id, metadata, duration_seconds):
            db.complete_directly(req, youtube_video_id, metadata, duration_seconds, cfg)
        return "PUBLISHED"
    except QuotaExceededError as exc:
        db.rollback()
        log.warning("ShortRequest %s hit YouTube quota error: %s", req_id, exc)
        db.defer_for_quota(req_id, str(exc))
        return "QUOTA_DEFERRED"
    except PermanentFailureError as exc:
        db.rollback()
        log.error("ShortRequest %s failed permanently: %s", req_id, exc)
        db.mark_permanent_failure(req_id, str(exc))
        return "FAILED"
    except Exception as exc:
        db.rollback()
        err_text = str(exc)
        if is_permanent_failure(err_text):
            log.error("ShortRequest %s failed permanently: %s", req_id, err_text)
            db.mark_permanent_failure(req_id, err_text)
            return "FAILED"
        new_status = db.mark_transient_failure(req_id, err_text, attempts, cfg.max_attempts)
        log.error(
            "ShortRequest %s failed (attempt %d/%d -> %s): %s",
            req_id,
            attempts,
            cfg.max_attempts,
            new_status,
            err_text,
        )
        return new_status
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


def run_worker(cfg: Config, stop_event: threading.Event | None = None) -> None:
    """Main polling loop with stale recovery, atomic claiming, and graceful shutdown."""
    if not cfg.database_url:
        raise SystemExit("DATABASE_URL is required")

    stop = stop_event or threading.Event()
    cfg.work_dir.mkdir(parents=True, exist_ok=True)
    sweep_stale_work_dirs(cfg.work_dir)

    session = requests.Session()
    db: ShortsDatabase | None = None
    columns_loaded = False

    log.info(
        "Shorts processor started (poll=%ss, privacy=%s, work_dir=%s, max_attempts=%d)",
        cfg.poll_seconds,
        cfg.default_privacy,
        cfg.work_dir,
        cfg.max_attempts,
    )

    try:
        while not stop.is_set():
            try:
                if db is None:
                    db = ShortsDatabase(cfg.database_url)
                    columns_loaded = False

                if not db.table_exists():
                    log.info('Waiting for "ShortRequest" table to be initialized...')
                    stop.wait(cfg.poll_seconds)
                    continue

                if not columns_loaded:
                    db.refresh_short_request_columns()
                    columns_loaded = True

                db.recover_stale_jobs(cfg.max_attempts)
                req = db.claim_next_job()
                if not req:
                    stop.wait(cfg.poll_seconds)
                    continue

                log.info(
                    "Claimed ShortRequest %s (video=%s, attempt=%s/%d)",
                    req["id"],
                    _req_field(req, "sourceVideoId", "source_video_id"),
                    req.get("attempts"),
                    cfg.max_attempts,
                )
                process_request(db, session, cfg, req)
            except (psycopg2.OperationalError, psycopg2.InterfaceError) as db_exc:
                log.warning("Database connection lost (%s); reconnecting after %ss", db_exc, cfg.poll_seconds)
                if db is not None:
                    db.close()
                    db = None
                stop.wait(cfg.poll_seconds)
            except Exception as exc:
                log.exception("Unexpected error in shorts worker loop: %s", exc)
                if db is not None:
                    db.rollback()
                stop.wait(cfg.poll_seconds)
    finally:
        if db is not None:
            db.close()
        session.close()
        log.info("Shorts processor stopped cleanly.")


def main() -> None:
    stop_event = threading.Event()

    def _handle_signal(signum: int, _frame: Any) -> None:
        log.info("Received signal %s; shutting down gracefully...", signum)
        stop_event.set()

    signal.signal(signal.SIGINT, _handle_signal)
    signal.signal(signal.SIGTERM, _handle_signal)

    cfg = load_config()
    run_worker(cfg, stop_event=stop_event)


if __name__ == "__main__":
    main()
