#!/usr/bin/env python3
"""
YouTube Video Processor for ChristianApp.

Monitors the ChristianApp PostgreSQL database, extracts audio from
active ChristianApp channel videos (eligibility per the SQL in
eligible_videos.sql), uploads them to Audio.com with rich metadata, and
registers them directly in the Neon audio catalog (AudioSeries/AudioTrack)
so the DB-first mobile app picks them up on its next query.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import datetime
import json
import logging
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
from pathlib import Path
from typing import Any

# --------------------------------------------------------------------------- #
# Logging
# --------------------------------------------------------------------------- #
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
log = logging.getLogger("youtube-processor")
NEON_SYNC_LOCK = threading.RLock()


def approved_v2_url(url: str) -> bool:
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme not in ("postgres", "postgresql"):
        return False
    host = parsed.hostname or ""
    if host == "pooled.db.prisma.io":
        expected = os.environ.get("PROD_V2_DATABASE_USER", "")
        return bool(expected and urllib.parse.unquote(parsed.username or "") == expected and
                    parsed.path == "/postgres" and parsed.port in (None, 5432))
    return bool(re.fullmatch(r"ep-misty-queen-boz3phuo(?:-pooler)?\..+", host))


# --------------------------------------------------------------------------- #
# Permanent-failure classification
# --------------------------------------------------------------------------- #
# A failure matching ANY marker is terminal: the source video is gone/walled on
# YouTube, so re-downloading will never succeed. Marking it 'dead' stops the
# daily retry loop from burning attempts on it forever. Everything else keeps
# the per-day budget (transient throttles, JS-runtime hiccups, etc.).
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

# Completion push: drain these channels ahead of the wider priority backlog.
# IDs are the verified local Channel IDs for CFC India, RLCF, and NCCF.
COMPLETION_FOCUS_CHANNEL_IDS: tuple[str, ...] = (
    "UCpZG4Vl2tqg5cIfGMocI2Ag",  # CFC India - Zac Poonen
    "UCL8wQnv6qB7rZtEYfY3vPtw",  # River of Life Christian Fellowship
    "UCPPkrC9R5ED2R2JRTaQgETw",  # NCCF Church
)


def is_permanent_failure(error_text: str) -> bool:
    """True when the error indicates the source video can never be re-downloaded."""
    if not error_text:
        return False
    lowered = error_text.lower()
    return any(marker in lowered for marker in PERMANENT_ERROR_MARKERS)


# --------------------------------------------------------------------------- #
# Configuration
# --------------------------------------------------------------------------- #
def _tz(tz_name: str = "Asia/Kolkata"):
    try:
        from zoneinfo import ZoneInfo
        return ZoneInfo(tz_name)
    except Exception:
        return datetime.timezone(datetime.timedelta(hours=5, minutes=30))


def is_daily_devotion_priority_window(
    start_hour: int = 6,
    start_minute: int = 0,
    duration_minutes: int = 30,
    tz_name: str = "Asia/Kolkata",
    now: datetime.datetime | None = None,
) -> bool:
    """Whether the daily-devotion queue boost is active in the configured timezone."""
    tz = _tz(tz_name)
    ref = now or datetime.datetime.now(tz)
    ref = ref.replace(tzinfo=tz) if ref.tzinfo is None else ref.astimezone(tz)
    current_seconds = ref.hour * 3600 + ref.minute * 60 + ref.second
    start_seconds = (start_hour * 3600 + start_minute * 60) % 86400
    elapsed_seconds = (current_seconds - start_seconds) % 86400
    return elapsed_seconds < max(1, duration_minutes) * 60


def is_recent_video(published_at: Any, days: int = 7, now: datetime.datetime | None = None) -> bool:
    """Returns True when published_at is within the last ``days`` days."""
    if not published_at:
        return False
    dt: datetime.datetime | None = None
    if isinstance(published_at, datetime.datetime):
        dt = published_at
    elif isinstance(published_at, str):
        try:
            dt = datetime.datetime.fromisoformat(published_at.replace("Z", "+00:00"))
        except ValueError:
            return False
    if dt is None:
        return False
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=datetime.timezone.utc)
    ref = now or datetime.datetime.now(datetime.timezone.utc)
    if ref.tzinfo is None:
        ref = ref.replace(tzinfo=datetime.timezone.utc)
    return (ref - dt) <= datetime.timedelta(days=days)


def should_run_daily_sync(
    last_sync_at: datetime.datetime | None,
    daily_hour: int = 12,
    daily_minute: int = 0,
    tz_name: str = "Asia/Kolkata",
    now: datetime.datetime | None = None,
) -> bool:
    """True when the once-per-calendar-day Neon sync is due.

    Designed for an intermittently powered PC:
    - Never synced yet -> True
    - Synced on an earlier calendar date (in tz_name) AND either we are at/past
      daily_hour:daily_minute today OR >= 24h have elapsed since last_sync_at -> True
    - Already synced today -> False
    """
    if last_sync_at is None:
        return True
    tz = _tz(tz_name)
    ref = (now or datetime.datetime.now(tz)).astimezone(tz)
    last_local = (
        last_sync_at.replace(tzinfo=datetime.timezone.utc).astimezone(tz)
        if last_sync_at.tzinfo is None
        else last_sync_at.astimezone(tz)
    )
    if last_local.date() >= ref.date():
        return False
    today_target = ref.replace(hour=daily_hour, minute=daily_minute, second=0, microsecond=0)
    if ref >= today_target:
        return True
    return (ref - last_local) >= datetime.timedelta(hours=24)


def sweep_stale_work_dirs(work_dir: Path) -> int:
    """Removes orphaned proc_* temp directories left behind by abrupt shutdowns."""
    removed = 0
    if not work_dir.exists():
        return 0
    for entry in work_dir.iterdir():
        if entry.is_dir() and entry.name.startswith("proc_"):
            try:
                shutil.rmtree(entry, ignore_errors=True)
                removed += 1
            except Exception as e:
                log.warning("Could not remove stale work dir %s: %s", entry, e)
    if removed:
        log.info("Swept %d stale proc_* temp director(y/ies) from %s", removed, work_dir)
    return removed


def maybe_auto_update_ytdlp(enabled: bool = False) -> None:
    """Optionally self-updates yt-dlp on startup (non-fatal)."""
    if not enabled:
        return
    try:
        res = subprocess.run(["yt-dlp", "-U"], capture_output=True, text=True, timeout=60)
        if res.returncode == 0:
            log.info("yt-dlp update check: %s", (res.stdout or "").strip().splitlines()[-1] if res.stdout else "ok")
        else:
            log.warning("yt-dlp update warning: %s", (res.stderr or res.stdout or "").strip()[:200])
    except Exception as e:
        log.warning("yt-dlp auto-update skipped: %s", e)


class Config:
    def __init__(
        self,
        database_url: str,
        audio_com_token: str,
        work_dir: Path,
        poll_interval: int = 86400,
        batch_limit: int = 5,
        max_retries: int = 3,
        redo: bool = False,
        retry_failed: bool = False,
        once: bool = False,
        video_id: str | None = None,
        channel_filters: list[str] | None = None,
        priority_channel_ids: list[str] | None = None,
        purge_audiocom: bool = False,
        daily_run_hour: int = 12,
        daily_run_minute: int = 0,
        timezone: str = "Asia/Kolkata",
        neon_database_url: str | None = None,
        video_pace_seconds: int = 90,
        neon_push_batch_size: int = 100,
        local_idle_poll_seconds: int = 600,
        sync_now: bool = False,
        auto_update_ytdlp: bool = False,
        stream_url_batch_size: int = 50,
        stream_url_interval_seconds: int = 300,
        stream_url_retry_after_seconds: int = 3600,
        daily_devotion_priority_start_hour: int = 6,
        daily_devotion_priority_start_minute: int = 0,
        daily_devotion_priority_duration_minutes: int = 30,
        daily_devotion_channel_patterns: list[str] | None = None,
        priority_channel_patterns: list[str] | None = None,
        single_database: bool = False,
    ):
        self.single_database = single_database
        self.database_url = database_url
        self.neon_database_url = neon_database_url
        self.audio_com_token = audio_com_token
        self.work_dir = work_dir
        self.poll_interval = poll_interval
        self.batch_limit = batch_limit
        self.max_retries = max_retries
        self.redo = redo
        self.retry_failed = retry_failed
        self.once = once
        self.video_id = video_id
        self.channel_filters = channel_filters
        self.priority_channel_ids = priority_channel_ids
        self.purge_audiocom = purge_audiocom
        self.daily_run_hour = daily_run_hour
        self.daily_run_minute = daily_run_minute
        self.timezone = timezone
        self.video_pace_seconds = video_pace_seconds
        self.neon_push_batch_size = neon_push_batch_size
        self.local_idle_poll_seconds = local_idle_poll_seconds
        self.sync_now = sync_now
        self.auto_update_ytdlp = auto_update_ytdlp
        self.stream_url_batch_size = max(1, stream_url_batch_size)
        self.stream_url_interval_seconds = max(30, stream_url_interval_seconds)
        self.stream_url_retry_after_seconds = max(60, stream_url_retry_after_seconds)
        self.daily_devotion_priority_start_hour = daily_devotion_priority_start_hour
        self.daily_devotion_priority_start_minute = daily_devotion_priority_start_minute
        self.daily_devotion_priority_duration_minutes = max(1, daily_devotion_priority_duration_minutes)
        self.daily_devotion_channel_patterns = daily_devotion_channel_patterns or [
            "%daily devotion%", "%daily devotions%", "%daily devotional%",
        ]
        self.priority_channel_patterns = priority_channel_patterns or [
            "%cfc india%", "%chennai%", "%rlcf%", "%river of life%", "%nccf%",
            "%thirukattupalli%", "%thanjavur%", "%thanjavaur%",
            "%mumbai%", "%kottayam%", "%huligi%",
        ]


def load_config(args: argparse.Namespace) -> Config:
    # Auto-load env files if present
    env_dirs = [Path("envs"), Path("../envs"), Path("../../envs"), Path(".")]
    for ed in ([] if os.environ.get("PROCESSOR_DATABASE_MODE") == "production-v2" else env_dirs):
        for fname in ["common.env", "neon.env", "local.env", ".processor.env"]:
            candidate = ed / fname
            if candidate.exists():
                try:
                    with open(candidate, "r", encoding="utf-8") as f:
                        for line in f:
                            line = line.strip()
                            if line and not line.startswith("#") and "=" in line:
                                k, v = line.split("=", 1)
                                os.environ.setdefault(k.strip(), v.strip())
                except Exception:
                    pass

    def _env(name: str, default: str = "") -> str:
        return os.environ.get(name, default).strip()

    def _patterns(name: str, defaults: list[str]) -> list[str]:
        raw = _env(name)
        if not raw:
            return defaults
        return [f"%{p.strip().lower()}%" for p in raw.split(",") if p.strip()]

    single_database = _env("PROCESSOR_DATABASE_MODE") == "production-v2"
    audio_token = _env("AUDIO_COM_TOKEN")
    if single_database:
        local_db_url = _env("PRODUCTION_V2_DATABASE_URL")
        if not approved_v2_url(local_db_url):
            log.error("Production V2 requires its approved database endpoint.")
            sys.exit(1)
        remote_db_url = None
    else:
        local_db_url = _env("LOCAL_DATABASE_URL")
        remote_db_url = _env("NEON_DATABASE_URL") or _env("DATABASE_URL")
        if not local_db_url or not remote_db_url or remote_db_url == local_db_url:
            log.error("Distinct LOCAL_DATABASE_URL and NEON_DATABASE_URL are required.")
            sys.exit(1)
    working_db_url = local_db_url
    neon_db_url = remote_db_url

    if not audio_token:
        log.error("AUDIO_COM_TOKEN is required in environment.")
        sys.exit(1)

    work_dir = Path(_env("WORK_DIR", "/work" if os.path.exists("/work") else "./scratch_work"))
    work_dir.mkdir(parents=True, exist_ok=True)

    # Parse channel filters (comma-separated CLI flag or CHANNELS env var)
    channel_filters = None
    raw_channels = getattr(args, 'channels', None) or _env("CHANNELS")
    if raw_channels:
        channel_filters = [c.strip() for c in raw_channels.split(',') if c.strip()]

    # Parse priority channel IDs (comma-separated PRIORITY_CHANNEL_IDS env var)
    priority_channel_ids = None
    raw_priority = _env("PRIORITY_CHANNEL_IDS")
    if raw_priority:
        priority_channel_ids = [c.strip() for c in raw_priority.split(",") if c.strip()]

    def _patterns(name: str, defaults: list[str]) -> list[str]:
        raw = _env(name)
        if not raw:
            return defaults
        return [f"%{p.strip().lower()}%" for p in raw.split(",") if p.strip()]

    return Config(
        database_url=working_db_url,
        single_database=single_database,
        neon_database_url=neon_db_url,
        audio_com_token=audio_token,
        work_dir=work_dir,
        poll_interval=int(_env("POLL_INTERVAL", "300")),
        batch_limit=int(args.limit or _env("BATCH_LIMIT", "5")),
        max_retries=int(_env("MAX_RETRIES", "3")),
        redo=args.redo,
        retry_failed=args.retry_failed,
        once=args.once,
        video_id=args.video_id or None,
        channel_filters=channel_filters,
        priority_channel_ids=priority_channel_ids,
        purge_audiocom=getattr(args, "purge_audiocom", False),
        daily_run_hour=int(_env("DAILY_RUN_HOUR", "12")),
        daily_run_minute=int(_env("DAILY_RUN_MINUTE", "0")),
        timezone=_env("TIMEZONE", "Asia/Kolkata"),
        video_pace_seconds=int(_env("VIDEO_PACE_SECONDS", "90")),
        # Production Neon writes intentionally have a fixed 100-video gate.
        neon_push_batch_size=100,
        local_idle_poll_seconds=int(_env("LOCAL_IDLE_POLL_SECONDS", "600")),
        sync_now=getattr(args, "sync_now", False),
        auto_update_ytdlp=_env("AUTO_UPDATE_YTDLP", "false").lower() in ("1", "true", "yes"),
        stream_url_batch_size=int(_env("STREAM_URL_BATCH_SIZE", "50")),
        stream_url_interval_seconds=int(_env("STREAM_URL_INTERVAL_SECONDS", "300")),
        stream_url_retry_after_seconds=int(_env("STREAM_URL_RETRY_AFTER_SECONDS", "3600")),
        daily_devotion_priority_start_hour=int(_env("DAILY_DEVOTION_PRIORITY_START_HOUR", "6")),
        daily_devotion_priority_start_minute=int(_env("DAILY_DEVOTION_PRIORITY_START_MINUTE", "0")),
        daily_devotion_priority_duration_minutes=int(_env("DAILY_DEVOTION_PRIORITY_DURATION_MINUTES", "30")),
        daily_devotion_channel_patterns=_patterns(
            "DAILY_DEVOTION_CHANNEL_PATTERNS",
            ["%daily devotion%", "%daily devotions%", "%daily devotional%"],
        ),
        priority_channel_patterns=_patterns(
            "PRIORITY_CHANNEL_PATTERNS",
            [
                "%cfc india%", "%chennai%", "%rlcf%", "%river of life%", "%nccf%",
                "%thirukattupalli%", "%thanjavur%", "%thanjavaur%",
                "%mumbai%", "%kottayam%", "%huligi%",
            ],
        ),
    )


# --------------------------------------------------------------------------- #
# Database Layer
# --------------------------------------------------------------------------- #
LIBPQ_PARAMS = {
    "host", "port", "dbname", "user", "password", "sslmode", "sslcert",
    "sslkey", "sslrootcert", "sslcrl", "sslcrldir", "connect_timeout",
    "application_name", "fallback_application_name", "client_encoding",
    "options", "keepalives", "keepalives_idle", "keepalives_interval",
    "keepalives_count", "target_session_attrs", "channel_binding",
    "replication", "gssencmode", "krbsrvname", "gsslib", "service",
    "requiressl", "sslcompression",
}


def sanitize_db_url(url: str) -> str:
    parsed = urllib.parse.urlsplit(url)
    if not parsed.query:
        return url
    q = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
    keep = [f"{k}={v[0]}" for k, v in q.items() if k.lower() in LIBPQ_PARAMS]
    return urllib.parse.urlunsplit(
        (parsed.scheme, parsed.netloc, parsed.path, "&".join(keep), parsed.fragment)
    )


class Database:
    def __init__(self, url: str, single_database: bool = False):
        self.single_database = single_database
        import psycopg2

        self.conn = psycopg2.connect(sanitize_db_url(url), connect_timeout=30)
        self.conn.autocommit = True
        self.cur = self.conn.cursor()
        if single_database:
            self.cur.execute("SELECT to_regclass(%s), to_regclass(%s), to_regclass(%s)",
                             ('public."Video"', 'public."AudioTrack"', 'public."VideoPipelineStatus"'))
            if not all(self.cur.fetchone()):
                raise RuntimeError("Production V2 schema is not ready")
        else:
            self._ensure_schema()

    def _eligible_sql(self) -> str:
        """Reads the eligible-videos query from disk so it can be edited at any time."""
        env_path = os.environ.get("ELIGIBLE_SQL_PATH", "").strip()
        path = Path(env_path) if env_path else Path(__file__).resolve().parent / "eligible_videos.sql"
        try:
            return path.read_text(encoding="utf-8")
        except OSError as e:
            raise RuntimeError(f"Could not read eligible-videos SQL from {path}: {e}")

    def _ensure_schema(self) -> None:
        """Ensure the shared pipeline status table, audio catalog tables, and
        local sync tracking tables exist.

        On a fresh local Postgres container (before Prisma migrations), also
        ensures minimal Channel/Video tables exist so cold-start seeding works.
        """
        try:
            self.cur.execute("""
                CREATE TABLE IF NOT EXISTS "Channel" (
                  "id" TEXT PRIMARY KEY,
                  "name" TEXT NOT NULL,
                  "language" TEXT,
                  "isActive" BOOLEAN DEFAULT TRUE,
                  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                CREATE TABLE IF NOT EXISTS "VideoGroup" (
                  "id" TEXT PRIMARY KEY,
                  "name" TEXT NOT NULL,
                  "slug" TEXT NOT NULL UNIQUE,
                  "description" TEXT,
                  "coverUrl" TEXT,
                  "iconName" TEXT NOT NULL DEFAULT 'folder',
                  "iconColor" TEXT NOT NULL DEFAULT 'accent',
                  "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
                  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                CREATE TABLE IF NOT EXISTS "Video" (
                  "id" TEXT PRIMARY KEY,
                  "type" TEXT NOT NULL DEFAULT 'VIDEO',
                  "mediaKind" TEXT NOT NULL DEFAULT 'VIDEO',
                  "title" TEXT NOT NULL,
                  "description" TEXT NOT NULL DEFAULT '',
                  "thumbnail" TEXT NOT NULL DEFAULT '',
                  "channelId" TEXT,
                  "groupId" TEXT,
                  "channelName" TEXT NOT NULL DEFAULT '',
                  "publishedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                  "curatedAt" TIMESTAMPTZ,
                  "duration" TEXT NOT NULL DEFAULT '',
                  "audioUrl" TEXT,
                  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                ALTER TABLE "Video" ALTER COLUMN "channelId" DROP NOT NULL;
                ALTER TABLE "Video" ADD COLUMN IF NOT EXISTS "audioUrl" TEXT;
                ALTER TABLE "Video" ADD COLUMN IF NOT EXISTS "groupId" TEXT;
                ALTER TABLE "Video" ADD COLUMN IF NOT EXISTS "mediaKind" TEXT NOT NULL DEFAULT 'VIDEO';
                ALTER TABLE "Video" ADD COLUMN IF NOT EXISTS "curatedAt" TIMESTAMPTZ;
                CREATE TABLE IF NOT EXISTS "VideoPipelineStatus" (
                  "videoId" TEXT NOT NULL PRIMARY KEY,
                  "contentVersion" INTEGER NOT NULL DEFAULT 0,
                  "ingest" JSONB NOT NULL DEFAULT '{}'::jsonb,
                  "transcription" JSONB NOT NULL DEFAULT '{}'::jsonb,
                  "chunk" JSONB NOT NULL DEFAULT '{}'::jsonb,
                  "embedding" JSONB NOT NULL DEFAULT '{}'::jsonb,
                  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
                  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
                  CONSTRAINT "VideoPipelineStatus_videoId_fkey"
                    FOREIGN KEY ("videoId") REFERENCES "Video"("id")
                    ON DELETE CASCADE ON UPDATE CASCADE
                );
                CREATE TABLE IF NOT EXISTS "processor_sync_state" (
                  "id" INTEGER PRIMARY KEY DEFAULT 1,
                  "last_pull_at" TIMESTAMPTZ,
                  "last_push_at" TIMESTAMPTZ,
                  "last_sync_at" TIMESTAMPTZ
                );
                CREATE TABLE IF NOT EXISTS "local_dirty_videos" (
                  "video_id" TEXT PRIMARY KEY,
                  "is_rescue" BOOLEAN NOT NULL DEFAULT FALSE,
                  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                CREATE TABLE IF NOT EXISTS "local_deleted_audio_tracks" (
                  "video_id" TEXT PRIMARY KEY,
                  "series_id" TEXT NOT NULL,
                  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
            """)
            self.cur.execute("""
                CREATE TABLE IF NOT EXISTS "AudioSeries" (
                    "id" TEXT PRIMARY KEY,
                    "title" TEXT NOT NULL,
                    "description" TEXT,
                    "speaker" TEXT,
                    "category" TEXT,
                    "language" TEXT,
                    "coverUrl" TEXT,
                    "channelId" TEXT,
                    "groupId" TEXT,
                    "trackCount" INTEGER NOT NULL DEFAULT 0,
                    "latestPublishedAt" TIMESTAMPTZ,
                    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                ALTER TABLE "AudioSeries" ADD COLUMN IF NOT EXISTS "groupId" TEXT;
                CREATE TABLE IF NOT EXISTS "AudioTrack" (
                    "id" TEXT PRIMARY KEY,
                    "seriesId" TEXT NOT NULL,
                    "title" TEXT NOT NULL,
                    "speaker" TEXT,
                    "durationSeconds" INTEGER NOT NULL DEFAULT 0,
                    "audioUrl" TEXT NOT NULL,
                    "streamUrl" TEXT,
                    "fallbackUrl" TEXT,
                    "ifCoverUrl" TEXT,
                    "thumbnailUrl" TEXT,
                    "youtubeVideoId" TEXT,
                    "publishedAt" TIMESTAMPTZ,
                    "scriptureBook" TEXT,
                    "scriptureChapter" INTEGER,
                    "scriptureVerse" INTEGER,
                    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                ALTER TABLE "AudioSeries" ADD COLUMN IF NOT EXISTS "groupId" TEXT;
            """)
        except Exception as e:
            log.warning("Schema check note: %s", e)

    def close(self) -> None:
        try:
            self.cur.close()
            self.conn.close()
        except Exception:
            pass

    def fetch_eligible_videos(self, cfg: Config) -> list[tuple]:
        """
        Fetch long-form videos (type='VIDEO') from active ChristianApp channels
        that have not yet been uploaded to Audio.com.

        Failed videos are retried daily: each calendar day a failed video gets up
        to ``max_retries`` attempts, then its per-day counter resets (via the
        ingest 'lastRetryAt' timestamp) so it is retried again the next day —
        indefinitely until an attempt passes. Permanent failures (source gone or
        private) are marked 'dead' and never picked again.
        """
        statuses = ["pending", "failed"]
        if cfg.redo:
            statuses = ["pending", "completed", "failed"]

        ph = ",".join(["%s"] * len(statuses))
        params: list[Any] = list(statuses)

        # Query lives in eligible_videos.sql (hot-reloadable) so it can be
        # edited at any time without a code change.
        sql_template = self._eligible_sql()

        # Per-day retry gate: a failed video is eligible when it has budget left
        # TODAY, or its last attempt was a previous calendar day (counter resets
        # via the ingest 'lastRetryAt' timestamp). Backed by the ingest JSONB
        # column on VideoPipelineStatus.
        retry_clause = """
            AND (
              COALESCE(s.ingest->>'status', '') <> 'failed'
              OR NULLIF(s.ingest->>'lastRetryAt', '')::date < CURRENT_DATE
              OR COALESCE(NULLIF(s.ingest->>'retryCount', '')::integer, 0) < %s
            )"""
        if "{retry_clause}" in sql_template:
            params.append(cfg.max_retries)

        # Channel name filter (--channels flag)
        channel_clause = ""
        if cfg.channel_filters:
            channel_or = " OR ".join(["c.name ILIKE %s" for _ in cfg.channel_filters])
            channel_clause = f" AND ({channel_or})"
            params.extend([f"%{f}%" for f in cfg.channel_filters])
        if getattr(cfg, "single_database", False) and os.environ.get("PROCESSOR_PUBLISHED_AFTER"):
            cutoff = datetime.datetime.fromisoformat(os.environ["PROCESSOR_PUBLISHED_AFTER"].replace("Z", "+00:00"))
            if cutoff.tzinfo is None:
                raise ValueError("PROCESSOR_PUBLISHED_AFTER must include a timezone")
            channel_clause += " AND v.\"publishedAt\" >= %s"
            params.append(cutoff)

        # Daily devotion gets a temporary first-place boost; all configured
        # priority channels stay ahead of the general backlog all day.
        priority_clause = ""
        if "{priority_clause}" in sql_template:
            devotion_window_active = is_daily_devotion_priority_window(
                cfg.daily_devotion_priority_start_hour,
                cfg.daily_devotion_priority_start_minute,
                cfg.daily_devotion_priority_duration_minutes,
                cfg.timezone,
            )
            priority_clause = (
                f'CASE WHEN {1 if devotion_window_active else 0} = 1 THEN CASE WHEN LOWER(c."name") LIKE ANY(%s::text[]) THEN 0 ELSE 1 END ELSE 0 END, '
                'CASE WHEN v."channelId" = ANY(ARRAY['
                + ",".join(f"'{channel_id}'" for channel_id in COMPLETION_FOCUS_CHANNEL_IDS)
                + ']::text[]) THEN 0 ELSE 1 END, '
                'CASE WHEN LOWER(c."name") LIKE ANY(%s::text[]) '
                'OR v."channelId" = ANY(%s::text[]) THEN 0 ELSE 1 END,'
            )
            all_priority_patterns = cfg.daily_devotion_channel_patterns + cfg.priority_channel_patterns
            params.extend([
                cfg.daily_devotion_channel_patterns,
                all_priority_patterns,
                cfg.priority_channel_ids or [],
            ])
            if devotion_window_active:
                log.info(
                    "Daily devotion priority window active (%02d:%02d for %d minutes, %s)",
                    cfg.daily_devotion_priority_start_hour,
                    cfg.daily_devotion_priority_start_minute,
                    cfg.daily_devotion_priority_duration_minutes,
                    cfg.timezone,
                )

        query = (
            sql_template
            .replace("{status_ph}", ph)
            .replace("{retry_clause}", retry_clause)
            .replace("{channel_clause}", channel_clause)
            .replace("{priority_clause}", priority_clause)
        )
        params.append(cfg.batch_limit)
        # Guard against a mismatch so a bad edit fails loudly instead of with a
        # cryptic IndexError from psycopg2. Counts single-placeholder markers
        # while ignoring doubled percents (literal "%").
        if len(re.findall(r"(?<!%)%s", query)) != len(params):
            raise RuntimeError(
                f"eligible_videos.sql: expected {len(params)} parameter marker(s), "
                f"found {len(re.findall(r'(?<!%)%s', query))} in the query. "
                "Check the SQL for stray markers in comment lines, or a token mismatch."
            )
        self.cur.execute(query, params)
        return self.cur.fetchall()

    def fetch_one(self, video_id: str) -> tuple | None:
        self.cur.execute(
            """SELECT v.id, v.title, COALESCE(v."channelName", c.name, 'Unknown'), v."publishedAt", v.description, c.language, v."channelId", v."duration", v."thumbnail", COALESCE(v."mediaKind"::text, 'VIDEO'), v."groupId", g.name
               FROM "Video" v
               LEFT JOIN "Channel" c ON c.id = v."channelId"
               LEFT JOIN "VideoGroup" g ON g.id = v."groupId"
               WHERE v.id=%s""",
            (video_id,),
        )
        return self.cur.fetchone()

    def mark_processing(self, video_id: str) -> None:
        self.cur.execute(
            """INSERT INTO "VideoPipelineStatus" ("videoId", "ingest", "updatedAt")
               VALUES (%s, %s::jsonb, CURRENT_TIMESTAMP)
               ON CONFLICT ("videoId") DO UPDATE SET
                 "ingest" = COALESCE("VideoPipelineStatus"."ingest", '{}'::jsonb) || EXCLUDED."ingest",
                 "updatedAt" = CURRENT_TIMESTAMP""",
            (video_id, json.dumps({"status": "processing", "lastError": None})),
        )

    def mark_completed(self, video_id: str, audio_url: str) -> None:
        if getattr(self, "video_batch", None):
            self.video_batch.complete(video_id, audio_url)
            return
        now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
        self.cur.execute(
              """UPDATE "Video" SET "audioUrl"=%s, "updatedAt"=NOW() WHERE "id"=%s""",
            (audio_url, video_id),
        )
        self.cur.execute(
            """INSERT INTO "VideoPipelineStatus" ("videoId", "ingest", "updatedAt")
               VALUES (%s, %s::jsonb, CURRENT_TIMESTAMP)
               ON CONFLICT ("videoId") DO UPDATE SET
                 "ingest" = COALESCE("VideoPipelineStatus"."ingest", '{}'::jsonb) || EXCLUDED."ingest",
                 "updatedAt" = CURRENT_TIMESTAMP""",
            (
                video_id,
                json.dumps({
                    "status": "completed",
                    "retryCount": 0,
                    "lastRetryAt": None,
                    "lastError": None,
                    "processedBy": "desktop",
                    "processedAt": now_iso,
                }),
            ),
        )

    def batch_mark_completed(self, items: list[tuple[str, str]]) -> None:
        if not items:
            return
        from psycopg2.extras import execute_values
        now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
        execute_values(
            self.cur,
            """UPDATE "Video" AS v
               SET "audioUrl"=data.audio_url
               FROM (VALUES %s) AS data(video_id, audio_url)
               WHERE v."id" = data.video_id""",
            items,
        )
        status_items = [
            (
                video_id,
                json.dumps({
                    "status": "completed",
                    "retryCount": 0,
                    "lastRetryAt": None,
                    "lastError": None,
                    "processedBy": "desktop",
                    "processedAt": now_iso,
                }),
            )
            for video_id, _ in items
        ]
        execute_values(
            self.cur,
            """INSERT INTO "VideoPipelineStatus" ("videoId", "ingest", "updatedAt")
               VALUES %s
               ON CONFLICT ("videoId") DO UPDATE SET
                 "ingest" = COALESCE("VideoPipelineStatus"."ingest", '{}'::jsonb) || EXCLUDED."ingest",
                 "updatedAt" = CURRENT_TIMESTAMP""",
            status_items,
            template="(%s, %s::jsonb, CURRENT_TIMESTAMP)",
        )

    def mark_failed(self, video_id: str, error: str, permanent: bool = False) -> None:
        # A permanent failure ("This video is not available", private, removed,
        # region-blocked, ...) is terminal: it gets status 'dead' and is never
        # picked again. Transient failures keep the daily-retry budget.
        status = "dead" if permanent else "failed"
        self.cur.execute(
            """INSERT INTO "VideoPipelineStatus" ("videoId", "ingest", "updatedAt")
               VALUES (%s, jsonb_build_object(
                          'status', %s,
                          'lastError', %s,
                          'lastRetryAt', NOW()::text,
                          'processedBy', 'desktop',
                          'retryCount', 1),
                       CURRENT_TIMESTAMP)
               ON CONFLICT ("videoId") DO UPDATE SET
                 "ingest" = COALESCE("VideoPipelineStatus"."ingest", '{}'::jsonb) || jsonb_build_object(
                   'status', %s,
                   'lastError', %s,
                   'lastRetryAt', NOW()::text,
                   'processedBy', 'desktop',
                   'retryCount', CASE
                     WHEN NULLIF("VideoPipelineStatus"."ingest"->>'lastRetryAt', '')::date < CURRENT_DATE THEN 1
                     ELSE COALESCE(NULLIF("VideoPipelineStatus"."ingest"->>'retryCount', '')::integer, 0) + 1
                   END),
                 "updatedAt" = CURRENT_TIMESTAMP""",
            (video_id, status, error[:2000], status, error[:2000]),
        )

    def mark_dirty(self, video_id: str, is_rescue: bool = False) -> None:
        """Records a video as modified locally so the next Neon sync pushes it."""
        if getattr(self, "single_database", False):
            if getattr(self, "video_batch", None):
                self.video_batch.flush(self.conn)
                return
            if getattr(self, "defer_cache_invalidation", False):
                return
            invalidate_upstash_cache("videos", "channels", "audio")
            return
        self.cur.execute(
            """INSERT INTO "local_dirty_videos" ("video_id", "is_rescue", "updated_at")
               VALUES (%s, %s, NOW())
               ON CONFLICT ("video_id") DO UPDATE SET
                 "is_rescue" = "local_dirty_videos"."is_rescue" OR EXCLUDED."is_rescue",
                 "updated_at" = NOW()""",
            (video_id, is_rescue),
        )

    def get_dirty_video_ids(self) -> list[str]:
        if getattr(self, "single_database", False): return []
        self.cur.execute("""SELECT "video_id" FROM "local_dirty_videos" ORDER BY "updated_at" ASC""")
        return [r[0] for r in self.cur.fetchall()]

    def clear_dirty_video_ids(self, video_ids: list[str]) -> None:
        if not video_ids:
            return
        self.cur.execute(
            """DELETE FROM "local_dirty_videos" WHERE "video_id" = ANY(%s::text[])""",
            (video_ids,),
        )

    def get_sync_state(self) -> dict[str, Any]:
        self.cur.execute(
            """SELECT "last_pull_at", "last_push_at", "last_sync_at"
               FROM "processor_sync_state" WHERE "id" = 1"""
        )
        row = self.cur.fetchone()
        if not row:
            return {"last_pull_at": None, "last_push_at": None, "last_sync_at": None}
        return {"last_pull_at": row[0], "last_push_at": row[1], "last_sync_at": row[2]}

    def update_sync_state(
        self,
        *,
        last_pull_at: Any = None,
        last_push_at: Any = None,
        last_sync_at: Any = None,
    ) -> None:
        self.cur.execute(
            """INSERT INTO "processor_sync_state" ("id", "last_pull_at", "last_push_at", "last_sync_at")
               VALUES (1, %s, %s, %s)
               ON CONFLICT ("id") DO UPDATE SET
                 "last_pull_at" = COALESCE(EXCLUDED."last_pull_at", "processor_sync_state"."last_pull_at"),
                 "last_push_at" = COALESCE(EXCLUDED."last_push_at", "processor_sync_state"."last_push_at"),
                 "last_sync_at" = COALESCE(EXCLUDED."last_sync_at", "processor_sync_state"."last_sync_at")""",
            (last_pull_at, last_push_at, last_sync_at),
        )

    def find_audio_track(self, series_id: str, youtube_video_id: str) -> dict | None:
        """Looks up an already-registered audio track for a series/video."""
        self.cur.execute(
            """SELECT "audioUrl", "streamUrl", "seriesId" FROM "AudioTrack"
               WHERE "seriesId"=%s AND "youtubeVideoId"=%s LIMIT 1""",
            (series_id, youtube_video_id),
        )
        row = self.cur.fetchone()
        if not row:
            return None
        res = {"audioUrl": row[0]}
        if len(row) > 1:
            res["streamUrl"] = row[1]
        if len(row) > 2:
            res["seriesId"] = row[2]
        return res

    def find_audio_track_by_video(self, youtube_video_id: str) -> dict | None:
        """Looks up an existing AudioTrack by YouTube ID across all series."""
        self.cur.execute(
            """SELECT "id", "seriesId", "audioUrl", "streamUrl", "durationSeconds", "thumbnailUrl", "publishedAt"
               FROM "AudioTrack"
               WHERE "youtubeVideoId"=%s LIMIT 1""",
            (youtube_video_id,),
        )
        row = self.cur.fetchone()
        if not row:
            return None
        return {
            "id": row[0],
            "seriesId": row[1],
            "audioUrl": row[2],
            "streamUrl": row[3],
            "durationSeconds": row[4],
            "thumbnailUrl": row[5],
            "publishedAt": row[6],
        }

    def audio_id_referenced(self, audio_id: str) -> bool:
        """Returns True when any AudioTrack already references this Audio.com id.

        Guards title-based reuse: a matched Audio.com audio must not be wired to
        a second video unless it is still an orphan (unreferenced).
        """
        if not audio_id:
            return False
        self.cur.execute(
            """SELECT 1 FROM "AudioTrack" WHERE "audioUrl" LIKE %s LIMIT 1""",
            (f"%audio.com/{audio_id}%",),
        )
        return self.cur.fetchone() is not None

    def referenced_audio_ids(self) -> set[str]:
        """Returns the set of Audio.com ids currently referenced by any AudioTrack."""
        self.cur.execute(
            """SELECT "audioUrl" FROM "AudioTrack" WHERE "audioUrl" LIKE 'https://audio.com/%'""",
        )
        ids: set[str] = set()
        for (u,) in self.cur.fetchall():
            aid = "".join(ch for ch in u.split("audio.com/")[-1] if ch.isdigit())
            if aid:
                ids.add(aid)
        return ids

    def delete_audio_track(self, series_id: str, youtube_video_id: str) -> bool:
        """Removes a dead catalogue track row (Audio.com audio no longer exists).

        Returns True when a row was actually deleted. The caller must then
        re-upload the audio and register a fresh track.
        """
        self.cur.execute(
            """DELETE FROM "AudioTrack"
               WHERE "seriesId"=%s AND "youtubeVideoId"=%s""",
            (series_id, youtube_video_id),
        )
        deleted = self.cur.rowcount > 0
        if deleted and not getattr(self, "single_database", False):
            self.cur.execute(
                '''INSERT INTO "local_deleted_audio_tracks" ("video_id", "series_id")
                   VALUES (%s, %s)
                   ON CONFLICT ("video_id") DO UPDATE SET
                     "series_id" = EXCLUDED."series_id",
                     "created_at" = NOW()''',
                (youtube_video_id, series_id),
            )
            self.cur.execute(
                """UPDATE "AudioSeries" SET
                     "trackCount"=(SELECT COUNT(*) FROM "AudioTrack" WHERE "seriesId"=%s),
                     "latestPublishedAt"=(SELECT MAX("publishedAt") FROM "AudioTrack" WHERE "seriesId"=%s),
                     "updatedAt"=NOW()
                   WHERE "id"=%s""",
                (series_id, series_id, series_id),
            )
        if deleted and getattr(self, "single_database", False):
            self.cur.execute('UPDATE "AudioSeries" SET "trackCount"=(SELECT COUNT(*) FROM "AudioTrack" WHERE "seriesId"=%s), "latestPublishedAt"=(SELECT MAX("publishedAt") FROM "AudioTrack" WHERE "seriesId"=%s), "updatedAt"=NOW() WHERE id=%s', (series_id, series_id, series_id))
            invalidate_upstash_cache("audio-catalog")
        return deleted

    def fetch_audio_tracks_for_audit(self, limit: int = 50) -> list[tuple[str, str, str]]:
        """Returns (seriesId, youtubeVideoId, audioUrl) rows to verify on Audio.com.

        Prioritises tracks with ``streamUrl IS NULL`` (most likely to have
        failed or stalled transcoding), then oldest ``updatedAt``.
        """
        self.cur.execute(
            """SELECT "seriesId", "youtubeVideoId", "audioUrl"
               FROM "AudioTrack"
               WHERE "audioUrl" LIKE 'https://audio.com/%%'
                 AND "youtubeVideoId" IS NOT NULL
               ORDER BY CASE WHEN "streamUrl" IS NULL THEN 0 ELSE 1 END,
                        "updatedAt" ASC
               LIMIT %s""",
            (limit,),
        )
        return list(self.cur.fetchall())

    def fetch_missing_stream_url_tracks(
        self, limit: int, retry_after_seconds: int
    ) -> list[tuple[str, str, str, str]]:
        """Returns completed processor tracks whose Audio.com stream is missing."""
        self.cur.execute(
            '''SELECT t."id", t."seriesId", t."youtubeVideoId", t."audioUrl"
               FROM "AudioTrack" t
               JOIN "Video" v ON v.id = t."youtubeVideoId"
               JOIN "VideoPipelineStatus" s ON s."videoId" = v.id
               WHERE v.type = 'VIDEO'
                 AND v."audioUrl" IS NOT NULL
                 AND s.ingest->>'status' = 'completed'
                 -- Older completed Audio.com uploads may not have processedBy.
                 -- Eligibility is determined by the completed ingest + track state.
                 AND t."audioUrl" LIKE 'https://audio.com/%%'
                 AND (t."streamUrl" IS NULL OR BTRIM(t."streamUrl") = '')
                 AND t."updatedAt" <= NOW() - (%s * INTERVAL '1 second')
               ORDER BY t."updatedAt" ASC
               LIMIT %s''',
            (max(60, int(retry_after_seconds)), max(1, int(limit))),
        )
        return list(self.cur.fetchall())

    def record_stream_url_attempts(
        self, attempts: list[tuple[str, str, str | None]]
    ) -> set[str]:
        """Advance retry timestamps and save resolved streams in bounded batches."""
        if not attempts:
            return set()
        from psycopg2.extras import execute_values

        updated = execute_values(
            self.cur,
            '''UPDATE "AudioTrack" AS t
               SET "streamUrl" = COALESCE(data.stream_url, t."streamUrl"), "updatedAt" = NOW()
               FROM (VALUES %s) AS data(track_id, stream_url)
               WHERE t.id = data.track_id
                 AND (t."streamUrl" IS NULL OR BTRIM(t."streamUrl") = '')
               RETURNING t.id''',
            [(track_id, stream_url) for track_id, _, stream_url in attempts],
            template='(%s::text, %s::text)', page_size=100, fetch=True,
        )
        updated_ids = {row[0] for row in updated}
        for track_id, video_id, stream_url in attempts:
            if stream_url and track_id in updated_ids:
                self.mark_dirty(video_id)
        return updated_ids

    def requeue_dead_audio_track(
        self, series_id: str, youtube_video_id: str, status_code: int | None = None
    ) -> bool:
        """Removes a 404 AudioTrack and resets the Video to pending for re-upload."""
        deleted = self.delete_audio_track(series_id, youtube_video_id)
        last_error = (
            f"Audio.com returned HTTP {status_code}; queued for re-upload"
            if status_code in (404, 410)
            else "Audio.com item unavailable; queued for re-upload"
        )
        self.cur.execute(
            """UPDATE "Video" SET "audioUrl"=NULL, "updatedAt"=NOW() WHERE "id"=%s""",
            (youtube_video_id,),
        )
        self.cur.execute(
            """INSERT INTO "VideoPipelineStatus" ("videoId", "ingest", "updatedAt")
               VALUES (%s, jsonb_build_object('status', 'pending', 'lastError', %s), NOW())
               ON CONFLICT ("videoId") DO UPDATE SET
                 "ingest" = COALESCE("VideoPipelineStatus"."ingest", '{}'::jsonb)
                            || jsonb_build_object('status', 'pending', 'lastError', %s),
                 "updatedAt" = NOW()""",
            (youtube_video_id, last_error, last_error),
        )
        self.mark_dirty(youtube_video_id)
        return deleted

    def upsert_audio_series_and_track(
        self,
        *,
        series_id: str,
        series_title: str,
        series_description: str,
        series_speaker: str,
        series_category: str,
        series_language: str,
        cover_url: str | None,
        channel_id: str | None,
        group_id: str | None = None,
        published_at: Any,
        track: dict[str, Any],
    ) -> None:
        """Registers (or refreshes) an uploaded track and its series in Neon."""
        if getattr(self, "video_batch", None):
            self.video_batch.stage_track(track.get("youtubeVideoId") or track["id"], {
                "series_id": series_id, "series_title": series_title,
                "series_description": series_description, "series_speaker": series_speaker,
                "series_category": series_category, "series_language": series_language,
                "cover_url": cover_url, "channel_id": channel_id, "group_id": group_id,
                "published_at": published_at, "track": track,
            })
            return
        self.cur.execute(
            """SELECT "seriesId" FROM "AudioTrack" WHERE "id"=%s LIMIT 1""",
            (track["id"],),
        )
        prev_row = self.cur.fetchone()
        previous_series_id = prev_row[0] if prev_row and prev_row[0] != series_id else None

        self.cur.execute(
            """INSERT INTO "AudioSeries"
                 ("id","title","description","speaker","category","language",
                  "coverUrl","channelId","groupId","trackCount","latestPublishedAt",
                  "updatedAt","createdAt")
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,0,%s, NOW(), NOW())
               ON CONFLICT ("id") DO UPDATE SET
                 "title"=EXCLUDED."title",
                 "description"=EXCLUDED."description",
                 "speaker"=COALESCE("AudioSeries"."speaker", EXCLUDED."speaker"),
                 "category"=EXCLUDED."category",
                 "language"=EXCLUDED."language",
                 "coverUrl"=COALESCE("AudioSeries"."coverUrl", EXCLUDED."coverUrl"),
                 "channelId"=EXCLUDED."channelId",
                 "groupId"=COALESCE(EXCLUDED."groupId", "AudioSeries"."groupId"),
                 "updatedAt"=NOW()""",
            (
                series_id,
                series_title,
                series_description,
                series_speaker,
                series_category,
                series_language,
                cover_url,
                channel_id,
                group_id,
                published_at,
            ),
        )
        self.cur.execute(
            """INSERT INTO "AudioTrack"
                 ("id","seriesId","title","speaker","durationSeconds",
                  "audioUrl","streamUrl","thumbnailUrl","youtubeVideoId",
                  "publishedAt","updatedAt","createdAt")
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s, NOW(), NOW())
               ON CONFLICT ("id") DO UPDATE SET
                 "seriesId"=EXCLUDED."seriesId",
                 "title"=EXCLUDED."title",
                 "speaker"=EXCLUDED."speaker",
                 "durationSeconds"=EXCLUDED."durationSeconds",
                 "audioUrl"=EXCLUDED."audioUrl",
                 "streamUrl"=EXCLUDED."streamUrl",
                 "thumbnailUrl"=EXCLUDED."thumbnailUrl",
                 "youtubeVideoId"=EXCLUDED."youtubeVideoId",
                 "publishedAt"=EXCLUDED."publishedAt",
                 "updatedAt"=NOW()""",
            (
                track["id"],
                series_id,
                track["title"],
                track.get("speaker"),
                int(track.get("durationSeconds") or 0),
                track["audioUrl"],
                track.get("streamUrl"),
                track.get("thumbnailUrl"),
                track.get("youtubeVideoId"),
                track.get("publishedAt"),
            ),
        )
        for recompute_id in [sid for sid in (previous_series_id, series_id) if sid]:
            self.cur.execute(
                """UPDATE "AudioSeries" SET
                     "trackCount"=(SELECT COUNT(*) FROM "AudioTrack" WHERE "seriesId"=%s),
                     "latestPublishedAt"=(SELECT MAX("publishedAt") FROM "AudioTrack" WHERE "seriesId"=%s),
                     "updatedAt"=NOW()
                   WHERE "id"=%s""",
                (recompute_id, recompute_id, recompute_id),
            )
            if recompute_id == previous_series_id and recompute_id.startswith("grp-"):
                self.cur.execute(
                    """DELETE FROM "AudioSeries" WHERE "id"=%s AND "trackCount"=0""",
                    (recompute_id,),
                )
        if not getattr(self, "single_database", False):
            self.cur.execute(
                'DELETE FROM "local_deleted_audio_tracks" WHERE "video_id" = %s',
                (track.get("youtubeVideoId") or track["id"],),
            )
        else:
            invalidate_upstash_cache("audio-catalog")
        log.info("  registered track %s with Neon audio catalog (series: %s)", track["id"], series_id)

    def mark_short(self, video_id: str) -> None:
        """Marks a video as a short and ignores it from future audio processing."""
        if getattr(self, "video_batch", None):
            self.video_batch.short(video_id)
            return
        self.cur.execute(
              """UPDATE "Video" SET "type"='SHORT', "updatedAt"=NOW() WHERE "id"=%s""",
            (video_id,),
        )
        self.cur.execute(
            """INSERT INTO "VideoPipelineStatus" ("videoId", "ingest", "updatedAt")
               VALUES (%s, %s::jsonb, CURRENT_TIMESTAMP)
               ON CONFLICT ("videoId") DO UPDATE SET
                 "ingest" = COALESCE("VideoPipelineStatus"."ingest", '{}'::jsonb) || EXCLUDED."ingest",
                 "updatedAt" = CURRENT_TIMESTAMP""",
            (video_id, json.dumps({"status": "ignored", "lastError": "Ignored: YouTube Short detected"})),
        )

    def release_stale_processing(self) -> None:
        self.cur.execute(
            """UPDATE "VideoPipelineStatus"
               SET "ingest" = COALESCE("ingest", '{}'::jsonb) || '{"status":"pending"}'::jsonb,
                   "updatedAt" = CURRENT_TIMESTAMP
               WHERE "ingest"->>'status' = 'processing'"""
        )
        if self.cur.rowcount:
            log.info("Reset %d stale processing video(s) back to 'pending'", self.cur.rowcount)


# --------------------------------------------------------------------------- #
# Audio.com Client
# --------------------------------------------------------------------------- #
def norm_title(title: str | None) -> str:
    """Normalizes a title for Audio.com title-based dedupe matching."""
    if not title:
        return ""
    t = title.strip()
    # Strip YouTube-style suffixes: " (v12345)", " [720p]", trailing ids
    t = re.sub(r"\s*\(\s*[a-z0-9_-]{4,}\s*\)\s*$", "", t, flags=re.I)
    t = re.sub(r"\s*\[[^\]]*\]\s*$", "", t)
    t = re.sub(r"\s+", " ", t)
    return t.lower()


def clean_audiocom_tags(tags, limit: int = 5, max_len: int = 40) -> list[str]:
    """Audio.com accepts at most ``limit`` tags, each at most ``max_len`` chars.

    YouTube channel names and descriptions often exceed that length (or are
    empty), so tags are truncated/deduplicated here before the create call.
    """
    cleaned: list[str] = []
    for t in tags or []:
        s = str(t).strip()
        if not s:
            continue
        if len(s) > max_len:
            s = s[:max_len].rstrip()
        if s and s not in cleaned:
            cleaned.append(s)
        if len(cleaned) >= limit:
            break
    return cleaned


class AudioComClient:
    def __init__(self, token: str):
        import requests

        clean_token = token[7:].strip() if token.lower().startswith("bearer ") else token.strip()
        self._requests = requests
        self.token = clean_token
        self.api = "https://api.audio.com/v1"
        self.headers = {
            "Authorization": f"Bearer {clean_token}",
            "Accept": "application/json",
        }
        self._collection_cache: dict[str, str] = {}

    def get_or_create_collection(self, title: str) -> str | None:
        """
        Finds or creates an Audio.com collection matching the channel title.
        Returns the collection ID string or None on failure.
        """
        clean_title = title.strip()[:100]
        if not clean_title:
            return None
        lower_title = clean_title.lower()
        if lower_title in self._collection_cache:
            return self._collection_cache[lower_title]

        try:
            # 1. Check existing collections
            resp = self._requests.get(f"{self.api}/collection/list", headers=self.headers, timeout=20)
            if resp.status_code == 200:
                for col in (resp.json() or []):
                    c_title = col.get("title", "").strip()
                    c_id = str(col.get("id"))
                    self._collection_cache[c_title.lower()] = c_id
                    if c_title.lower() == lower_title:
                        return c_id

            # 2. Create collection if not found
            create_resp = self._requests.post(
                f"{self.api}/collection/create",
                headers=self.headers,
                json={"title": clean_title},
                timeout=20,
            )
            if create_resp.status_code in (200, 201):
                col_data = create_resp.json()
                col_id = str(col_data.get("id"))
                self._collection_cache[lower_title] = col_id
                log.info("  created new Audio.com collection '%s' (id: %s)", clean_title, col_id)
                return col_id
            else:
                log.warning("  failed to create Audio.com collection '%s': %s", clean_title, create_resp.text[:200])
        except Exception as e:
            log.warning("  get_or_create_collection error: %s", e)
        return None

    def add_to_collection(self, collection_id: str, audio_id: str) -> str:
        """Adds an audio track to a collection.

        Returns:
          - 'ok' on success
          - 'full' when Audio.com reports the 1000-item collection limit (HTTP 422)
          - 'error' on any other failure
        """
        try:
            resp = self._requests.post(
                f"{self.api}/collection/item/add?id={collection_id}",
                headers=self.headers,
                json={"audio": str(audio_id)},
                timeout=20,
            )
            if resp.status_code in (200, 201, 204):
                log.info("  added track %s to Audio.com collection %s", audio_id, collection_id)
                return "ok"
            if resp.status_code == 422 and "1000" in (resp.text or ""):
                log.info("  Audio.com collection %s reached 1000-item limit; will roll over to next part", collection_id)
                return "full"
            log.warning("  add to collection warning: %s %s", resp.status_code, resp.text[:200])
        except Exception as e:
            log.warning("  add_to_collection error: %s", e)
        return "error"

    def add_to_channel_collection(self, channel_name: str, audio_id: str, image_bytes: bytes | None = None) -> str | None:
        """Adds an audio track to the channel's Audio.com collection, rolling over
        to '<Channel> (Part 2)', '(Part 3)', etc. whenever a collection hits
        Audio.com's 1000-item cap.
        """
        base = (channel_name or "").strip()
        if not base:
            return None
        if not hasattr(self, "_active_part_cache"):
            self._active_part_cache: dict[str, int] = {}
        start_part = self._active_part_cache.get(base.lower(), 1)
        for part in range(start_part, start_part + 20):
            col_title = base[:100] if part == 1 else f"{base[:88]} (Part {part})"
            col_id = self.get_or_create_collection(col_title)
            if not col_id:
                return None
            status = self.add_to_collection(col_id, str(audio_id))
            if status == "ok":
                self._active_part_cache[base.lower()] = part
                if image_bytes:
                    self.upload_collection_image(col_id, image_bytes)
                return col_id
            if status == "full":
                self._active_part_cache[base.lower()] = part + 1
                continue
            return col_id
        return None

    def upload_audio_image(self, audio_id: str, image_bytes: bytes, mime: str = "image/jpeg") -> bool:
        """Uploads cover artwork for an audio track to Audio.com."""
        try:
            resp = self._requests.post(
                f"{self.api}/audio/image/create?id={audio_id}",
                headers=self.headers,
                json={"mime": mime, "size": len(image_bytes)},
                timeout=20,
            )
            if resp.status_code in (200, 201):
                data = resp.json()
                upload_url = data.get("url")
                success_hook = data.get("success")
                if upload_url:
                    put_resp = self._requests.put(upload_url, data=image_bytes, timeout=30)
                    if put_resp.status_code in (200, 201, 204):
                        if success_hook:
                            try:
                                self._requests.post(success_hook, timeout=10)
                            except Exception:
                                pass
                        log.info("  uploaded cover image to Audio.com track %s", audio_id)
                        return True
            else:
                log.warning("  audio/image/create warning (%s): %s", resp.status_code, resp.text[:200])
        except Exception as e:
            log.warning("  failed to upload track image to Audio.com: %s", e)
        return False

    def upload_collection_image(self, collection_id: str, image_bytes: bytes, mime: str = "image/jpeg") -> bool:
        """Uploads cover artwork for a collection to Audio.com."""
        try:
            resp = self._requests.post(
                f"{self.api}/collection/image/create?id={collection_id}",
                headers=self.headers,
                json={"mime": mime, "size": len(image_bytes)},
                timeout=20,
            )
            if resp.status_code in (200, 201):
                data = resp.json()
                upload_url = data.get("url")
                success_hook = data.get("success")
                if upload_url:
                    put_resp = self._requests.put(upload_url, data=image_bytes, timeout=30)
                    if put_resp.status_code in (200, 201, 204):
                        if success_hook:
                            try:
                                self._requests.post(success_hook, timeout=10)
                            except Exception:
                                pass
                        log.info("  uploaded cover image to Audio.com collection %s", collection_id)
                        return True
            else:
                log.warning("  collection/image/create warning (%s): %s", resp.status_code, resp.text[:200])
        except Exception as e:
            log.warning("  failed to upload collection image to Audio.com: %s", e)
        return False

    def find_existing_track_id(self, title: str) -> str | None:
        """Finds the first candidate audio id for this title, if any."""
        ids = self.find_existing_title_ids(title)
        return ids[0] if ids else None

    def find_existing_title_ids(self, title: str) -> list[str]:
        """Returns ALL Audio.com track ids whose title matches this one.

        Multiple audios can share a title (re-uploads, cross-posts), so callers
        must iterate candidates and pick one that is not already referenced by
        another Neon track (see audio_id_referenced).
        """
        clean_target = norm_title(title)
        if not clean_target:
            return []
        if not hasattr(self, "_existing_audio_cache"):
            self._existing_audio_cache: dict[str, list[str]] = {}
            try:
                page = 1
                while True:
                    resp = self._requests.get(
                        f"{self.api}/audio/list",
                        headers=self.headers,
                        params={"page": page, "limit": 50},
                        timeout=20,
                    )
                    if resp.status_code != 200:
                        break
                    items = resp.json()
                    if isinstance(items, dict):
                        items = items.get("data") or items.get("audios") or items.get("items") or []
                    if not items:
                        break
                    for item in items:
                        t = norm_title(item.get("title"))
                        aid = str(item.get("id", ""))
                        if t and aid and aid not in self._existing_audio_cache.setdefault(t, []):
                            self._existing_audio_cache[t].append(aid)
                    if len(items) < 50:
                        break
                    page += 1
            except Exception as e:
                log.warning("  failed to populate existing audio cache: %s", e)

        return self._existing_audio_cache.get(clean_target, [])

    def upload_audio(
        self,
        audio_file: Path,
        metadata: dict,
        collection_name: str | None = None,
        image_bytes: bytes | None = None,
        referenced_ids: set[str] | None = None,
        reuse_existing: bool = True,
    ) -> tuple[str, str | None]:
        """
        Uploads audio to Audio.com and returns (audio_url, None).
        - audio_url:  human-readable landing page (https://audio.com/{id})
        - stream_url: None; a separate batch worker resolves it after upload.

        ``referenced_ids`` (optional): Audio.com ids already claimed by another
        Neon track. A title-matched candidate is reused only when it is NOT in
        this set, so two videos never share one audio upload.
        """
        title = metadata.get("title", "Untitled Sermon")[:100]

        # 0. Check if an unreferenced track with this title was already uploaded
        candidates = self.find_existing_title_ids(title) if reuse_existing else []
        if referenced_ids is None:
            referenced_ids = set()
        for existing_id in candidates:
            if existing_id in referenced_ids:
                continue
            audio_url = f"https://audio.com/{existing_id}"
            if not self.is_audio_live(audio_url):
                continue
            log.info("  track '%s' already exists on Audio.com (id: %s), reusing existing", title, existing_id)
            return audio_url, None

        file_size = audio_file.stat().st_size
        mime = "audio/mpeg" if audio_file.suffix.lower() == ".mp3" else "audio/wav"

        log.info("  requesting presigned upload URL from Audio.com (%d bytes, %s)...", file_size, mime)

        # 1. Create audio entity & presigned URL. Audio.com has no post-create
        # metadata route (audio/{id} 404s), so all track metadata must be sent
        # here at creation time.
        desc = (metadata.get("description") or "")[:500]
        tags = clean_audiocom_tags(metadata.get("tags"))
        payload = {
            "title": title,
            "category": "podcast",
            "mime": mime,
            "size": file_size,
            "description": desc,
            "tags": tags,
            "is_listed": True,
        }
        def create_audio_entity() -> Any:
            response = self._requests.post(
                f"{self.api}/audio/create",
                headers=self.headers,
                json=payload,
                timeout=30,
            )
            # If 401, check Upstash Redis for a rotated token and retry once.
            if response.status_code == 401:
                fresh_token = get_audiocom_token_from_redis()
                if fresh_token and fresh_token != self.token:
                    log.info("  loaded refreshed AUDIO_COM_TOKEN from Redis; retrying create...")
                    self.token = fresh_token
                    self.headers["Authorization"] = f"Bearer {fresh_token}"
                    response = self._requests.post(
                        f"{self.api}/audio/create",
                        headers=self.headers,
                        json=payload,
                        timeout=30,
                    )
                if response.status_code == 401:
                    report_audiocom_auth_error(
                        f"Audio.com returned 401 Unauthorized: {response.text[:200]}"
                    )
            return response

        resp = create_audio_entity()
        if resp.status_code == 422 and tags:
            try:
                validation_errors = resp.json().get("errors") or {}
            except Exception:
                validation_errors = {}
            if isinstance(validation_errors, dict) and validation_errors.get("tags"):
                log.warning(
                    "  Audio.com rejected optional metadata tags; retrying track creation without tags."
                )
                payload["tags"] = []
                resp = create_audio_entity()
        if resp.status_code not in (200, 201):
            raise RuntimeError(f"Audio.com create failed: {resp.status_code} {resp.text[:300]}")

        create_data = resp.json()
        upload_url = create_data.get("url")
        success_hook = create_data.get("success")
        audio_info = create_data.get("audio") or {}
        audio_id = audio_info.get("id")

        if not upload_url or not audio_id:
            raise RuntimeError(f"Audio.com response missing url or audio id: {create_data}")

        # 2. Upload raw audio bytes to presigned URL
        file_size_mb = file_size / (1024 * 1024)
        log.info("  uploading %.2f MB to Audio.com storage...", file_size_mb)
        with open(audio_file, "rb") as f:
            upload_resp = self._requests.put(upload_url, data=f, timeout=600)
            if upload_resp.status_code not in (200, 201, 204):
                raise RuntimeError(f"Audio.com storage PUT failed: {upload_resp.status_code} {upload_resp.text[:300]}")

        # 3. Report success hook
        if success_hook:
            try:
                self._requests.post(success_hook, timeout=30)
            except Exception as e:
                log.warning("  success hook warning: %s", e)

        # 4. Upload track cover artwork if available
        if image_bytes:
            self.upload_audio_image(str(audio_id), image_bytes)

        # 5. Associate with collection if requested (auto-rollover at 1000-item cap)
        if collection_name:
            self.add_to_channel_collection(collection_name, str(audio_id), image_bytes=image_bytes)

        # 6. Track metadata is set at create time (see step 1); there is no
        #    Audio.com update route, so no follow-up metadata call is made.

        audio_url = f"https://audio.com/{audio_id}"

        # Stream resolution runs independently in bounded batches so upload
        # processing never waits on Audio.com transcoding.
        log.info("  successfully uploaded to Audio.com: %s (stream resolution queued)", audio_url)
        return audio_url, None

    def _resolve_stream_url(self, audio_id: str, max_attempts: int = 10, delay: int = 3) -> str | None:
        """
        Polls the Audio.com API for the transcoded stream URL.

        Audio.com transcodes uploads asynchronously. The preferred source of the
        stream is ``transcodings[].url`` (present once processing finishes); the
        legacy ``play.url`` field is NULL for older uploads, so it cannot be
        relied on as a primary source. Falls back to the original source file
        URL when no transcode is available yet, and retries up to max_attempts.
        """
        for attempt in range(1, max_attempts + 1):
            stream, status = self._fetch_stream_url_once(audio_id)
            if stream:
                log.info("  resolved stream URL on attempt %d/%d", attempt, max_attempts)
                return stream
            if status in (404, 410):
                log.warning("  Audio.com item %s is gone (HTTP %d)", audio_id, status)
                return None

            if attempt < max_attempts:
                time.sleep(delay)

        log.warning("  could not resolve stream URL after %d attempts (transcoding may still be in progress)", max_attempts)
        return None

    def _fetch_stream_url_once(self, audio_id: str) -> tuple[str | None, int | None]:
        """Makes one Audio.com view request and returns its stream/status."""
        try:
            resp = self._requests.get(
                f"{self.api}/audio/view?id={audio_id}",
                headers=self.headers,
                timeout=15,
            )
        except Exception as exc:
            log.warning("  stream URL request failed (%s)", type(exc).__name__)
            return None, None
        if resp.status_code != 200:
            return None, resp.status_code
        try:
            data = resp.json()
        except Exception:
            log.warning("  Audio.com returned invalid JSON for stream lookup")
            return None, resp.status_code
        transcodings = data.get("transcodings") or data.get("sources") or []
        stream = next(
            (
                t.get("url")
                for t in transcodings
                if (t.get("format") or "").lower() == "mp3" and t.get("url")
            ),
            None,
        )
        if not stream:
            play = data.get("play") or {}
            stream = play.get("url") or play.get("stream_url") or play.get("streamUrl")
        return stream, resp.status_code

    def check_audio_status(self, audio_url: str) -> int | None:
        """Returns the HTTP status code from Audio.com ``/audio/view``, or None on error."""
        if not audio_url or "audio.com/" not in audio_url:
            return None
        audio_id = audio_url.split("audio.com/")[-1].split("?")[0]
        audio_id = "".join(ch for ch in audio_id if ch.isdigit())
        if not audio_id:
            return None
        try:
            resp = self._requests.get(
                f"{self.api}/audio/view?id={audio_id}",
                headers=self.headers,
                timeout=15,
            )
            return resp.status_code
        except Exception as e:
            log.warning("  live-check for audio %s failed: %s", audio_id, e)
            return None

    def is_audio_live(self, audio_url: str) -> bool:
        """
        Checks whether an Audio.com URL points at an audio that still exists.

        Used before reusing a catalog entry: the Neon track may reference an
        audio id that has since been deleted on Audio.com (404). A deleted
        audio must be re-uploaded, not silently reused.
        """
        return self.check_audio_status(audio_url) == 200

    def purge_all(self) -> int:
        """
        Deletes ALL audio uploads and collections from the Audio.com account.
        Returns the total number of audio tracks deleted.
        """
        deleted = 0

        # 1. Delete all audio tracks
        log.info("Fetching all Audio.com uploads for deletion...")
        try:
            # List all audio
            page = 1
            audio_ids: list[str] = []
            while True:
                resp = self._requests.get(
                    f"{self.api}/audio/list",
                    headers=self.headers,
                    params={"page": page, "limit": 100},
                    timeout=20,
                )
                if resp.status_code != 200:
                    log.warning("  audio/list returned %s, stopping enumeration", resp.status_code)
                    break
                items = resp.json()
                if not items:
                    break
                if isinstance(items, dict):
                    items = items.get("data") or items.get("audios") or items.get("items") or []
                for item in items:
                    aid = str(item.get("id", ""))
                    if aid:
                        audio_ids.append(aid)
                if len(items) < 100:
                    break
                page += 1

            log.info("  found %d audio track(s) to delete", len(audio_ids))
            for aid in audio_ids:
                try:
                    dr = self._requests.post(
                        f"{self.api}/audio/delete?id={aid}",
                        headers=self.headers,
                        timeout=15,
                    )
                    if dr.status_code in (200, 204):
                        deleted += 1
                        log.info("  deleted audio %s (%d/%d)", aid, deleted, len(audio_ids))
                    else:
                        log.warning("  failed to delete audio %s: %s", aid, dr.status_code)
                except Exception as e:
                    log.warning("  error deleting audio %s: %s", aid, e)

        except Exception as e:
            log.error("  error listing Audio.com uploads: %s", e)

        # 2. Delete all collections
        try:
            resp = self._requests.get(f"{self.api}/collection/list", headers=self.headers, timeout=20)
            if resp.status_code == 200:
                collections = resp.json() or []
                log.info("  found %d collection(s) to delete", len(collections))
                for col in collections:
                    cid = str(col.get("id", ""))
                    if cid:
                        try:
                            dr = self._requests.post(
                                f"{self.api}/collection/delete?id={cid}",
                                headers=self.headers,
                                timeout=15,
                            )
                            if dr.status_code in (200, 204):
                                log.info("  deleted collection %s", cid)
                            else:
                                log.warning("  failed to delete collection %s: %s", cid, dr.status_code)
                        except Exception as e:
                            log.warning("  error deleting collection %s: %s", cid, e)
        except Exception as e:
            log.error("  error listing Audio.com collections: %s", e)

        self._collection_cache.clear()
        log.info("Audio.com purge complete: %d audio track(s) deleted", deleted)
        return deleted

def slugify(text: str) -> str:
    """Creates a clean URL-safe slug for series IDs."""
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "_", text.strip().lower()).strip("_")
    return cleaned or "misc"


def map_language(lang_code: str | None) -> str:
    """Maps ISO language codes to readable names matching AudioSeries convention."""
    if not lang_code:
        return "English"
    code = lang_code.lower().strip()
    mapping = {
        "en": "English",
        "ta": "Tamil",
        "te": "Telugu",
        "hi": "Hindi",
        "ml": "Malayalam",
        "kn": "Kannada",
        "mr": "Marathi",
        "es": "Spanish",
        "fr": "French",
        "de": "German",
        "pt": "Portuguese",
        "ru": "Russian",
        "zh": "Chinese",
    }
    return mapping.get(code, code.capitalize())


def detect_category(channel_name: str) -> str:
    combined = channel_name.lower()
    keywords = [
        "song", "music", "hymn", "worship", "choir", "praise",
        "paadalgal", "padalgal", "geethangal", "keerthanai", "sangeet",
        "valibam", "மாசில்லா",
    ]
    for kw in keywords:
        if kw in combined:
            return "Songs"
    return "YouTube"


def detect_languages(title: str, description: str, default_lang: str = "English") -> tuple[str, str | None]:
    """
    Detects primary and secondary (translation) languages from title and description.
    Returns: (primary_lang, secondary_lang) e.g. ('Tamil', 'English') or ('English', None).
    """
    text = f"{title or ''}\n{description or ''}"
    lower = text.lower()

    # 1. Check explicit translation / bilingual patterns
    bilingual_patterns = [
        (r'tamil[-/\s&]+english|english[-/\s&]+tamil|\[tamil-english\]', 'Tamil', 'English'),
        (r'hindi[-/\s&]+english|english[-/\s&]+hindi|\[hindi-english\]', 'Hindi', 'English'),
        (r'telugu[-/\s&]+english|english[-/\s&]+telugu', 'Telugu', 'English'),
        (r'malayalam[-/\s&]+english|english[-/\s&]+malayalam', 'Malayalam', 'English'),
        (r'kannada[-/\s&]+english|english[-/\s&]+kannada', 'Kannada', 'English'),
        (r'spanish[-/\s&]+english|english[-/\s&]+spanish', 'Spanish', 'English'),
    ]
    for pattern, lang1, lang2 in bilingual_patterns:
        if re.search(pattern, lower):
            return lang1, lang2

    # 2. Check translation mentions in text
    translation_match = re.search(r'\b(tamil|hindi|telugu|malayalam|kannada|spanish)\s+(?:translation|audio|dubbed|dubbing)\b', lower)
    if translation_match:
        trans_lang = translation_match.group(1).capitalize()
        return trans_lang, 'English'

    # 3. Unicode script detection
    tamil_chars = len(re.findall(r'[\u0B80-\u0BFF]', text))
    hindi_chars = len(re.findall(r'[\u0900-\u097F]', text))
    telugu_chars = len(re.findall(r'[\u0C00-\u0C7F]', text))
    malayalam_chars = len(re.findall(r'[\u0D00-\u0D7F]', text))
    kannada_chars = len(re.findall(r'[\u0C80-\u0CFF]', text))
    latin_words = len(re.findall(r'[a-zA-Z]{3,}', text))

    script_counts = {
        'Tamil': tamil_chars,
        'Hindi': hindi_chars,
        'Telugu': telugu_chars,
        'Malayalam': malayalam_chars,
        'Kannada': kannada_chars,
    }
    
    top_script, top_score = max(script_counts.items(), key=lambda x: x[1])

    if top_score >= 5:
        # Substantial Indic script found
        secondary = "English" if latin_words >= 3 else None
        return top_script, secondary

    # 4. Check single language keyword in romanized text
    if any(kw in lower for kw in ['tamil', 'tamizh']):
        return 'Tamil', None if 'english' not in lower else 'English'
    if 'hindi' in lower:
        return 'Hindi', None if 'english' not in lower else 'English'
    if 'telugu' in lower:
        return 'Telugu', None if 'english' not in lower else 'English'
    if 'malayalam' in lower:
        return 'Malayalam', None if 'english' not in lower else 'English'
    if 'kannada' in lower:
        return 'Kannada', None if 'english' not in lower else 'English'
    if any(kw in lower for kw in ['spanish', 'español']):
        return 'Spanish', None if 'english' not in lower else 'English'

    return default_lang or "English", None


# --------------------------------------------------------------------------- #
# Speaker Extraction & Canonical Mapping
# --------------------------------------------------------------------------- #
KNOWN_SPEAKERS_MAP = {
    # Poonen Family
    "zac poonen": "Zac Poonen",
    "zac poone": "Zac Poonen",
    "zac ponnen": "Zac Poonen",
    "zac pooen": "Zac Poonen",
    "bro zac": "Zac Poonen",
    "bro. zac": "Zac Poonen",
    "brother zac": "Zac Poonen",
    "சகரியா பூணன்": "Zac Poonen",
    "சகரியா  பூணன்": "Zac Poonen",
    "annie poonen": "Annie Poonen",
    "dr. annie poonen": "Annie Poonen",
    "dr annie poonen": "Annie Poonen",
    "sister annie poonen": "Annie Poonen",
    "ஆனி பூணன்": "Annie Poonen",
    "santosh poonen": "Santosh Poonen",
    "santhosh poonen": "Santosh Poonen",
    "சந்தோஷ் பூணன்": "Santosh Poonen",
    "sandeep poonen": "Sandeep Poonen",
    "சந்தீப் பூணன்": "Sandeep Poonen",
    "sanjay poonen": "Sanjay Poonen",
    "sunil poonen": "Sunil Poonen",

    # CFC Bangalore Elders & Speakers
    "charles banna": "Charles Banna",
    "john pereira": "John Pereira",
    "ஜான் பெரேரா": "John Pereira",
    "danish thomas": "Danish Thomas",
    "suresh abraham": "Suresh Abraham",
    "paul williams": "Paul Williams",
    "ian robson": "Ian Robson",
    "இயன் ராப்சன்": "Ian Robson",

    # Chennai & Tamil Nadu CFC Elders & Speakers
    "sam varghese": "Sam Varghese",
    "sam vaeghese": "Sam Varghese",
    "sam vargese": "Sam Varghese",
    "சாம் வர்கீஸ்": "Sam Varghese",
    "jesudoss": "Jesudoss",
    "ஜேசுதாஸ்": "Jesudoss",
    "michael": "Michael",
    "mishael jesuraj": "Michael",
    "மைகேல்": "Michael",
    "மைக்கேல்": "Michael",
    "vincent": "Vincent",
    "vincent wilson": "Vincent",
    "வின்சென்ட்": "Vincent",
    "chellaiah": "Chellaiah",
    "chellaiya": "Chellaiah",
    "செல்லையா": "Chellaiah",
    "prakasam": "Prakasam",
    "arputha prakasam": "Prakasam",
    "பிரகாசம்": "Prakasam",
    "அற்புத பிரகாசம்": "Prakasam",
    "victor ramanathan": "Victor Ramanathan",
    "bro victor": "Victor Ramanathan",
    "bro. victor": "Victor Ramanathan",
    "விக்டர்": "Victor Ramanathan",
    "francis": "Francis",
    "பிரான்சிஸ்": "Francis",
    "parisutham": "Parisutham",
    "பரிசுத்தம்": "Parisutham",
    "deivaprakash": "Deivaprakash",
    "devaprakash": "Deivaprakash",
    "deivaprakasam": "Deivaprakash",
    "தெய்வபிரகாஷ்": "Deivaprakash",
    "தெய்வப்பிரகாஷ்": "Deivaprakash",
    "தெய்வபிரகாசம்": "Deivaprakash",
    "mathaiya": "Mathaiya",
    "mathiya": "Mathaiya",
    "மாத்தையா": "Mathaiya",
    "antony jackson": "Antony Jackson",
    "bobby antony": "Bobby Antony",
    "charles antony": "Charles Antony",
    "chuck antony": "Charles Antony",
    "thavaseelan": "Thavaseelan",
    "jeyaseelan": "Jeyaseelan",
    "தவசீலன்": "Thavaseelan",
    "finney": "Finney",
    "ஃபின்னி": "Finney",
    "பின்னி": "Finney",
    "srinivasan": "Srinivasan",
    "சீனிவாசன்": "Srinivasan",
    "prabahar": "Prabahar",
    "prabhakar": "Prabahar",
    "robert prabhakar": "Prabahar",
    "பிரபாகர்": "Prabahar",
    "ezekiaraj": "Ezekiaraj",
    "ezekia raj": "Ezekiaraj",
    "எசேக்கியராஜ்": "Ezekiaraj",
    "எசேக்கியாராஜ்": "Ezekiaraj",
    "joyson silva": "Joyson Silva",
    "joyson": "Joyson Silva",
    "ஜாய்சன் சில்வா": "Joyson Silva",
    "ஜாய்சன்": "Joyson Silva",
    "joji samuel": "Joji Samuel",
    "geoji samuel": "Joji Samuel",
    "geoji t samuel": "Joji Samuel",
    "joji t samuel": "Joji Samuel",
    "ஜியோஜி சாமுவேல்": "Joji Samuel",
    "calvin": "Calvin",
    "prabhu joshua": "Prabhu Joshua",
    "spn raj": "SPN Raj",
    "raja kannan": "Raja Kannan",
    "இராஜா கண்ணண்": "Raja Kannan",
    "rajesh pon samuel": "Rajesh Pon Samuel",
    "rizanth francis": "Rizanth Francis",
    "rizanth": "Rizanth Francis",
    "janardhanan": "Janardhanan",
    "janarthanan": "Janardhanan",
    "jayakumar": "Jayakumar",
    "ஜெயக்குமார்": "Jayakumar",
    "jayaprakash": "Jayaprakash",
    "ஜெயபிரகாஷ்": "Jayaprakash",
    "joby joseph": "Joby Joseph",
    "john polo": "John Polo",
    "ஜான் போலோ": "John Polo",
    "jose jacob": "Jose Jacob",
    "juvanis": "Juvanis",
    "யுவானிஸ்": "Juvanis",
    "mathew thomas": "Mathew Thomas",
    "matthew thomas": "Mathew Thomas",
    "palanisamy": "Palanisamy",
    "பழனிச்சாமி": "Palanisamy",
    "settu": "Settu",
    "சேட்டு": "Settu",
    "sundaresan": "Sundaresan",

    # Regional Indian CFC Elders
    "joseph kuruvilla": "Joseph Kuruvilla",
    "abraham isac": "Abraham Isac",
    "abraham isaac": "Abraham Isac",
    "ஆபிரகாம் ஐசக்": "Abraham Isac",
    "abraham varghese": "Abraham Varghese",
    "samuel": "Samuel",
    "bro samuel": "Samuel",
    "சாமுவேல்": "Samuel",
    "vedaiyan": "Vedaiyan",
    "bro vedaiyan": "Vedaiyan",

    # RLCF & NCCF (US)
    "ajay chakravarthy": "Ajay Chakravarthy",
    "அஜய் சக்ரவர்த்தி": "Ajay Chakravarthy",
    "olu talabi": "Olu Talabi",
    "david bertsch": "David Bertsch",
    "jeremy utley": "Jeremy Utley",
    "bobby mcdonald": "Bobby McDonald",
    "wenhai pan": "Wenhai Pan",
    "taylor seaton": "Taylor Seaton",
    "andrei pavlov": "Andrei Pavlov",
    "senthil thangaraj": "Senthil Thangaraj",
    "santhosh selvaraj": "Santhosh Selvaraj",
    "arnaldo brasil": "Arnaldo Brasil",

    # Songwriters & Authors
    "abraham plammootil": "Abraham Plammootil",
    "graham kendrick": "Graham Kendrick",
    "don moen": "Don Moen",
    "robin mark": "Robin Mark",
    "brian doerksen": "Brian Doerksen",
    "don francisco": "Don Francisco",
    "paul washer": "Paul Washer",
    "billy graham": "Billy Graham",
    "பில்லி கிரஹாம்": "Billy Graham",
}

KNOWN_SPEAKERS_SORTED = sorted(KNOWN_SPEAKERS_MAP.keys(), key=lambda x: len(x), reverse=True)

BLACKLIST_TERMS = {
    'holy spirit', 'jesus christ', 'word of god', 'bible study', 'sunday service',
    'sunday message', 'cfc india', 'cfc bangalore', 'christian fellowship',
    'fellowship church', 'gods word', 'daily devotion', 'morning devotion',
    'youth meeting', 'church service', 'conference message', 'special meeting',
    'tamil message', 'hindi message', 'telugu message', 'malayalam message',
    'english message', 'nccf church', 'rlcf church', 'new covenant', 'river of life',
    'cfc live', 'live stream', 'part', 'chapter', 'verse', 'session', 'godly life',
    'spiritual life', 'new covenant life', 'old covenant', 'new testament', 'old testament',
    'full sermon', 'full message', 'clip message', 'tamil christian song', 'the great commandment',
    'sharing time', 'brothers sharing', 'church sharing', 'bread breaking', 'main message',
    'family meeting', 'child dedication', 'youth camp songs', 'special sunday meeting',
    'wednesday meeting', 'sunday special meeting', 'wednesday special meeting',
    'all that jesus taught', 'through the bible', 'devotion to christ', 'title', 'subject', 'topic', 'series'
}

STOP_WORDS = {
    'and', 'in', 'the', 'of', 'for', 'with', 'at', 'on', 'to', 'from', 'by', 'as',
    'during', 'while', 'when', 'after', 'before', 'about', 'over', 'under', 'into', 'upon', 'through',
    'part', 'session', 'chapter', 'verse', 'message', 'sermon', 'sharing', 'service',
    'meeting', 'live', 'stream', 'video', 'tamil', 'english', 'hindi', 'telugu', 'malayalam',
    'today', 'day', 'date', 'place', 'church', 'fellowship', 'sunday', 'wednesday',
    'speaks', 'spoke', 'teaching', 'study', 'answers', 'questions', 'qa', 'q&a', 'title', 'subject', 'topic', 'series'
}

HEURISTIC_PATTERNS = [
    re.compile(r'(?:Bro\.?|Brother|Br\.|Dr\.|Pastor|Pr\.|Sister|Sis\.|சகோ\.?|சகோதரர்|சகோதரி)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}|[\u0B80-\u0BFF]+(?:\s+[\u0B80-\u0BFF]+){0,2})'),
    re.compile(r'(?:Speaker:?|by)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2}|[\u0B80-\u0BFF]+(?:\s+[\u0B80-\u0BFF]+){1,2})', re.I),
    re.compile(r'[-|–—]\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})\s*$', re.M),
    re.compile(r'\|\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})\s*$', re.M),
]


def clean_extracted_name(raw: str) -> str:
    cleaned = re.sub(r'^(?:Bro\.?|Brother|Br\.|Dr\.|Pastor|Pr\.|Sister|Sis\.|சகோ\.?|சகோதரர்|சகோதரி)\s*', '', raw, flags=re.I).strip()
    cleaned = re.sub(r'[\r\n\t]+', ' ', cleaned).strip()
    cleaned = re.sub(r'\s*[-|–—:,]\s*$', '', cleaned).strip()
    return cleaned


def extract_speaker(title: str, description: str, default_speaker: str) -> str:
    """
    Extracts the speaker name from title/description:
    1. Checks for known speakers (and transliterations/aliases).
    2. If no known match, uses heuristic pattern extraction for any person name.
    3. Falls back to default_speaker (uploader or channel name).
    """
    title = title or ""
    description = description or ""
    title_lower = title.lower()
    desc_lower = description.lower()

    # 1. Match known speakers in title
    for key in KNOWN_SPEAKERS_SORTED:
        pattern = r'(?:\b|_)' + re.escape(key) + r'(?:\b|_)' if re.match(r'^[a-z0-9\s\.]+$', key) else re.escape(key)
        if re.search(pattern, title_lower):
            return KNOWN_SPEAKERS_MAP[key]

    # 2. Match known speakers in description
    for key in KNOWN_SPEAKERS_SORTED:
        pattern = r'(?:\b|_)' + re.escape(key) + r'(?:\b|_)' if re.match(r'^[a-z0-9\s\.]+$', key) else re.escape(key)
        if re.search(pattern, desc_lower):
            return KNOWN_SPEAKERS_MAP[key]

    # 3. Heuristic Person Name Extraction from Title, then Description
    for text in [title, description]:
        for p in HEURISTIC_PATTERNS:
            for m in p.finditer(text):
                candidate = clean_extracted_name(m.group(1))
                if len(candidate) >= 3 and candidate.lower() not in BLACKLIST_TERMS:
                    # Trim trailing / leading stop words
                    parts = candidate.split()
                    while parts and parts[-1].lower() in STOP_WORDS:
                        parts.pop()
                    while parts and parts[0].lower() in STOP_WORDS:
                        parts.pop(0)

                    if 1 <= len(parts) <= 3:
                        trimmed_name = ' '.join(parts)
                        if trimmed_name.lower() in BLACKLIST_TERMS:
                            continue
                        # Check words are capitalized or Tamil
                        if all(p[0].isupper() or ord(p[0]) > 127 for p in parts if p):
                            if not any(p.lower() in STOP_WORDS for p in parts):
                                return trimmed_name.title() if trimmed_name.isascii() else trimmed_name

    return default_speaker


def is_short_content(
    title: str,
    desc: str,
    duration: int,
    width: int = 0,
    height: int = 0,
    is_song_channel: bool = False,
) -> bool:
    """
    Returns True if the video is detected as a YouTube Short.
    Criteria:
    - Duration <= 90 seconds (standard YouTube Short limit) - skipped for song channels
    - Vertical aspect ratio (height > width > 0)
    - Explicit hashtag (#short or #shorts)
    """
    if not is_song_channel and 0 < duration <= 90:
        return True
    if height > 0 and width > 0 and height > width:
        return True
    combined = f"{title} {desc}".lower()
    if "#short" in combined or "#shorts" in combined:
        return True
    return False


# --------------------------------------------------------------------------- #
# Audio Extraction
# --------------------------------------------------------------------------- #
def extract_audio(video_id: str, out_dir: Path) -> tuple[Path, dict]:
    """
    Extracts high-quality MP3 audio and video metadata using yt-dlp.
    """
    url = f"https://www.youtube.com/watch?v={video_id}"
    log.info("  extracting audio from %s...", url)

    cmd = [
        "yt-dlp",
        "--no-playlist",
        "--extract-audio",
        "--audio-format", "mp3",
        "--audio-quality", "0",
        "--write-info-json",
        "-o", str(out_dir / f"{video_id}.%(ext)s"),
        url,
    ]
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(f"yt-dlp extraction failed: {result.stderr.strip()[-500:]}")

    mp3_path = out_dir / f"{video_id}.mp3"
    if not mp3_path.exists():
        matches = list(out_dir.glob(f"{video_id}*.mp3"))
        if not matches:
            raise RuntimeError(f"yt-dlp finished but no mp3 file found in {out_dir}")
        mp3_path = matches[0]

    metadata: dict[str, Any] = {}
    info_path = mp3_path.with_suffix(".info.json")
    if not info_path.exists():
        # Check original video_id pattern
        candidate = out_dir / f"{video_id}.info.json"
        if candidate.exists():
            info_path = candidate

    if info_path.exists():
        try:
            with open(info_path, "r", encoding="utf-8") as f:
                info = json.load(f)
                metadata = {
                    "title": info.get("title", ""),
                    "description": info.get("description", ""),
                    "tags": info.get("tags", []),
                    "duration": int(info.get("duration", 0)),
                    "thumbnail": info.get("thumbnail") or f"https://img.youtube.com/vi/{video_id}/hqdefault.jpg",
                    "uploader": info.get("uploader", ""),
                    "width": int(info.get("width") or 0),
                    "height": int(info.get("height") or 0),
                }
        except Exception as e:
            log.warning("  failed to parse info.json: %s", e)

    return mp3_path, metadata


# --------------------------------------------------------------------------- #
# Processing Orchestration
# --------------------------------------------------------------------------- #
def parse_duration_seconds(dur: str | None) -> int:
    """Parses DB duration text ('52:26', '1:14:33') into seconds."""
    if not dur:
        return 0
    parts = str(dur).strip().split(":")
    try:
        nums = [int(p) for p in parts if p != ""]
    except ValueError:
        return 0
    if not nums:
        return 0
    total = 0
    for n in nums:
        total = total * 60 + n
    return total


def collection_for_generation(name: str | None, single_database: bool) -> str | None:
    if not name or not single_database:
        return name
    return f"[Prod V2] {name}"


def process_video(db: Database, audiocom: AudioComClient, cfg: Config, row: tuple) -> None:
    if len(row) >= 12:
        video_id, title, channel, published_at, db_desc, channel_lang, channel_id, db_duration, db_thumbnail, media_kind, group_id, group_name = row[:12]
    else:
        video_id, title, channel, published_at, db_desc, channel_lang, channel_id, db_duration, db_thumbnail = row[:9]
        media_kind, group_id, group_name = "VIDEO", None, None

    media_kind = (media_kind or "VIDEO").upper()
    is_curated_override = media_kind == "SONG" or (channel_id is None) or (group_id is not None)
    log.info(">> Processing video: %s | %s (%s, kind=%s)", video_id, title, channel, media_kind)

    db.mark_processing(video_id)
    try:
        if media_kind == "SHORT":
            log.info("  >> Skipping %s: explicitly marked as SHORT", video_id)
            db.mark_short(video_id)
            return

        if media_kind == "SONG":
            series_category = "Songs"
            series_id = f"grp-song-{group_id}" if group_id else "grp-song-curated"
            series_title = (group_name or "").strip() if group_id else "Curated Songs"
            collection_name = series_title
        elif not channel_id:
            series_category = "YouTube"
            series_id = f"grp-yt-{group_id}" if group_id else "grp-yt-curated"
            series_title = (group_name or "").strip() if group_id else "Curated Videos"
            collection_name = series_title
        else:
            series_category = detect_category(channel)
            series_id = slugify(channel)
            series_title = (channel or "").strip() or "General Sermons"
            collection_name = (channel or "").strip()

        collection_name = collection_for_generation(collection_name, cfg.single_database)

        # Skip YouTube Shorts up-front when possible (DB title hint) unless curated
        db_title = (title or "").strip()
        if not is_curated_override and db_title and ("#short" in db_title.lower() or "#shorts" in db_title.lower()):
            log.info("  >> Skipping %s: short hashtag in title",
                     video_id)
            db.mark_short(video_id)
            return

        with tempfile.TemporaryDirectory(prefix="proc_", dir=str(cfg.work_dir)) as tmp:
            tmp_path = Path(tmp)

            # 0. Check if the track is already in the Neon audio catalog (same or moved series)
            existing_by_video = db.find_audio_track_by_video(video_id)
            if not isinstance(existing_by_video, dict):
                existing_by_video = None
            existing_track = db.find_audio_track(series_id, video_id) or existing_by_video
            if existing_track:
                if audiocom.is_audio_live(existing_track["audioUrl"]):
                    if existing_track.get("seriesId") == series_id:
                        log.info("  >> Track %s already in the Neon audio catalog (%s). Reusing.",
                                 video_id, existing_track["audioUrl"])
                        return (video_id, existing_track["audioUrl"])
                    log.info("  >> Moving existing AudioTrack %s from %s -> %s",
                             video_id, existing_track.get("seriesId"), series_id)
                    speaker = extract_speaker(title, db_desc, channel or "Unknown")
                    primary_lang, _ = detect_languages(title or "", db_desc, map_language(channel_lang))
                    thumbnail = db_thumbnail or existing_track.get("thumbnailUrl") or f"https://img.youtube.com/vi/{video_id}/hqdefault.jpg"
                    pub_date = published_at if isinstance(published_at, str) or hasattr(published_at, "isoformat") else existing_track.get("publishedAt")
                    db.upsert_audio_series_and_track(
                        series_id=series_id,
                        series_title=series_title,
                        series_description=f"Audio sermons and messages from {series_title}",
                        series_speaker=speaker if not group_id else "Curated Collection",
                        series_category=series_category,
                        series_language="" if group_id else map_language(primary_lang),
                        cover_url=None if group_id else thumbnail,
                        channel_id=channel_id,
                        group_id=group_id,
                        published_at=pub_date,
                        track={
                            "id": existing_track.get("id") or video_id,
                            "title": title,
                            "speaker": speaker,
                            "youtubeVideoId": video_id,
                            "thumbnailUrl": thumbnail,
                            "publishedAt": pub_date,
                            "durationSeconds": existing_track.get("durationSeconds") or parse_duration_seconds(db_duration),
                            "audioUrl": existing_track["audioUrl"],
                            "streamUrl": existing_track.get("streamUrl"),
                        },
                    )
                    return (video_id, existing_track["audioUrl"])
                log.warning("  >> Track %s references deleted Audio.com audio (%s). Removing and re-uploading.",
                            video_id, existing_track["audioUrl"])
                db.delete_audio_track(existing_track.get("seriesId") or series_id, video_id)

            # 1. Title-match against Audio.com BEFORE downloading the audio:
            #    if an upload with this title already exists and is not wired to
            #    another track, register it directly from DB metadata and skip
            #    the download+upload entirely.
            # V2 never reuses another upload. Loading the entire audio catalog
            # for every video otherwise transfers the same rows repeatedly.
            referenced_ids = set() if cfg.single_database else db.referenced_audio_ids()
            matched_id = None
            candidates = audiocom.find_existing_title_ids(title or "") if not cfg.single_database else []
            for candidate_id in candidates:
                if candidate_id in referenced_ids:
                    continue
                if not audiocom.is_audio_live(f"https://audio.com/{candidate_id}"):
                    log.warning("  >> Title match %s points at deleted Audio.com audio (%s). Skipping.",
                                title, candidate_id)
                    continue
                matched_id = candidate_id
                break

            if matched_id:
                audio_url = f"https://audio.com/{matched_id}"
                stream_url = None
                speaker = extract_speaker(title, db_desc, channel or "Unknown")
                primary_lang, _ = detect_languages(title or "", db_desc, map_language(channel_lang))
                thumbnail = db_thumbnail or f"https://img.youtube.com/vi/{video_id}/hqdefault.jpg"
                pub_date = published_at if isinstance(published_at, str) or hasattr(published_at, "isoformat") else None
                log.info("  >> Found existing Audio.com upload '%s' (id: %s). Registering track without download.",
                         title, matched_id)
                db.upsert_audio_series_and_track(
                    series_id=series_id,
                    series_title=series_title,
                    series_description=f"Audio sermons and messages from {series_title}",
                    series_speaker=speaker if not group_id else "Curated Collection",
                    series_category=series_category,
                    series_language="" if group_id else map_language(primary_lang),
                    cover_url=None if group_id else thumbnail,
                    channel_id=channel_id,
                    group_id=group_id,
                    published_at=pub_date,
                    track={
                        "id": video_id,
                        "title": title,
                        "speaker": speaker,
                        "youtubeVideoId": video_id,
                        "thumbnailUrl": thumbnail,
                        "publishedAt": pub_date,
                        "durationSeconds": parse_duration_seconds(db_duration),
                        "audioUrl": audio_url,
                        "streamUrl": stream_url,
                    },
                )
                if collection_name:
                    audiocom.add_to_channel_collection(collection_name, str(matched_id))
                log.info(">> Successfully completed (reused existing upload): %s", video_id)
                return (video_id, audio_url)

            # 2. No match: download the audio from YouTube.
            audio_file, meta = extract_audio(video_id, tmp_path)

            final_title = meta.get("title") or title or "Untitled Audio"
            final_desc = meta.get("description") or db_desc or ""
            final_tags = meta.get("tags") or []
            default_speaker = meta.get("uploader") or channel or "Unknown"
            speaker = extract_speaker(final_title, final_desc, default_speaker)
            primary_lang, secondary_lang = detect_languages(final_title, final_desc, map_language(channel_lang))
            duration = meta.get("duration") or 0
            thumbnail = meta.get("thumbnail") or f"https://img.youtube.com/vi/{video_id}/hqdefault.jpg"
            width = meta.get("width", 0)
            height = meta.get("height", 0)

            # Skip YouTube Shorts unless curated/Song override is active
            is_song = media_kind == "SONG" or series_category == "Songs"
            if not is_curated_override and is_short_content(final_title, final_desc, duration, width, height, is_song_channel=is_song):
                log.info("  >> Skipping %s: detected as YouTube Short (duration: %ss, %sx%s)", video_id, duration, width, height)
                db.mark_short(video_id)
                return

            # Build rich Audio.com metadata tags (speaker, languages, channel)
            audio_tags = list(final_tags)
            for meta_tag in [speaker, primary_lang, secondary_lang, channel]:
                if meta_tag and meta_tag not in audio_tags:
                    audio_tags.append(meta_tag)

            # 3. Upload to Audio.com (and link to channel/group collection). The
            #    upload path re-checks title dedupe as a final safety net and
            #    only reuses an orphan (unreferenced) upload.
            audio_url, stream_url = audiocom.upload_audio(
                audio_file,
                {
                    "title": final_title,
                    "description": video_id,
                    "tags": audio_tags,
                },
                collection_name=collection_name,
                referenced_ids=referenced_ids,
                reuse_existing=not cfg.single_database,
            )
            # 4. Register the track and its series directly in PostgreSQL (Neon)
            pub_date = published_at if isinstance(published_at, str) or hasattr(published_at, "isoformat") else None
            db.upsert_audio_series_and_track(
                series_id=series_id,
                series_title=series_title,
                series_description=f"Audio sermons and messages from {series_title}",
                series_speaker=speaker if not group_id else "Curated Collection",
                series_category=series_category,
                series_language="" if group_id else map_language(primary_lang),
                cover_url=None if group_id else thumbnail,
                channel_id=channel_id,
                group_id=group_id,
                published_at=pub_date,
                track={
                    "id": video_id,
                    "title": final_title,
                    "speaker": speaker,
                    "youtubeVideoId": video_id,
                    "thumbnailUrl": thumbnail,
                    "publishedAt": pub_date,
                    "durationSeconds": int(duration),
                    "audioUrl": audio_url,
                    "streamUrl": stream_url,
                },
            )

            log.info(">> Successfully completed: %s", video_id)
            return (video_id, audio_url)

    except Exception as e:
        err = str(e)
        permanent = is_permanent_failure(err)
        log.error(">> Failed processing %s: %s%s", video_id, "PERMANENT " if permanent else "", err)
        db.mark_failed(video_id, err, permanent=permanent)
        return None


def audit_dead_audio_tracks(db: Database, audiocom: AudioComClient, limit: int = 50) -> int:
    """Checks existing AudioTrack rows against Audio.com and re-queues 404/410 tracks.

    Only deletes when Audio.com explicitly responds 404 or 410 so transient
    network errors or 5xx responses never drop valid tracks.
    """
    rows = db.fetch_audio_tracks_for_audit(limit=limit)
    requeued = 0
    for series_id, video_id, audio_url in rows:
        status = audiocom.check_audio_status(audio_url)
        if status in (404, 410):
            log.warning(
                "  [audit] Dead Audio.com track %s (%s -> HTTP %d); removing & re-queuing.",
                video_id, audio_url, status,
            )
            if db.requeue_dead_audio_track(series_id, video_id, status):
                requeued += 1
    if requeued:
        log.info("  [audit] Re-queued %d dead Audio.com track(s) for re-upload.", requeued)
    return requeued


def resolve_missing_stream_urls(
    local_database_url: str,
    neon_database_url: str,
    audiocom: AudioComClient,
    cfg: Config,
    limit: int = 50,
    retry_after_seconds: int = 900,
) -> dict[str, int]:
    """Resolve one Audio.com stream per eligible row without delaying uploads.

    Candidates are desktop-completed videos with a saved Audio.com URL and no
    stream URL. Each item gets one request per batch. Results are staged in the
    local database; Neon is flushed only when the dirty-video count reaches the
    configured batch size. A confirmed 404/410 returns the video to the local
    upload queue and records a tombstone for that later Neon flush.
    """
    local_db = None
    try:
        local_db = Database(local_database_url, single_database=getattr(cfg, "single_database", False))
        local_db.defer_cache_invalidation = True
        rows = local_db.fetch_missing_stream_url_tracks(limit, retry_after_seconds)
        if not rows:
            return {"checked": 0, "resolved": 0, "unresolved": 0, "requeued": 0, "pushed": 0}

        def resolve_one(row: tuple[str, str, str, str]) -> tuple[str, str, str, str | None, int | None]:
            track_id, series_id, video_id, audio_url = row
            parsed = urllib.parse.urlsplit((audio_url or "").strip())
            if parsed.hostname not in {"audio.com", "www.audio.com"}:
                return track_id, series_id, video_id, None, None
            audio_id = parsed.path.strip("/")
            if not audio_id.isdigit():
                return track_id, series_id, video_id, None, None
            try:
                stream_url, status = audiocom._fetch_stream_url_once(audio_id)
            except Exception as exc:
                log.warning("  [stream-url] lookup failed (%s)", type(exc).__name__)
                return track_id, series_id, video_id, None, None
            if not stream_url:
                return track_id, series_id, video_id, None, status
            stream = urllib.parse.urlsplit(stream_url.strip())
            if stream.scheme not in {"http", "https"} or not stream.netloc:
                log.warning("  [stream-url] Audio.com returned an invalid stream URL")
                return track_id, series_id, video_id, None, status
            return track_id, series_id, video_id, stream_url.strip(), status

        with concurrent.futures.ThreadPoolExecutor(max_workers=min(4, len(rows))) as pool:
            results = list(pool.map(resolve_one, rows))

        resolved = 0
        unresolved = 0
        requeued = 0
        pushed = 0
        with NEON_SYNC_LOCK:
            attempts = []
            for track_id, series_id, video_id, stream_url, status in results:
                if status in (404, 410):
                    if local_db.requeue_dead_audio_track(series_id, video_id, status):
                        requeued += 1
                    continue
                attempts.append((track_id, video_id, stream_url))
                if not stream_url:
                    unresolved += 1
            updated_ids = local_db.record_stream_url_attempts(attempts)
            resolved = sum(1 for track_id, _, url in attempts if url and track_id in updated_ids)
            if getattr(cfg, "single_database", False) and (resolved or requeued):
                invalidate_upstash_cache("videos", "audio")
            dirty_ids = local_db.get_dirty_video_ids()
            if len(dirty_ids) >= max(1, cfg.neon_push_batch_size):
                sync_result = sync_with_neon(
                    local_db,
                    neon_database_url,
                    cfg,
                    rescue_video_ids=dirty_ids,
                )
                pushed = sync_result.get("pushed", 0)
        return {
            "checked": len(rows),
            "resolved": resolved,
            "unresolved": unresolved,
            "requeued": requeued,
            "pushed": pushed,
        }
    finally:
        if local_db is not None:
            local_db.close()


def stream_url_resolution_loop(
    local_database_url: str,
    neon_database_url: str,
    audiocom: AudioComClient,
    stop_event: threading.Event,
    batch_size: int,
    interval_seconds: int,
    retry_after_seconds: int,
    cfg: Config,
) -> None:
    """Runs stream lookups independently of the video upload loop."""
    while not stop_event.is_set():
        try:
            stats = resolve_missing_stream_urls(
                local_database_url,
                neon_database_url,
                audiocom,
                cfg,
                limit=batch_size,
                retry_after_seconds=retry_after_seconds,
            )
            if stats["checked"]:
                log.info(
                    "[stream-url] checked %d track(s), resolved %d, pending %d, requeued dead %d, pushed %d",
                    stats["checked"], stats["resolved"], stats["unresolved"], stats["requeued"], stats["pushed"],
                )
        except Exception as exc:
            log.error("[stream-url] batch failed (%s); will retry next interval", type(exc).__name__)
        if stop_event.wait(interval_seconds):
            break


# --------------------------------------------------------------------------- #
# Main Entry Point
# --------------------------------------------------------------------------- #
_running = True


def handle_signal(sig, frame):
    global _running
    log.info("Received signal %s, stopping gracefully...", sig)
    _running = False


def _upstash_command(cmd: list[Any], timeout: int = 3) -> Any:
    """Executes a single Redis command via Upstash REST if configured."""
    rest_url = os.environ.get("UPSTASH_REDIS_REST_URL", "").strip().rstrip("/")
    rest_token = os.environ.get("UPSTASH_REDIS_REST_TOKEN", "").strip()
    if not rest_url or not rest_token:
        return None
    import urllib.request

    req = urllib.request.Request(
        rest_url,
        data=json.dumps(cmd).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {rest_token}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = json.loads(resp.read().decode("utf-8"))
            return body.get("result")
    except Exception as e:  # noqa: BLE001
        log.warning("Upstash command %s failed: %s", cmd[0] if cmd else "?", e)
        return None


def _redis_prefix() -> str:
    configured = os.environ.get("CACHE_PREFIX", "").strip()
    if configured:
        return configured
    instance_id = os.environ.get("INSTANCE_ID", "christian_tube").strip() or "christian_tube"
    return f"ct:{instance_id}"


def get_audiocom_token_from_redis() -> str | None:
    """Reads the latest rotated Audio.com access token from Upstash Redis."""
    raw = _upstash_command(["GET", f"{_redis_prefix()}:audio_proc:audiocom_tokens"])
    if not raw or not isinstance(raw, str):
        return None
    try:
        parsed = json.loads(raw)
        tok = (parsed.get("accessToken") or "").strip()
        return tok or None
    except Exception:
        return None


def report_audiocom_auth_error(message: str) -> None:
    """Records an Audio.com 401 auth error in Upstash Redis for the Report Page."""
    payload = json.dumps({
        "error": message[:300],
        "source": "desktop",
        "at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    })
    _upstash_command(["SET", f"{_redis_prefix()}:audio_proc:auth_error", payload, "EX", "86400"])


def write_desktop_sync_telemetry(pushed_count: int, pulled_count: int) -> None:
    """Writes desktop sync metadata to Upstash Redis for the Mobile Report Page."""
    payload = json.dumps({
        "lastDesktopSyncAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "pushedCount": pushed_count,
        "pulledCount": pulled_count,
    })
    _upstash_command(["SET", f"{_redis_prefix()}:audio_proc:desktop_sync", payload])


def invalidate_upstash_cache(*namespaces: str) -> bool:
    """Bumps Upstash Redis namespace version counters after Neon DB updates."""
    if not namespaces:
        return True
    prefix = _redis_prefix()
    return all(_upstash_command(["INCR", f"{prefix}:ver:{ns}"]) is not None
               for ns in dict.fromkeys(namespaces))


def _interruptible_sleep(seconds: int) -> None:
    for _ in range(max(0, int(seconds))):
        if not _running:
            break
        time.sleep(1)


# --------------------------------------------------------------------------- #
# Two-Way Neon Sync (Local Postgres <-> Neon Postgres)
# --------------------------------------------------------------------------- #
def _serialized_neon_sync(function):
    def wrapped(*args, **kwargs):
        with NEON_SYNC_LOCK:
            return function(*args, **kwargs)
    return wrapped


@_serialized_neon_sync
def sync_with_neon(
    local_db: Database,
    neon_url: str,
    cfg: Config,
    rescue_video_ids: list[str] | None = None,
) -> dict[str, int]:
    """Synchronizes Local Postgres with Neon Postgres.

    - When ``rescue_video_ids`` is provided: pushes ONLY those recently rescued
      (<=7d) videos to Neon immediately, without running a full daily pull.
    - When ``rescue_video_ids`` is None: runs a full 2-way daily sync (Push all
      dirty local rows -> Neon, then Pull new Channels/Videos/externally
      completed tracks Neon -> Local).
    """
    from psycopg2.extras import execute_values

    if getattr(cfg, "single_database", False):
        return {"pushed": 0, "pulled": 0}
    is_rescue_only = rescue_video_ids is not None
    dirty_ids = list(rescue_video_ids) if is_rescue_only else local_db.get_dirty_video_ids()
    staged_dirty_ids: list[str] = []
    push_threshold = max(1, int(cfg.neon_push_batch_size))
    if dirty_ids and len(dirty_ids) < push_threshold:
        log.info(
            "Holding Neon push at %d/%d dirty videos; waiting for the batch threshold",
            len(dirty_ids), push_threshold,
        )
        if is_rescue_only:
            return {"pushed": 0, "pulled": 0}
        staged_dirty_ids = dirty_ids
        dirty_ids = []
    staged_dirty_set = set(staged_dirty_ids)
    pushed_count = 0
    catalog_changed = False
    pulled_count = 0

    log.info(
        "=== Starting Neon sync (%s, %d dirty video(s)) ===",
        "rescue-flush" if is_rescue_only else "daily-2way",
        len(dirty_ids),
    )

    neon_db = Database(neon_url)
    try:
        # 1. PUSH (Local -> Neon)
        if dirty_ids:
            local_db.cur.execute(
                '''SELECT "video_id", "series_id" FROM "local_deleted_audio_tracks"
                   WHERE "video_id" = ANY(%s::text[])''',
                (dirty_ids,),
            )
            deleted_track_rows = local_db.cur.fetchall()
            deleted_video_ids = [row[0] for row in deleted_track_rows]

            # 1a. Push Video.audioUrl & Video.type='SHORT'
            local_db.cur.execute(
                """SELECT "id", "type", "audioUrl" FROM "Video" WHERE "id" = ANY(%s::text[])""",
                (dirty_ids,),
            )
            vid_rows = local_db.cur.fetchall()
            for vid, vtype, audio_url in vid_rows:
                if audio_url:
                    neon_db.cur.execute(
                        """UPDATE "Video" SET "audioUrl" = COALESCE("audioUrl", %s), "updatedAt" = NOW() WHERE "id" = %s""",
                        (audio_url, vid),
                    )
                if vtype == "SHORT":
                    neon_db.cur.execute(
                        """UPDATE "Video" SET "type" = 'SHORT', "updatedAt" = NOW() WHERE "id" = %s AND "audioUrl" IS NULL AND COALESCE("mediaKind"::text, 'VIDEO') = 'VIDEO' AND "curatedAt" IS NULL""",
                        (vid,),
                    )
            if deleted_video_ids:
                neon_db.cur.execute(
                    'UPDATE "Video" SET "audioUrl" = NULL, "updatedAt" = NOW() WHERE "id" = ANY(%s::text[])',
                    (deleted_video_ids,),
                )

            # 1b. Push touched AudioSeries (never overwriting trackCount/latestPublishedAt)
            local_db.cur.execute(
                """SELECT DISTINCT s."id", s."title", s."description", s."speaker", s."category",
                                   s."language", s."coverUrl", s."channelId", s."groupId", s."latestPublishedAt"
                   FROM "AudioSeries" s
                   JOIN "AudioTrack" t ON t."seriesId" = s."id"
                   WHERE t."youtubeVideoId" = ANY(%s::text[])""",
                (dirty_ids,),
            )
            series_rows = local_db.cur.fetchall()
            touched_series_ids = [r[0] for r in series_rows]
            if series_rows:
                execute_values(
                    neon_db.cur,
                    """INSERT INTO "AudioSeries"
                         ("id","title","description","speaker","category","language",
                          "coverUrl","channelId","groupId","trackCount","latestPublishedAt","updatedAt","createdAt")
                       VALUES %s
                       ON CONFLICT ("id") DO UPDATE SET
                         "title"=EXCLUDED."title",
                         "description"=EXCLUDED."description",
                         "speaker"=COALESCE("AudioSeries"."speaker", EXCLUDED."speaker"),
                         "category"=EXCLUDED."category",
                         "language"=EXCLUDED."language",
                         "coverUrl"=COALESCE("AudioSeries"."coverUrl", EXCLUDED."coverUrl"),
                         "channelId"=EXCLUDED."channelId",
                         "groupId"=COALESCE(EXCLUDED."groupId", "AudioSeries"."groupId"),
                         "updatedAt"=NOW()""",
                    series_rows,
                    template="(%s,%s,%s,%s,%s,%s,%s,%s,%s,0,%s,NOW(),NOW())",
                )

            # 1c. Push AudioTrack rows (preserve any moved seriesId, title, speaker)
            local_db.cur.execute(
                """SELECT "id","seriesId","title","speaker","durationSeconds",
                          "audioUrl","streamUrl","thumbnailUrl","youtubeVideoId","publishedAt"
                   FROM "AudioTrack"
                   WHERE "youtubeVideoId" = ANY(%s::text[])""",
                (dirty_ids,),
            )
            track_rows = local_db.cur.fetchall()
            catalog_changed = bool(series_rows or track_rows or deleted_track_rows)
            if track_rows:
                execute_values(
                    neon_db.cur,
                    """INSERT INTO "AudioTrack"
                         ("id","seriesId","title","speaker","durationSeconds",
                          "audioUrl","streamUrl","thumbnailUrl","youtubeVideoId",
                          "publishedAt","updatedAt","createdAt")
                       VALUES %s
                       ON CONFLICT ("id") DO UPDATE SET
                         "seriesId"=EXCLUDED."seriesId",
                         "title"=EXCLUDED."title",
                         "speaker"=EXCLUDED."speaker",
                         "audioUrl"=EXCLUDED."audioUrl",
                         "streamUrl"=COALESCE(EXCLUDED."streamUrl", "AudioTrack"."streamUrl"),
                         "updatedAt"=NOW()""",
                    track_rows,
                    template="(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,NOW(),NOW())",
                )
                neon_db.cur.execute(
                    '''UPDATE "Video" v SET "audioUrl" = t."audioUrl", "updatedAt" = NOW()
                       FROM "AudioTrack" t
                       WHERE t."youtubeVideoId" = v.id
                         AND v.id = ANY(%s::text[])''',
                    (dirty_ids,),
                )

            # 1c. Apply local deletion tombstones only after the batch threshold.
            if deleted_track_rows:
                series_ids = sorted({row[1] for row in deleted_track_rows})
                neon_db.cur.execute(
                    'DELETE FROM "AudioTrack" WHERE "youtubeVideoId" = ANY(%s::text[])',
                    (deleted_video_ids,),
                )
                for sid in series_ids:
                    neon_db.cur.execute(
                        '''UPDATE "AudioSeries" SET
                             "trackCount"=(SELECT COUNT(*) FROM "AudioTrack" WHERE "seriesId"=%s),
                             "latestPublishedAt"=(SELECT MAX("publishedAt") FROM "AudioTrack" WHERE "seriesId"=%s),
                             "updatedAt"=NOW()
                           WHERE "id"=%s''',
                        (sid, sid, sid),
                    )

            # 1d. Recompute AudioSeries counts ON NEON (never overwrite with local counts)
            for sid in touched_series_ids:
                neon_db.cur.execute(
                    """UPDATE "AudioSeries" SET
                         "trackCount"=(SELECT COUNT(*) FROM "AudioTrack" WHERE "seriesId"=%s),
                         "latestPublishedAt"=(SELECT MAX("publishedAt") FROM "AudioTrack" WHERE "seriesId"=%s),
                         "updatedAt"=NOW()
                       WHERE "id"=%s""",
                    (sid, sid, sid),
                )

            # 1e. Push locally transcribed text with the same 100-video dirty batch.
            # Chunk rows and vectors remain local-ledger + Upstash data; only the
            # canonical transcript is mirrored to Neon for the mobile/API clients.
            local_db.cur.execute(
                '''SELECT "videoId", "content", "source", "contentVersion", "wordCount",
                          "segmentCount", "maxSec", "createdAt", "updatedAt"
                   FROM "Transcription" WHERE "videoId" = ANY(%s::text[])''',
                (dirty_ids,),
            )
            transcription_rows = local_db.cur.fetchall()
            if transcription_rows:
                execute_values(
                    neon_db.cur,
                    '''INSERT INTO "Transcription"
                         ("videoId","content","source","contentVersion","wordCount","segmentCount","maxSec","createdAt","updatedAt")
                       SELECT data.video_id, data.content, data.source, data.content_version,
                              data.word_count, data.segment_count, data.max_sec, data.created_at, data.updated_at
                       FROM (VALUES %s) AS data(video_id, content, source, content_version, word_count, segment_count, max_sec, created_at, updated_at)
                       WHERE EXISTS (SELECT 1 FROM "Video" v WHERE v."id" = data.video_id)
                       ON CONFLICT ("videoId") DO UPDATE SET
                         "content"=EXCLUDED."content", "source"=EXCLUDED."source",
                         "contentVersion"=EXCLUDED."contentVersion", "wordCount"=EXCLUDED."wordCount",
                         "segmentCount"=EXCLUDED."segmentCount", "maxSec"=EXCLUDED."maxSec",
                         "updatedAt"=EXCLUDED."updatedAt"''',
                    transcription_rows,
                )

            # 1f. Push VideoPipelineStatus with FK guard (deleted private videos) & conflict guard
            local_db.cur.execute(
                """SELECT "videoId", COALESCE("ingest", '{}'::jsonb)::text,
                          COALESCE("transcription", '{}'::jsonb)::text
                   FROM "VideoPipelineStatus"
                   WHERE "videoId" = ANY(%s::text[])""",
                (dirty_ids,),
            )
            status_rows = local_db.cur.fetchall()
            if status_rows:
                execute_values(
                    neon_db.cur,
                    """INSERT INTO "VideoPipelineStatus" ("videoId", "ingest", "transcription", "updatedAt")
                       SELECT data.video_id, COALESCE(data.ingest::jsonb, '{}'::jsonb),
                              COALESCE(data.transcription::jsonb, '{}'::jsonb), CURRENT_TIMESTAMP
                       FROM (VALUES %s) AS data(video_id, ingest, transcription)
                       WHERE EXISTS (SELECT 1 FROM "Video" v WHERE v."id" = data.video_id)
                       ON CONFLICT ("videoId") DO UPDATE SET
                         "ingest" = CASE
                           WHEN COALESCE("VideoPipelineStatus"."ingest"->>'status', '') IN ('completed', 'ignored')
                             THEN "VideoPipelineStatus"."ingest"
                           ELSE COALESCE("VideoPipelineStatus"."ingest", '{}'::jsonb) || EXCLUDED."ingest"
                         END,
                         "transcription" = COALESCE("VideoPipelineStatus"."transcription", '{}'::jsonb) || EXCLUDED."transcription",
                         "updatedAt" = CURRENT_TIMESTAMP""",
                    status_rows,
                )
            if deleted_video_ids:
                neon_db.cur.execute(
                    '''UPDATE "VideoPipelineStatus"
                       SET "ingest" = COALESCE("ingest", '{}'::jsonb)
                                        || '{"status":"pending","lastError":"Audio.com item unavailable; queued for re-upload"}'::jsonb,
                           "updatedAt" = CURRENT_TIMESTAMP
                       WHERE "videoId" = ANY(%s::text[])''',
                    (deleted_video_ids,),
                )
                local_db.cur.execute(
                    'DELETE FROM "local_deleted_audio_tracks" WHERE "video_id" = ANY(%s::text[])',
                    (deleted_video_ids,),
                )

            local_db.clear_dirty_video_ids(dirty_ids)
            pushed_count = len(dirty_ids)
            log.info("  pushed %d dirty video(s) to Neon (%d series recomputed)", pushed_count, len(touched_series_ids))

        # 2. PULL (Neon -> Local) on daily sync / cold-start seed
        if not is_rescue_only:
            sync_state = local_db.get_sync_state()
            last_pull_at = sync_state["last_pull_at"]
            neon_db.cur.execute("SELECT NOW()")
            neon_now = neon_db.cur.fetchone()[0]

            # 2a. Pull ALL Channels (small table; catches isActive toggles immediately)
            neon_db.cur.execute(
                """SELECT "id", "name", "language", "isActive", "updatedAt", "createdAt" FROM "Channel" """
            )
            ch_rows = neon_db.cur.fetchall()
            if ch_rows:
                execute_values(
                    local_db.cur,
                    """INSERT INTO "Channel" ("id","name","language","isActive","updatedAt","createdAt")
                       VALUES %s
                       ON CONFLICT ("id") DO UPDATE SET
                         "name"=EXCLUDED."name",
                         "language"=EXCLUDED."language",
                         "isActive"=EXCLUDED."isActive",
                         "updatedAt"=EXCLUDED."updatedAt" """,
                    ch_rows,
                )

            # 2a-groups. Pull VideoGroup rows BEFORE Video rows (FK order)
            neon_db.cur.execute(
                """SELECT "id", "name", "slug", "description", "coverUrl", "iconName", "iconColor", "isActive", "updatedAt", "createdAt" FROM "VideoGroup" """
            )
            vg_rows = neon_db.cur.fetchall()
            if vg_rows:
                execute_values(
                    local_db.cur,
                    """INSERT INTO "VideoGroup" ("id","name","slug","description","coverUrl","iconName","iconColor","isActive","updatedAt","createdAt")
                       VALUES %s
                       ON CONFLICT ("id") DO UPDATE SET
                         "name"=EXCLUDED."name",
                         "slug"=EXCLUDED."slug",
                         "description"=EXCLUDED."description",
                         "coverUrl"=EXCLUDED."coverUrl",
                         "iconName"=EXCLUDED."iconName",
                         "iconColor"=EXCLUDED."iconColor",
                         "isActive"=EXCLUDED."isActive",
                         "updatedAt"=EXCLUDED."updatedAt" """,
                    vg_rows,
                )

            # 2b. Pull Videos (full seed if cold-start, else updatedAt >= last_pull_at - 5m)
            if last_pull_at is None:
                log.info("  cold-start seed: pulling all Videos from Neon...")
                neon_db.cur.execute(
                    """SELECT "id","type"::text,COALESCE("mediaKind"::text,'VIDEO'),"title","description","thumbnail","channelId","groupId",
                              "channelName","publishedAt","curatedAt","duration","audioUrl","updatedAt","createdAt"
                       FROM "Video" """
                )
            else:
                neon_db.cur.execute(
                    """SELECT "id","type"::text,COALESCE("mediaKind"::text,'VIDEO'),"title","description","thumbnail","channelId","groupId",
                              "channelName","publishedAt","curatedAt","duration","audioUrl","updatedAt","createdAt"
                       FROM "Video"
                       WHERE "updatedAt" >= %s - INTERVAL '5 minutes'""",
                    (last_pull_at,),
                )
            video_rows = neon_db.cur.fetchall()
            if staged_dirty_set:
                video_rows = [row for row in video_rows if row[0] not in staged_dirty_set]
            for i in range(0, len(video_rows), 500):
                chunk = video_rows[i : i + 500]
                execute_values(
                    local_db.cur,
                    """INSERT INTO "Video"
                         ("id","type","mediaKind","title","description","thumbnail","channelId","groupId",
                          "channelName","publishedAt","curatedAt","duration","audioUrl","updatedAt","createdAt")
                       VALUES %s
                       ON CONFLICT ("id") DO UPDATE SET
                         "type"=EXCLUDED."type",
                         "mediaKind"=EXCLUDED."mediaKind",
                         "title"=EXCLUDED."title",
                         "description"=EXCLUDED."description",
                         "thumbnail"=EXCLUDED."thumbnail",
                         "channelId"=EXCLUDED."channelId",
                         "groupId"=EXCLUDED."groupId",
                         "channelName"=EXCLUDED."channelName",
                         "publishedAt"=EXCLUDED."publishedAt",
                         "curatedAt"=EXCLUDED."curatedAt",
                         "duration"=EXCLUDED."duration",
                         "audioUrl"=COALESCE(EXCLUDED."audioUrl", "Video"."audioUrl"),
                         "updatedAt"=EXCLUDED."updatedAt" """,
                    chunk,
                )
            pulled_count = len(video_rows)

            # 2c. Pull AudioSeries & AudioTrack (captures mobile-processed tracks)
            if last_pull_at is None:
                neon_db.cur.execute(
                    """SELECT "id","title","description","speaker","category","language",
                              "coverUrl","channelId","groupId","trackCount","latestPublishedAt","updatedAt","createdAt"
                       FROM "AudioSeries" """
                )
            else:
                neon_db.cur.execute(
                    """SELECT "id","title","description","speaker","category","language",
                              "coverUrl","channelId","groupId","trackCount","latestPublishedAt","updatedAt","createdAt"
                       FROM "AudioSeries"
                       WHERE "updatedAt" >= %s - INTERVAL '5 minutes'""",
                    (last_pull_at,),
                )
            s_rows = neon_db.cur.fetchall()
            if s_rows:
                execute_values(
                    local_db.cur,
                    """INSERT INTO "AudioSeries"
                         ("id","title","description","speaker","category","language",
                          "coverUrl","channelId","groupId","trackCount","latestPublishedAt","updatedAt","createdAt")
                       VALUES %s
                       ON CONFLICT ("id") DO UPDATE SET
                         "title"=EXCLUDED."title",
                         "description"=EXCLUDED."description",
                         "speaker"=EXCLUDED."speaker",
                         "category"=EXCLUDED."category",
                         "language"=EXCLUDED."language",
                         "coverUrl"=EXCLUDED."coverUrl",
                         "channelId"=EXCLUDED."channelId",
                         "groupId"=EXCLUDED."groupId",
                         "trackCount"=EXCLUDED."trackCount",
                         "latestPublishedAt"=EXCLUDED."latestPublishedAt",
                         "updatedAt"=EXCLUDED."updatedAt" """,
                    s_rows,
                )

            if last_pull_at is None:
                neon_db.cur.execute(
                    """SELECT "id","seriesId","title","speaker","durationSeconds",
                              "audioUrl","streamUrl","thumbnailUrl","youtubeVideoId","publishedAt","updatedAt","createdAt"
                       FROM "AudioTrack" """
                )
            else:
                neon_db.cur.execute(
                    """SELECT "id","seriesId","title","speaker","durationSeconds",
                              "audioUrl","streamUrl","thumbnailUrl","youtubeVideoId","publishedAt","updatedAt","createdAt"
                       FROM "AudioTrack"
                       WHERE "updatedAt" >= %s - INTERVAL '5 minutes'""",
                    (last_pull_at,),
                )
            t_rows = neon_db.cur.fetchall()
            if staged_dirty_set:
                t_rows = [row for row in t_rows if row[8] not in staged_dirty_set]
            for i in range(0, len(t_rows), 500):
                chunk = t_rows[i : i + 500]
                execute_values(
                    local_db.cur,
                    """INSERT INTO "AudioTrack"
                         ("id","seriesId","title","speaker","durationSeconds",
                          "audioUrl","streamUrl","thumbnailUrl","youtubeVideoId","publishedAt","updatedAt","createdAt")
                       VALUES %s
                       ON CONFLICT ("id") DO UPDATE SET
                         "seriesId"=EXCLUDED."seriesId",
                         "title"=EXCLUDED."title",
                         "speaker"=EXCLUDED."speaker",
                         "durationSeconds"=EXCLUDED."durationSeconds",
                         "audioUrl"=EXCLUDED."audioUrl",
                         "streamUrl"=EXCLUDED."streamUrl",
                         "thumbnailUrl"=EXCLUDED."thumbnailUrl",
                         "youtubeVideoId"=EXCLUDED."youtubeVideoId",
                         "publishedAt"=EXCLUDED."publishedAt",
                         "updatedAt"=EXCLUDED."updatedAt" """,
                    chunk,
                )

            # 2d. Pull VideoPipelineStatus (so mobile-completed/ignored videos are skipped locally)
            if last_pull_at is None:
                neon_db.cur.execute(
                    """SELECT "videoId", COALESCE("ingest", '{}'::jsonb)::text FROM "VideoPipelineStatus" """
                )
            else:
                neon_db.cur.execute(
                    """SELECT "videoId", COALESCE("ingest", '{}'::jsonb)::text FROM "VideoPipelineStatus"
                       WHERE "updatedAt" >= %s - INTERVAL '5 minutes'""",
                    (last_pull_at,),
                )
            ps_rows = neon_db.cur.fetchall()
            if staged_dirty_set:
                ps_rows = [row for row in ps_rows if row[0] not in staged_dirty_set]
            externally_done_ids: list[str] = []
            for i in range(0, len(ps_rows), 500):
                chunk = ps_rows[i : i + 500]
                execute_values(
                    local_db.cur,
                    """INSERT INTO "VideoPipelineStatus" ("videoId", "ingest", "updatedAt")
                       SELECT data.video_id, COALESCE(data.ingest::jsonb, '{}'::jsonb), CURRENT_TIMESTAMP
                       FROM (VALUES %s) AS data(video_id, ingest)
                       WHERE EXISTS (SELECT 1 FROM "Video" v WHERE v."id" = data.video_id)
                       ON CONFLICT ("videoId") DO UPDATE SET
                         "ingest" = COALESCE("VideoPipelineStatus"."ingest", '{}'::jsonb) || EXCLUDED."ingest",
                         "updatedAt" = CURRENT_TIMESTAMP""",
                    chunk,
                )
                for vid, ing_str in chunk:
                    try:
                        st = json.loads(ing_str or "{}").get("status")
                        if st in ("completed", "ignored"):
                            externally_done_ids.append(vid)
                    except Exception:
                        pass
            if externally_done_ids:
                local_db.clear_dirty_video_ids(externally_done_ids)

            now_utc = datetime.datetime.now(datetime.timezone.utc)
            local_db.update_sync_state(
                last_pull_at=neon_now,
                last_push_at=now_utc if pushed_count else None,
                last_sync_at=now_utc,
            )
            log.info("  pulled %d channel(s), %d video(s), %d track(s) from Neon", len(ch_rows), pulled_count, len(t_rows))

        if pushed_count > 0:
            namespaces = ["videos", "channels", "audio"]
            if catalog_changed:
                namespaces.append("audio-catalog")
            invalidate_upstash_cache(*namespaces)
        if not is_rescue_only:
            write_desktop_sync_telemetry(pushed_count, pulled_count)

        log.info("=== Neon sync complete (pushed=%d, pulled=%d) ===", pushed_count, pulled_count)
        return {"pushed": pushed_count, "pulled": pulled_count}
    finally:
        neon_db.close()


def main():
    parser = argparse.ArgumentParser(description="YouTube Video Processor for ChristianApp")
    parser.add_argument("--video-id", help="Process a single YouTube video ID")
    parser.add_argument("--once", action="store_true", help="Process one batch and exit")
    parser.add_argument("--redo", action="store_true", help="Re-process completed videos")
    parser.add_argument("--retry-failed", action="store_true", help="(Deprecated: failed videos are always retried daily)")
    parser.add_argument("--limit", type=int, help="Override batch limit")
    parser.add_argument("--channels", type=str, help="Comma-separated channel name filter (ILIKE match, e.g. 'CFC,NCCF')")
    parser.add_argument("--purge-audiocom", action="store_true", help="Delete ALL existing Audio.com uploads before processing")
    parser.add_argument("--sync-now", action="store_true", help="Run a 2-way Local <-> Neon sync immediately and exit")
    parser.add_argument("--audit-audio", action="store_true", help="Audit AudioTrack rows for 404 Audio.com links and re-queue them")
    parser.add_argument("--resolve-stream-urls", action="store_true", help="Run one bounded stream URL resolution batch and exit")
    args = parser.parse_args()

    signal.signal(signal.SIGINT, handle_signal)
    signal.signal(signal.SIGTERM, handle_signal)

    cfg = load_config(args)

    sweep_stale_work_dirs(cfg.work_dir)
    maybe_auto_update_ytdlp(cfg.auto_update_ytdlp)

    if cfg.channel_filters:
        log.info("Starting YouTube Video Processor (channels: %s)...", cfg.channel_filters)
    else:
        log.info("Starting YouTube Video Processor service (mode: %s)...",
                 "production-v2" if cfg.single_database else "dual-db")

    audiocom = AudioComClient(cfg.audio_com_token)

    if args.resolve_stream_urls:
        stats = resolve_missing_stream_urls(
            cfg.database_url,
            cfg.neon_database_url,
            audiocom,
            cfg,
            limit=cfg.stream_url_batch_size,
            retry_after_seconds=cfg.stream_url_retry_after_seconds,
        )
        log.info(
            "[stream-url] one-shot batch checked %d track(s), resolved %d, pending %d, requeued dead %d, pushed %d",
            stats["checked"], stats["resolved"], stats["unresolved"], stats["requeued"], stats["pushed"],
        )
        return

    db = Database(cfg.database_url, single_database=cfg.single_database)
    if cfg.single_database:
        from production_batch import ProductionVideoBatch
        db.video_batch = ProductionVideoBatch(cfg.work_dir, invalidate_upstash_cache)
        db.video_batch.recover()
        db.video_batch.flush(db.conn, force=True)

    # Manual --audit-audio mode
    if getattr(args, "audit_audio", False):
        try:
            requeued = audit_dead_audio_tracks(db, audiocom, limit=cfg.batch_limit or 200)
            if requeued:
                dirty_ids = db.get_dirty_video_ids()
                if dirty_ids:
                    sync_with_neon(db, cfg.neon_database_url, cfg, rescue_video_ids=dirty_ids)
        finally:
            db.close()
        return

    # Manual --sync-now mode
    if cfg.sync_now:
        try:
            sync_with_neon(db, cfg.neon_database_url, cfg)
        finally:
            db.close()
        return

    # Purge all Audio.com uploads if requested
    if cfg.purge_audiocom:
        log.info("=== PURGING ALL AUDIO.COM UPLOADS ===")
        audiocom.purge_all()
        log.info("=== PURGE COMPLETE ===")

    db.release_stale_processing()

    # Single video mode
    if cfg.video_id:
        row = db.fetch_one(cfg.video_id)
        if not row:
            log.error("Video ID %s not found in database.", cfg.video_id)
            sys.exit(1)
        res = process_video(db, audiocom, cfg, row)
        if res:
            db.mark_completed(res[0], res[1])
            db.mark_dirty(res[0])
            sync_with_neon(db, cfg.neon_database_url, cfg, rescue_video_ids=[res[0]])
        if cfg.single_database:
            db.video_batch.flush(db.conn, force=True)
            db.video_batch.close()
        db.close()
        return

    # ----------------------------------------------------------------------- #
    # Dual-DB Always-On Mode (Local Postgres + Once-a-Day Neon Sync)
    # ----------------------------------------------------------------------- #
    stream_stop = threading.Event()
    stream_thread = None
    if not cfg.once:
        stream_thread = threading.Thread(
            target=stream_url_resolution_loop,
            name="audio-stream-url-resolver",
            daemon=True,
            args=(
                cfg.database_url,
                cfg.neon_database_url,
                audiocom,
                stream_stop,
                cfg.stream_url_batch_size,
                cfg.stream_url_interval_seconds,
                cfg.stream_url_retry_after_seconds,
                cfg,
            ),
        )
        stream_thread.start()
    try:
        while _running:
            # 1. Cold-start seed OR once-per-calendar-day Neon sync
            sync_state = db.get_sync_state() if not cfg.single_database else None
            if sync_state and (sync_state["last_pull_at"] is None or should_run_daily_sync(
                sync_state["last_sync_at"],
                cfg.daily_run_hour,
                cfg.daily_run_minute,
                cfg.timezone,
            )):
                try:
                    sync_with_neon(db, cfg.neon_database_url, cfg)
                    audit_dead_audio_tracks(db, audiocom, limit=50)
                except Exception as e:
                    log.error("Daily Neon sync failed (will retry on next tick): %s", e)

            # 3. Fetch next eligible video(s) from Local Postgres (7d rescue first, then oldest-first)
            orig_limit = cfg.batch_limit
            if not cfg.once:
                cfg.batch_limit = 1
            try:
                videos = db.fetch_eligible_videos(cfg)
            finally:
                cfg.batch_limit = orig_limit

            if not videos:
                if cfg.single_database:
                    db.video_batch.flush(db.conn, force=True)
                if cfg.once:
                    log.info("No eligible videos found in local DB, exiting (--once).")
                    break
                log.info("Local queue empty. Sleeping %ds...", cfg.local_idle_poll_seconds)
                _interruptible_sleep(cfg.local_idle_poll_seconds)
                continue

            for row in videos:
                if not _running:
                    break
                video_id = row[0]
                res = process_video(db, audiocom, cfg, row)
                if res:
                    db.mark_completed(res[0], res[1])
                    db.mark_dirty(res[0])
                else:
                    # Short or failed — still mark dirty so Neon learns about Shorts/dead videos
                    db.mark_dirty(video_id)

                if cfg.neon_push_batch_size > 0:
                    dirty_ids = db.get_dirty_video_ids()
                    if len(dirty_ids) >= cfg.neon_push_batch_size:
                        try:
                            sync_with_neon(db, cfg.neon_database_url, cfg, rescue_video_ids=dirty_ids)
                        except Exception as e:
                            log.error("Batch Neon push (%d videos) failed: %s", len(dirty_ids), e)

                if not cfg.once and _running and cfg.video_pace_seconds > 0:
                    _interruptible_sleep(cfg.video_pace_seconds)

            if cfg.once:
                break
    finally:
        stream_stop.set()
        if stream_thread is not None:
            stream_thread.join(timeout=5)
        if cfg.single_database:
            try:
                db.video_batch.flush(db.conn, force=True)
            except Exception:
                log.exception("Video batch remains in the local outbox for retry")
            finally:
                db.video_batch.close()
        db.close()
        log.info("YouTube Video Processor stopped.")


if __name__ == "__main__":
    main()
