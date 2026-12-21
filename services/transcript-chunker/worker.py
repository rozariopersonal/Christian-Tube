"""Index timestamped transcript chunks from local Postgres into Upstash Vector."""

from __future__ import annotations

import json
import logging
import math
import os
import signal
import time
import re
from datetime import date
from typing import Any
from urllib.parse import quote

import psycopg2
from psycopg2.extras import Json, execute_values
import requests

from chunker import build_chunks, chunk_id, parse_transcript

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s [%(levelname)s] %(message)s")
log = logging.getLogger("transcript-chunker")
STOP = False


def stop(_signum: int, _frame: Any) -> None:
    global STOP
    STOP = True


class Config:
    db_url = os.getenv("LOCAL_DATABASE_URL", "")
    # Keep transcript vectors on the video/RAG index, never on the Bible index.
    vector_url = (os.getenv("UPSTASH_RAG_VECTOR_REST_URL") or os.getenv("UPSTASH_VIDEO_VECTOR_REST_URL", "")).rstrip("/")
    vector_token = os.getenv("UPSTASH_RAG_VECTOR_REST_TOKEN") or os.getenv("UPSTASH_VIDEO_VECTOR_REST_TOKEN", "")
    namespace = os.getenv("UPSTASH_RAG_NAMESPACE", "video-chunks")
    daily_budget = max(1, int(os.getenv("UPSTASH_DAILY_VECTOR_BUDGET", "5000")))
    poll_seconds = max(1, int(os.getenv("CHUNKER_POLL_SECONDS", "20")))
    batch_size = min(100, max(1, int(os.getenv("CHUNKER_VIDEO_BATCH_SIZE", "10"))))
    schema_version = int(os.getenv("CHUNK_SCHEMA_VERSION", "1"))
    embedding_dimensions = max(1, int(os.getenv("CHUNKER_EMBEDDING_DIMENSIONS", "1024")))
    estimated_stored_bytes_per_chunk = max(0, int(os.getenv("CHUNKER_ESTIMATED_STORED_BYTES_PER_CHUNK", "10983")))


