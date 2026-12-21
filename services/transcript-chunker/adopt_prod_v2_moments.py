"""Adopt existing matching vectors into the V2 namespace using V2 transcripts."""
import argparse
import hashlib
import math
import os
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from urllib.parse import urlsplit

import psycopg2
from psycopg2.pool import ThreadedConnectionPool
import requests

import worker
from chunker import build_chunks, chunk_id, parse_transcript

SOURCE = "video-chunks"
TARGET = "christian_tube_prod_v2"
LOCAL = threading.local()


def reusable(record, text, metadata):
    if not record or record.get("data") != text or len(record.get("vector") or []) != 1024:
        return None
    sparse = record.get("sparseVector") or {}
    if not isinstance(sparse.get("indices"), list) or not isinstance(sparse.get("values"), list):
        return None
    return {"id": record["id"], "vector": record["vector"], "sparseVector": sparse,
            "data": text, "metadata": metadata}


def request(path, body):
    if not hasattr(LOCAL, "session"):
        LOCAL.session = requests.Session()
        LOCAL.session.headers.update({"Authorization": "Bearer " + os.environ["UPSTASH_VECTOR_REST_TOKEN"]})
    url = os.environ["UPSTASH_VECTOR_REST_URL"].rstrip("/")
    for attempt in range(7):
        try:
            response = LOCAL.session.post(url + path, json=body, timeout=60)
            if response.status_code != 429 and response.status_code < 500:
                response.raise_for_status()
                result = response.json()
                if result.get("error") or "result" not in result:
                    raise ValueError("Invalid vector response")
                return result["result"]
        except (requests.Timeout, requests.ConnectionError):
            pass
        if attempt < 6:
            time.sleep(min(20, 0.5 * 2 ** attempt))
    raise RuntimeError("Vector request retries exhausted")


def fetch(namespace, ids):
    found = {}
    for offset in range(0, len(ids), 100):
        rows = request("/fetch/" + namespace, {"ids": ids[offset:offset + 100],
            "includeVectors": True, "includeMetadata": True, "includeData": True})
        if not isinstance(rows, list):
            raise ValueError("Invalid vector fetch")
        found.update((r["id"], r) for r in rows if r)
    return found


def write(namespace, copies, embeddings):
    for endpoint, rows in (("/upsert/", copies), ("/upsert-data/", embeddings)):
        for offset in range(0, len(rows), 100):
            if request(endpoint + namespace, rows[offset:offset + 100]) != "Success":
                raise RuntimeError("Vector write failed")


def process(pool, video_id):
    conn = pool.getconn()
    try:
        with conn.cursor() as cur:
            cur.execute('''SELECT t.content, t."contentVersion", v.title, v."channelId",
                   COALESCE(at.speaker, c.name, v."channelName", '')
                FROM "Transcription" t JOIN "Video" v ON v.id=t."videoId"
                LEFT JOIN "Channel" c ON c.id=v."channelId"
                LEFT JOIN LATERAL (SELECT speaker FROM "AudioTrack" WHERE "youtubeVideoId"=v.id
                  ORDER BY "updatedAt" DESC LIMIT 1) at ON TRUE WHERE t."videoId"=%s''', (video_id,))
            row = cur.fetchone()
        conn.commit()
        if not row:
            return 0, 0, 0
        content, version, title, channel_id, speaker = row
        title, channel_id, speaker = title or "", channel_id or "", speaker or ""
        chunks = build_chunks(parse_transcript(content), title, speaker)
        if not chunks:
            raise ValueError("No timestamped chunks")
        ids = [chunk_id(video_id, c.seq) for c in chunks]
        existing = fetch(TARGET, ids)
        needing = [id for id, c in zip(ids, chunks) if not existing.get(id) or
                   existing[id].get("data") != c.embedding_text]
        source = fetch(SOURCE, needing)
        copies, embeddings = [], []
        for id, chunk in zip(ids, chunks):
            metadata = {"videoId": video_id, "channelId": channel_id, "videoTitle": title,
                "speakerName": speaker, "startSeconds": math.floor(chunk.start),
                "endSeconds": math.ceil(chunk.end), "chunkSeq": chunk.seq, "wordCount": chunk.word_count,
                "scriptureRefs": list(chunk.scripture_refs), "schemaVersion": worker.Config.schema_version,
                "displayText": chunk.display_text}
            current = existing.get(id)
            if current and current.get("data") == chunk.embedding_text and current.get("metadata") == metadata:
                continue
            vector = reusable(current, chunk.embedding_text, metadata) or reusable(source.get(id), chunk.embedding_text, metadata)
            if vector:
                copies.append(vector)
            else:
                embeddings.append({"id": id, "data": chunk.embedding_text, "metadata": metadata})
        write(TARGET, copies, embeddings)
        worker.save_chunk_rows(conn, video_id, chunks, channel_id, title, speaker)
        worker.mark_chunks_complete(conn, ids)
        digest = hashlib.md5((content + ":" + str(version)).encode()).hexdigest()
        worker.set_video_status(conn, video_id, digest, "completed", len(chunks))
        return len(chunks), len(copies), len(embeddings)
    except Exception:
        conn.rollback()
        raise
    finally:
        pool.putconn(conn)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    db = os.environ.get("PRODUCTION_V2_DATABASE_URL", "")
    host = urlsplit(db).hostname or ""
    if not re.fullmatch(r"ep-misty-queen-boz3phuo(?:-pooler)?\..+", host):
        raise SystemExit("Approved V2 database required")
    if not os.getenv("UPSTASH_VECTOR_REST_URL", "").startswith("https://") or not os.getenv("UPSTASH_VECTOR_REST_TOKEN"):
        raise SystemExit("V2 vector credentials required")
    if args.apply and os.getenv("PROD_V2_MOMENT_TARGET") != TARGET:
        raise SystemExit("Explicit V2 target approval required")
    with psycopg2.connect(db, connect_timeout=20) as conn, conn.cursor() as cur:
        cur.execute('SELECT "videoId" FROM "Transcription" ORDER BY "videoId"')
        ids = [r[0] for r in cur.fetchall()]
        if args.apply:
            worker.ensure_schema(conn)
            cur.execute('''SELECT t."videoId" FROM "Transcription" t
              JOIN "TranscriptChunkerVideo" v ON v."videoId"=t."videoId"
              WHERE v.status='completed' AND v."transcriptHash"=md5(t.content || ':' || t."contentVersion"::text)''')
            completed = {r[0] for r in cur.fetchall()}
            ids = [id for id in ids if id not in completed]
    print("V2 transcripts to inspect:", len(ids), flush=True)
    if not args.apply:
        return
    pool = ThreadedConnectionPool(1, 6, db, connect_timeout=20)
    totals, failures = [0, 0, 0], 0
    try:
        with ThreadPoolExecutor(max_workers=6) as executor:
            futures = [executor.submit(process, pool, id) for id in ids]
            for i, future in enumerate(as_completed(futures), 1):
                try:
                    result = future.result()
                    totals = [a + b for a, b in zip(totals, result)]
                except Exception:
                    failures += 1
                if i % 100 == 0:
                    print("Transcripts", i, "chunks/copied/embedded", totals, "failures", failures, flush=True)
    finally:
        pool.closeall()
    print("Final chunks/copied/embedded", totals, "failures", failures, flush=True)
    if failures:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
