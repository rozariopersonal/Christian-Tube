"""Read transcripts from PostgreSQL and write only to Upstash Vector and Redis."""
from __future__ import annotations

import hashlib
import json
import logging
import math
import os
import signal
import time
import uuid
from datetime import datetime, timezone
from typing import Any
from urllib.parse import quote, unquote, urlsplit

import psycopg2
import requests

from chunker import build_chunks, chunk_id, parse_transcript
from upstash_state import BudgetExhausted, UpstashState

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s [%(levelname)s] %(message)s")
log = logging.getLogger("transcript-chunker")
STOP = False


class Config:
    db_url = os.getenv("LOCAL_DATABASE_URL", "")
    vector_url = (os.getenv("UPSTASH_RAG_VECTOR_REST_URL") or os.getenv("UPSTASH_VIDEO_VECTOR_REST_URL", "")).rstrip("/")
    vector_token = os.getenv("UPSTASH_RAG_VECTOR_REST_TOKEN") or os.getenv("UPSTASH_VIDEO_VECTOR_REST_TOKEN", "")
    redis_url = os.getenv("UPSTASH_REDIS_REST_URL", "")
    redis_token = os.getenv("UPSTASH_REDIS_REST_TOKEN", "")
    namespace = os.getenv("UPSTASH_RAG_NAMESPACE", "video-chunks")
    daily_budget = max(1, int(os.getenv("UPSTASH_DAILY_VECTOR_BUDGET", "5000")))
    poll_seconds = max(1, int(os.getenv("CHUNKER_POLL_SECONDS", "300")))
    batch_size = min(100, max(1, int(os.getenv("CHUNKER_VIDEO_BATCH_SIZE", "100"))))
    schema_version = int(os.getenv("CHUNK_SCHEMA_VERSION", "1"))
    full_scan_seconds = max(3600, int(os.getenv("CHUNKER_FULL_SCAN_SECONDS", "86400")))
    max_batch_wait_seconds = max(0, int(os.getenv("CHUNKER_MAX_BATCH_WAIT_SECONDS", "3600")))


def approved_v2_url(url):
    p = urlsplit(url)
    if p.scheme not in ("postgres", "postgresql"):
        return False
    if p.hostname in ("db.prisma.io", "pooled.db.prisma.io"):
        expected = os.getenv("PROD_V2_DATABASE_USER", "")
        return bool(expected and unquote(p.username or "") == expected and
                    p.path == "/postgres" and p.port in (None, 5432))
    import re
    return bool(re.fullmatch(r"ep-misty-queen-boz3phuo(?:-pooler)?\..+", p.hostname or ""))


def connect_read_only(url):
    conn = psycopg2.connect(url, connect_timeout=20)
    conn.set_session(readonly=True, autocommit=False)
    return conn


def stop(_signum, _frame):
    global STOP
    STOP = True


# Only metadata is read while scanning. The transcript is fetched once when needed.
CANDIDATES = """
    SELECT t."videoId", t."contentVersion", t."updatedAt", v.title, v."channelId",
           COALESCE(at.speaker, c.name, v."channelName", '')
    FROM "Transcription" t
    JOIN "Video" v ON v.id = t."videoId"
    LEFT JOIN "VideoPipelineStatus" ps ON ps."videoId" = t."videoId"
    LEFT JOIN "Channel" c ON c.id = v."channelId"
    LEFT JOIN LATERAL (
        SELECT speaker FROM "AudioTrack" WHERE "youtubeVideoId" = v.id
        ORDER BY "updatedAt" DESC LIMIT 1
    ) at ON TRUE
    WHERE COALESCE(ps."transcription"->>'status', 'completed') = 'completed'
"""


def candidates(conn, cursor=None, video_id=None):
    sql, args = CANDIDATES, []
    if video_id is not None:
        sql += ' AND t."videoId" = %s'
        args.append(video_id)
    elif cursor and "updated_at" in cursor:
        sql += ' AND (t."updatedAt", t."videoId") > (%s, %s)'
        args.extend((datetime.fromisoformat(cursor["updated_at"]), cursor["video_id"]))
    sql += ' ORDER BY t."updatedAt", t."videoId" LIMIT %s'
    args.append(1 if video_id is not None else Config.batch_size)
    with conn.cursor() as cur:
        cur.execute(sql, args)
        rows = cur.fetchall()
    conn.commit()
    return [{"video_id": r[0], "version": r[1], "updated_at": r[2].isoformat(),
             "title": r[3] or "", "channel_id": r[4] or "", "speaker": r[5] or ""} for r in rows]


def transcripts(conn, videos):
    if not videos:
        return {}
    with conn.cursor() as cur:
        cur.execute('SELECT "videoId", "contentVersion", "updatedAt", content FROM "Transcription" '
                    'WHERE "videoId" = ANY(%s::text[])', ([v["video_id"] for v in videos],))
        rows = cur.fetchall()
    conn.commit()
    return {(r[0], r[1], r[2].isoformat()): r[3] for r in rows}


def digest(value):
    raw = json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def signature(video):
    return digest({**video, "schema_version": Config.schema_version})