def size_estimates(transcript: str, chunks: list[dict[str, Any]]) -> dict[str, int]:
    """Return local input/request sizes and planning estimates, not provider billing bytes."""
    payload_json_bytes = len(json.dumps(chunks, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    return {
        "transcript_bytes": len(transcript.encode("utf-8")),
        "payload_json_bytes": payload_json_bytes,
        "vector_bytes_estimate": len(chunks) * Config.embedding_dimensions * 4,
        "stored_bytes_estimate": len(chunks) * Config.estimated_stored_bytes_per_chunk,
    }


def ensure_schema(conn) -> None:
    with conn.cursor() as cur:
        cur.execute(
            '''CREATE TABLE IF NOT EXISTS "TranscriptChunkerVideo" (
                 "videoId" TEXT PRIMARY KEY REFERENCES "Video"("id") ON DELETE CASCADE,
                 "transcriptHash" TEXT NOT NULL DEFAULT '', "status" TEXT NOT NULL DEFAULT 'pending',
                 "chunkCount" INTEGER NOT NULL DEFAULT 0, "error" TEXT,
                 "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
               );
               CREATE TABLE IF NOT EXISTS "TranscriptChunk" (
                 "chunkId" TEXT PRIMARY KEY, "videoId" TEXT NOT NULL REFERENCES "Video"("id") ON DELETE CASCADE,
                 "seq" INTEGER NOT NULL, "textHash" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'pending',
                 "metadata" JSONB NOT NULL DEFAULT '{}'::jsonb, "error" TEXT,
                 "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE ("videoId", "seq")
               );
               CREATE INDEX IF NOT EXISTS "TranscriptChunk_status_idx" ON "TranscriptChunk" ("status", "updatedAt");
               CREATE TABLE IF NOT EXISTS "TranscriptChunkerDailyUsage" (
                 "usageDate" DATE PRIMARY KEY, "operations" INTEGER NOT NULL DEFAULT 0,
                 "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
               );'''
        )
    conn.commit()


def current_usage(conn) -> int:
    with conn.cursor() as cur:
        cur.execute('SELECT "operations" FROM "TranscriptChunkerDailyUsage" WHERE "usageDate" = CURRENT_DATE')
        row = cur.fetchone()
    conn.commit()
    return int(row[0]) if row else 0


def record_usage(conn, operations: int) -> None:
    if operations <= 0:
        return
    with conn.cursor() as cur:
        cur.execute(
            '''INSERT INTO "TranscriptChunkerDailyUsage" ("usageDate", "operations")
               VALUES (CURRENT_DATE, %s)
               ON CONFLICT ("usageDate") DO UPDATE SET "operations" = "TranscriptChunkerDailyUsage"."operations" + EXCLUDED."operations",
                 "updatedAt" = NOW()''', (operations,)
        )
    conn.commit()


def fetch_batch(conn, limit: int) -> list[dict[str, Any]]:
    with conn.cursor() as cur:
        cur.execute(
            '''SELECT t."videoId", t."content", t."contentVersion", v."title", v."channelId",
                      COALESCE(at."speaker", c."name", v."channelName", '') AS speaker
               FROM "Transcription" t
               JOIN "Video" v ON v.id = t."videoId"
               LEFT JOIN "VideoPipelineStatus" ps ON ps."videoId" = t."videoId"
               LEFT JOIN "Channel" c ON c.id = v."channelId"
               LEFT JOIN LATERAL (
                 SELECT speaker FROM "AudioTrack" WHERE "youtubeVideoId" = v.id
                 ORDER BY "updatedAt" DESC LIMIT 1
               ) at ON TRUE
               LEFT JOIN "TranscriptChunkerVideo" cv ON cv."videoId" = t."videoId"
               WHERE COALESCE(cv."status", 'pending') IN ('pending', 'failed', 'processing', 'completed')
                 AND COALESCE(ps."transcription"->>'status', 'completed') = 'completed'
                 AND (cv."status" IS NULL OR cv."status" != 'completed'
                      OR cv."transcriptHash" != md5(t."content" || ':' || t."contentVersion"::text))
               ORDER BY t."updatedAt" ASC LIMIT %s''', (limit,)
        )
        rows = cur.fetchall()
    # Release read locks before processing external requests or sleeping. In
    # particular, the channel join must not block schema checks in other workers.
    conn.commit()
    return [dict(video_id=r[0], transcript=r[1], content_version=r[2], title=r[3] or '', channel_id=r[4] or '', speaker=r[5] or '') for r in rows]


def set_video_status(conn, video_id: str, transcript_hash: str, status: str, count: int = 0, error: str | None = None) -> None:
    with conn.cursor() as cur:
        cur.execute(
            '''INSERT INTO "TranscriptChunkerVideo" ("videoId", "transcriptHash", "status", "chunkCount", "error", "updatedAt")
               VALUES (%s,%s,%s,%s,%s,NOW()) ON CONFLICT ("videoId") DO UPDATE SET
               "transcriptHash"=EXCLUDED."transcriptHash", "status"=EXCLUDED."status", "chunkCount"=EXCLUDED."chunkCount",
               "error"=EXCLUDED."error", "updatedAt"=NOW()''', (video_id, transcript_hash, status, count, error)
        )
        cur.execute(
            '''INSERT INTO "VideoPipelineStatus" ("videoId", "chunk", "updatedAt")
               VALUES (%s, %s::jsonb, NOW()) ON CONFLICT ("videoId") DO UPDATE SET
               "chunk"=COALESCE("VideoPipelineStatus"."chunk", '{}'::jsonb) || EXCLUDED."chunk", "updatedAt"=NOW()''',
            (video_id, json.dumps({"status": status, "chunkCount": count, "schemaVersion": Config.schema_version, "updatedAt": date.today().isoformat(), **({"lastError": error} if error else {})}))
        )
    conn.commit()


def save_chunk_rows(conn, video_id: str, chunks, channel_id: str, title: str, speaker: str) -> None:
    values = []
    for chunk in chunks:
        metadata = {
            "videoId": video_id, "channelId": channel_id, "videoTitle": title, "speakerName": speaker,
            "startSeconds": math.floor(chunk.start), "endSeconds": math.ceil(chunk.end),
            "chunkSeq": chunk.seq, "wordCount": chunk.word_count,
            "scriptureRefs": list(chunk.scripture_refs), "schemaVersion": Config.schema_version,
        }
        values.append((chunk_id(video_id, chunk.seq), video_id, chunk.seq, chunk.text_hash, "pending", Json(metadata)))
    with conn.cursor() as cur:
        execute_values(cur,
            '''INSERT INTO "TranscriptChunk" ("chunkId","videoId","seq","textHash","status","metadata") VALUES %s
               ON CONFLICT ("chunkId") DO UPDATE SET "textHash"=EXCLUDED."textHash", "status"='pending',
                 "metadata"=EXCLUDED."metadata", "error"=NULL, "updatedAt"=NOW()
               WHERE "TranscriptChunk"."textHash" != EXCLUDED."textHash" OR "TranscriptChunk"."status" != 'completed' ''', values)
    conn.commit()


def pending_chunks(conn, video_id: str) -> list[dict[str, Any]]:
    with conn.cursor() as cur:
        cur.execute('''SELECT c."chunkId", c."textHash", c."metadata", t."content"
                       FROM "TranscriptChunk" c JOIN "Transcription" t ON t."videoId"=c."videoId"
                       WHERE c."videoId"=%s AND c."status" != 'completed' ORDER BY c."seq"''', (video_id,))
        rows = cur.fetchall()
    conn.commit()
    sentences = parse_transcript(rows[0][3]) if rows else []
    first_metadata = rows[0][2] if rows and isinstance(rows[0][2], dict) else (json.loads(rows[0][2]) if rows else {})
    chunks = build_chunks(
        sentences,
        first_metadata.get("videoTitle", ""),
        first_metadata.get("speakerName"),
    ) if rows else []
    by_id = {chunk_id(video_id, chunk.seq): chunk for chunk in chunks}
    output = []
    for row in rows:
        chunk = by_id.get(row[0])
        if chunk and chunk.text_hash == row[1]:
            meta = row[2] if isinstance(row[2], dict) else json.loads(row[2])
            output.append({"id": row[0], "data": chunk.embedding_text, "metadata": {**meta, "displayText": chunk.display_text}})
    return output


def mark_chunks_complete(conn, ids: list[str]) -> None:
    with conn.cursor() as cur:
        cur.execute('UPDATE "TranscriptChunk" SET "status"=\'completed\', "error"=NULL, "updatedAt"=NOW() WHERE "chunkId"=ANY(%s::text[])', (ids,))
    conn.commit()


def mark_chunk_error(conn, ids: list[str], error: str) -> None:
    with conn.cursor() as cur:
        cur.execute('UPDATE "TranscriptChunk" SET "status"=\'failed\', "error"=%s, "updatedAt"=NOW() WHERE "chunkId"=ANY(%s::text[])', (error[:1000], ids))
    conn.commit()


def upsert_chunks(conn, chunks: list[dict[str, Any]], session: requests.Session) -> bool:
    if not chunks:
        return True
    endpoint = f"{Config.vector_url}/upsert-data/{quote(Config.namespace, safe='')}"
    existing_ops = current_usage(conn)
    for offset in range(0, len(chunks), 100):
        batch = chunks[offset:offset + 100]
        if existing_ops + len(batch) > Config.daily_budget:
            log.warning("Daily Upstash worker budget reached (%d/%d vector updates); pausing", existing_ops, Config.daily_budget)
            return False
        try:
            response = session.post(endpoint, json=batch, timeout=60)
            if response.status_code == 429:
                log.warning("Upstash returned 429; pausing until the next poll/day")
                return False
            response.raise_for_status()
            record_usage(conn, len(batch))
            mark_chunks_complete(conn, [item["id"] for item in batch])
            existing_ops += len(batch)
        except requests.RequestException as exc:
            mark_chunk_error(conn, [item["id"] for item in batch], str(exc))
            log.exception("Upstash upsert failed")
            return False
    return True


def process_video(conn, video: dict[str, Any], session: requests.Session) -> None:
    transcript_hash = __import__("hashlib").md5((video["transcript"] + ":" + str(video["content_version"])).encode()).hexdigest()
    set_video_status(conn, video["video_id"], transcript_hash, "processing")
    sentences = parse_transcript(video["transcript"])
    chunks = build_chunks(sentences, video["title"], video["speaker"])
    if not chunks:
        set_video_status(conn, video["video_id"], transcript_hash, "failed", error="No timestamped sentences parsed from transcript")
        return
    save_chunk_rows(conn, video["video_id"], chunks, video["channel_id"], video["title"], video["speaker"])
    pending = pending_chunks(conn, video["video_id"])
    if not upsert_chunks(conn, pending, session):
        set_video_status(conn, video["video_id"], transcript_hash, "pending", len(chunks), "Upstash quota or request limit; will retry")
        return
    # Remove stale tail chunks only after the current complete set has landed.
    with conn.cursor() as cur:
        cur.execute('''SELECT "chunkId" FROM "TranscriptChunk" WHERE "videoId"=%s AND "seq">=%s''', (video["video_id"], len(chunks)))
        stale = [row[0] for row in cur.fetchall()]
    conn.commit()
    if stale:
        delete_url = f"{Config.vector_url}/delete/{quote(Config.namespace, safe='')}"
        if current_usage(conn) + len(stale) > Config.daily_budget:
            set_video_status(conn, video["video_id"], transcript_hash, "pending", len(chunks), "Waiting for Upstash delete budget")
            return
        response = session.delete(delete_url, json={"ids": stale}, timeout=60)
        if response.status_code == 429:
            set_video_status(conn, video["video_id"], transcript_hash, "pending", len(chunks), "Upstash delete quota reached")
            return
        response.raise_for_status()
        record_usage(conn, len(stale))
        with conn.cursor() as cur:
            cur.execute('DELETE FROM "TranscriptChunk" WHERE "chunkId"=ANY(%s::text[])', (stale,))
        conn.commit()
    set_video_status(conn, video["video_id"], transcript_hash, "completed", len(chunks))
    sizes = size_estimates(video["transcript"], pending)
    log.info(
        "Indexed transcript video title=%r id=%s chunks=%d transcript_bytes=%d "
        "request_payload_bytes=%d vector_bytes_estimate=%d stored_bytes_estimate=%d",
        video["title"], video["video_id"], len(chunks), sizes["transcript_bytes"],
        sizes["payload_json_bytes"], sizes["vector_bytes_estimate"], sizes["stored_bytes_estimate"],
    )


def main() -> None:
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    if not Config.db_url or not Config.vector_url or not Config.vector_token:
        raise SystemExit("LOCAL_DATABASE_URL and the RAG/video Upstash vector URL and token are required")
    if os.getenv("CHUNKER_DATABASE_MODE") == "production-v2":
        from urllib.parse import urlsplit
        host = urlsplit(Config.db_url).hostname or ""
        if not re.fullmatch(r"ep-misty-queen-boz3phuo(?:-pooler)?\..+", host) or Config.namespace != "christian_tube_prod_v2":
            raise SystemExit("Production V2 requires its approved database and Moment namespace")
    session = requests.Session()
    session.headers.update({"Authorization": f"Bearer {Config.vector_token}", "Content-Type": "application/json"})
    conn = psycopg2.connect(Config.db_url, connect_timeout=20)
    conn.autocommit = False
    ensure_schema(conn)
    log.info("Chunker ready: local Postgres -> Upstash namespace %s, vector write budget %d/day", Config.namespace, Config.daily_budget)
    while not STOP:
        try:
            batch = fetch_batch(conn, Config.batch_size)
            for video in batch:
                if STOP:
                    break
                try:
                    process_video(conn, video, session)
                except Exception as exc:
                    conn.rollback()
                    log.exception("Chunk indexing failed for %s", video["video_id"])
                    set_video_status(conn, video["video_id"], "", "failed", error=str(exc))
            if not batch:
                time.sleep(Config.poll_seconds)
        except Exception:
            conn.rollback()
            log.exception("Chunker polling error")
            time.sleep(Config.poll_seconds)
    conn.close()
    session.close()


if __name__ == "__main__":
    main()