def payloads(video, content):
    chunks = build_chunks(parse_transcript(content), video["title"], video["speaker"])
    return [{
        "id": chunk_id(video["video_id"], c.seq), "data": c.embedding_text,
        "metadata": {"videoId": video["video_id"], "channelId": video["channel_id"],
                     "videoTitle": video["title"], "speakerName": video["speaker"],
                     "startSeconds": math.floor(c.start), "endSeconds": math.ceil(c.end),
                     "chunkSeq": c.seq, "wordCount": c.word_count,
                     "scriptureRefs": list(c.scripture_refs), "schemaVersion": Config.schema_version,
                     "displayText": c.display_text}
    } for c in chunks]


def payload_hash(p):
    return digest({"data": p["data"], "metadata": p["metadata"]})


class Vector:
    def __init__(self, session):
        self.session = session
        self.session.headers.update({"Authorization": "Bearer " + Config.vector_token})

    def request(self, method, endpoint, body, timeout=60):
        url = Config.vector_url + "/" + endpoint + "/" + quote(Config.namespace, safe="")
        response = self.session.request(method, url, json=body, timeout=timeout)
        if response.status_code == 429:
            raise BudgetExhausted()
        response.raise_for_status()
        result = response.json()
        if "error" in result or "result" not in result:
            raise RuntimeError("Invalid Upstash Vector response")
        return result["result"]

    def fetch(self, ids):
        for attempt in range(3):
            try:
                result = self.request("POST", "fetch",
                                      {"ids": ids, "includeData": True, "includeMetadata": True}, timeout=20)
                break
            except requests.RequestException as error:
                status = getattr(error.response, "status_code", None)
                transient = isinstance(error, (requests.Timeout, requests.ConnectionError)) or status in (502, 503, 504)
                if not transient or attempt == 2:
                    raise
                log.warning("Retrying Upstash Vector fetch (%d/3)", attempt + 1)
                time.sleep(2 ** attempt)
        if not isinstance(result, list):
            raise RuntimeError("Invalid Upstash Vector fetch response")
        return {r["id"]: r for r in result if r}

    def upsert(self, batch):
        if self.request("POST", "upsert-data", batch) != "Success":
            raise RuntimeError("Upstash Vector upsert failed")

    def delete(self, ids):
        result = self.request("DELETE", "delete", {"ids": ids})
        if not isinstance(result, dict) or not isinstance(result.get("deleted"), int):
            raise RuntimeError("Upstash Vector delete failed")


def fetch_batches(vector, ids):
    found = {}
    for offset in range(0, len(ids), 100):
        found.update(vector.fetch(ids[offset:offset + 100]))
    return found


def adopt_existing_batch(vector, plans):
    """Reuse existing vectors across videos with bounded fetches."""
    if not plans:
        return {}
    first = fetch_batches(vector, [p["items"][0]["id"] for p in plans])
    existing = [p for p in plans if p["items"][0]["id"] in first]
    ids = [item["id"] for p in existing for item in p["items"][1:]]
    found = {**first, **fetch_batches(vector, ids)}
    tails = [chunk_id(p["video_id"], len(p["items"])) for p in existing]
    tail_found = fetch_batches(vector, tails)
    hashes = {}
    for p in plans:
        items = p["items"]
        if items[0]["id"] not in first:
            hashes[p["key"]] = []
            continue
        values = [payload_hash(item) if (old := found.get(item["id"])) and
                  old.get("data") == item["data"] and old.get("metadata") == item["metadata"] else ""
                  for item in items]
        # Earlier versions used consecutive sequence numbers. Only inspect the
        # tail when the first extra sequence exists.
        if chunk_id(p["video_id"], len(items)) in tail_found:
            for offset in range(len(items), len(items) + 10000, 100):
                ids = [chunk_id(p["video_id"], i) for i in range(offset, offset + 100)]
                extra = vector.fetch(ids)
                if not extra:
                    break
                last = max(i for i, id in enumerate(ids) if id in extra)
                values.extend("" for _ in range(last + 1))
                if last < 99:
                    break
            else:
                raise RuntimeError("Too many existing chunks to adopt safely")
        hashes[p["key"]] = values
    return hashes


def index_batch(conn, state, vector, videos, checkpoint=None, renew=lambda: None):
    """Checkpoint up to 100 videos together. Split vector requests at the provider limit."""
    keys = ["video:" + v["video_id"] for v in videos]
    current = state.get_many(keys)
    pending = [v for v, key in zip(videos, keys)
               if not current[key] or current[key].get("signature") != signature(v)]
    available = state.remaining(Config.daily_budget) if pending else 0
    if pending and not available:
        raise BudgetExhausted()
    contents = transcripts(conn, pending)
    plans = []
    completed = {}
    success = False
    try:
        for video in pending:
            key = "video:" + video["video_id"]
            content = contents.get((video["video_id"], video["version"], video["updated_at"]))
            if content is None:
                continue  # A newer revision will appear in the next scan.
            try:
                items = payloads(video, content)
            except ValueError:
                log.warning("Invalid timestamped transcript for video %s", video["video_id"])
                items = []
            sig = signature(video)
            if not items:
                log.warning("No timestamped chunks for video %s", video["video_id"])
                completed[key] = {"signature": sig, "hashes": (current[key] or {}).get("hashes", [])}
                continue
            hashes = list(current[key]["hashes"]) if current[key] else []
            desired = [payload_hash(p) for p in items]
            plans.append({"key": key, "video_id": video["video_id"], "signature": sig,
                          "hashes": hashes, "desired": desired, "items": items,
                          "adopted": bool(current[key])})

        adopted = adopt_existing_batch(vector, [p for p in plans if not p["adopted"]])
        for p in plans:
            if not p["adopted"]:
                p["hashes"] = adopted[p["key"]]
                p["adopted"] = True
            p["hashes"].extend([""] * max(0, len(p["desired"]) - len(p["hashes"])))

        limit = min(1000, available) if pending else 1000
        changes = [(p, i) for p in plans for i, h in enumerate(p["desired"]) if p["hashes"][i] != h]
        offset = 0
        while offset < len(changes):
            if not available:
                raise BudgetExhausted()
            batch = changes[offset:offset + min(limit, available)]
            renew()
            state.reserve(len(batch), Config.daily_budget)
            vector.upsert([p["items"][i] for p, i in batch])
            for p, i in batch:
                p["hashes"][i] = p["desired"][i]
            offset += len(batch)
            available -= len(batch)

        stale = [(p, i) for p in plans for i in range(len(p["hashes"]) - 1, len(p["desired"]) - 1, -1)]
        offset = 0
        while offset < len(stale):
            if not available:
                raise BudgetExhausted()
            batch = stale[offset:offset + min(limit, available)]
            renew()
            state.reserve(len(batch), Config.daily_budget)
            vector.delete([chunk_id(p["video_id"], i) for p, i in batch])
            for p, i in batch:
                p["hashes"][i] = None
            for p in plans:
                while p["hashes"] and p["hashes"][-1] is None:
                    p["hashes"].pop()
            offset += len(batch)
            available -= len(batch)
        success = True
    finally:
        # Keep successful vector writes recoverable even if a later request fails.
        for p in plans:
            if not p["adopted"]:
                continue
            completed[p["key"]] = {"signature": p["signature"] if p["hashes"] == p["desired"] else None,
                                    "hashes": p["hashes"]}
        if success and checkpoint is not None:
            completed["cursor"] = checkpoint
        if completed:
            renew()
            state.put_many(completed)
    log.info("Checked %d videos; %d needed indexing", len(videos), len(pending))


def scan_once(conn, state, vector, renew=lambda: None):
    cursor = state.get("cursor") or {"scan_started": time.time()}
    while not STOP:
        renew()
        rows = candidates(conn, cursor)
        if not rows:
            if time.time() - cursor["scan_started"] >= Config.full_scan_seconds:
                state.put_many({"cursor": {"scan_started": time.time()}})
            return
        if len(rows) < Config.batch_size and Config.max_batch_wait_seconds:
            oldest = datetime.fromisoformat(rows[0]["updated_at"])
            if oldest.tzinfo is None:
                oldest = oldest.replace(tzinfo=timezone.utc)
            if (datetime.now(timezone.utc) - oldest).total_seconds() < Config.max_batch_wait_seconds:
                return
        last = rows[-1]
        next_cursor = {"scan_started": cursor["scan_started"], "updated_at": last["updated_at"],
                       "video_id": last["video_id"]}
        index_batch(conn, state, vector, rows, next_cursor, renew)
        cursor = next_cursor


def main():
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    if not Config.db_url or not Config.vector_url or not Config.vector_token:
        raise SystemExit("Database and Upstash Vector credentials are required")
    if os.getenv("CHUNKER_DATABASE_MODE") == "production-v2":
        if not approved_v2_url(Config.db_url) or Config.namespace != "christian_tube_prod_v2":
            raise SystemExit("Production V2 database and Moment namespace are required")
    state = UpstashState(Config.redis_url, Config.redis_token, Config.namespace)
    session = requests.Session()
    vector = Vector(session)
    owner = str(uuid.uuid4())
    conn = None
    try:
        while not STOP:
            acquired = False
            delay = Config.poll_seconds
            try:
                acquired = state.acquire(owner)
                if acquired:
                    if conn is None or conn.closed:
                        conn = connect_read_only(Config.db_url)
                    scan_once(conn, state, vector, lambda: state.renew(owner))
            except BudgetExhausted:
                log.warning("Upstash write budget or rate limit reached")
                delay = max(delay, 900)
            except Exception:
                if conn is not None:
                    conn.close()
                    conn = None
                log.exception("Chunker scan failed")
            finally:
                if acquired:
                    try:
                        state.release(owner)
                    except Exception:
                        log.exception("Could not release chunker lease")
            for _ in range(delay):
                if STOP:
                    break
                time.sleep(1)
    finally:
        if conn is not None:
            conn.close()
        session.close()


if __name__ == "__main__":
    main()
