"""Durable, bounded writes for the production video processor."""

import datetime
import json
import sqlite3
from pathlib import Path

BATCH_SIZE = 100


def _json(value):
    def encode(item):
        if isinstance(item, (datetime.datetime, datetime.date)):
            return item.isoformat()
        raise TypeError(f"Unsupported batch value: {type(item).__name__}")
    return json.dumps(value, default=encode)


class ProductionVideoBatch:
    """Keep uploaded audio recoverable until its database transaction commits."""

    def __init__(self, directory, invalidate):
        Path(directory).mkdir(parents=True, exist_ok=True)
        self.store = sqlite3.connect(str(Path(directory) / "production-video-outbox.sqlite3"))
        self.invalidate = invalidate
        self.store.executescript("""
            CREATE TABLE IF NOT EXISTS videos (
                video_id TEXT PRIMARY KEY, payload TEXT NOT NULL,
                ready INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS cache_pending (id INTEGER PRIMARY KEY);
        """)

    def stage_track(self, video_id, payload):
        with self.store:
            self.store.execute(
                "INSERT OR REPLACE INTO videos VALUES (?, ?, 0)",
                (video_id, _json({"action": "complete", "track": payload})),
            )

    def complete(self, video_id, audio_url):
        with self.store:
            row = self.store.execute("SELECT payload FROM videos WHERE video_id=?", (video_id,)).fetchone()
            payload = json.loads(row[0]) if row else {"action": "complete"}
            payload["audio_url"] = audio_url
            self.store.execute("INSERT OR REPLACE INTO videos VALUES (?, ?, 1)", (video_id, _json(payload)))

    def short(self, video_id):
        with self.store:
            self.store.execute(
                "INSERT OR REPLACE INTO videos VALUES (?, ?, 1)",
                (video_id, _json({"action": "short"})),
            )

    def recover(self):
        # A staged track is already uploaded. Finish its database write on restart.
        with self.store:
            self.store.execute("UPDATE videos SET ready=1 WHERE ready=0")

    def flush(self, connection, force=False):
        self.retry_invalidation()
        while True:
            rows = self.store.execute(
                "SELECT video_id, payload FROM videos WHERE ready=1 ORDER BY rowid LIMIT ?",
                (BATCH_SIZE,),
            ).fetchall()
            if not rows or (len(rows) < BATCH_SIZE and not force):
                return 0
            items = [(video_id, json.loads(payload)) for video_id, payload in rows]
            _write_batch(connection, items)
            # Replaying after a crash is safe: all writes use upserts or updates.
            with self.store:
                self.store.executemany("DELETE FROM videos WHERE video_id=?", [(v,) for v, _ in items])
                self.store.execute("INSERT OR IGNORE INTO cache_pending VALUES (1)")
                if any("track" in payload for _, payload in items):
                    self.store.execute("INSERT OR IGNORE INTO cache_pending VALUES (2)")
            self.retry_invalidation()
            if not force:
                return len(items)

    def retry_invalidation(self):
        pending = {row[0] for row in self.store.execute("SELECT id FROM cache_pending")}
        if pending:
            namespaces = ["videos", "channels", "audio"] if 1 in pending else []
            if 2 in pending:
                namespaces.append("audio-catalog")
            if self.invalidate(*namespaces):
                with self.store:
                    self.store.execute("DELETE FROM cache_pending")

    def close(self):
        self.store.close()


def _write_batch(connection, items):
    from psycopg2.extras import execute_values

    tracks = [p["track"] for _, p in items if "track" in p]
    series = {t["series_id"]: t for t in tracks}
    complete = [(v, p.get("audio_url") or p.get("track", {}).get("track", {}).get("audioUrl"))
                for v, p in items if p["action"] == "complete"]
    shorts = [(v,) for v, p in items if p["action"] == "short"]
    old_series = set()
    was_autocommit = connection.autocommit
    if was_autocommit:
        connection.autocommit = False
    try:
        with connection.cursor() as cur:
            if tracks:
                ids = [t["track"]["id"] for t in tracks]
                cur.execute('SELECT DISTINCT "seriesId" FROM "AudioTrack" WHERE id=ANY(%s::text[])', (ids,))
                old_series.update(row[0] for row in cur.fetchall())
                execute_values(cur, """
                    INSERT INTO "AudioSeries"
                    (id,title,description,speaker,category,language,"coverUrl","channelId","groupId","trackCount","latestPublishedAt","updatedAt","createdAt")
                    VALUES %s ON CONFLICT (id) DO UPDATE SET
                      title=EXCLUDED.title, description=EXCLUDED.description,
                      speaker=COALESCE("AudioSeries".speaker, EXCLUDED.speaker),
                      category=EXCLUDED.category, language=EXCLUDED.language,
                      "coverUrl"=COALESCE("AudioSeries"."coverUrl", EXCLUDED."coverUrl"),
                      "channelId"=EXCLUDED."channelId",
                      "groupId"=COALESCE(EXCLUDED."groupId", "AudioSeries"."groupId"), "updatedAt"=NOW()
                """, [(t["series_id"], t["series_title"], t["series_description"], t["series_speaker"],
                       t["series_category"], t["series_language"], t["cover_url"], t["channel_id"],
                       t["group_id"], t["published_at"]) for t in series.values()],
                    template="(%s,%s,%s,%s,%s,%s,%s,%s,%s,0,%s,NOW(),NOW())", page_size=BATCH_SIZE)
                execute_values(cur, """
                    INSERT INTO "AudioTrack"
                    (id,"seriesId",title,speaker,"durationSeconds","audioUrl","streamUrl","thumbnailUrl","youtubeVideoId","publishedAt","updatedAt","createdAt")
                    VALUES %s ON CONFLICT (id) DO UPDATE SET
                      "seriesId"=EXCLUDED."seriesId", title=EXCLUDED.title, speaker=EXCLUDED.speaker,
                      "durationSeconds"=EXCLUDED."durationSeconds", "audioUrl"=EXCLUDED."audioUrl",
                      "streamUrl"=EXCLUDED."streamUrl", "thumbnailUrl"=EXCLUDED."thumbnailUrl",
                      "youtubeVideoId"=EXCLUDED."youtubeVideoId", "publishedAt"=EXCLUDED."publishedAt", "updatedAt"=NOW()
                """, [(t["track"]["id"], t["series_id"], t["track"]["title"], t["track"].get("speaker"),
                       int(t["track"].get("durationSeconds") or 0), t["track"]["audioUrl"],
                       t["track"].get("streamUrl"), t["track"].get("thumbnailUrl"),
                       t["track"].get("youtubeVideoId"), t["track"].get("publishedAt")) for t in tracks],
                    template="(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,NOW(),NOW())", page_size=BATCH_SIZE)
                series_ids = list(old_series | set(series))
                cur.execute("""
                    UPDATE "AudioSeries" s SET
                      "trackCount"=(SELECT count(*) FROM "AudioTrack" t WHERE t."seriesId"=s.id),
                      "latestPublishedAt"=(SELECT max(t."publishedAt") FROM "AudioTrack" t WHERE t."seriesId"=s.id),
                      "updatedAt"=NOW() WHERE s.id=ANY(%s::text[])
                """, (series_ids,))
                cur.execute('DELETE FROM "AudioSeries" WHERE id=ANY(%s::text[]) AND id LIKE %s AND "trackCount"=0',
                            (list(old_series - set(series)), "grp-%"))
            if complete:
                if any(not url for _, url in complete):
                    raise ValueError("Completed video is missing its audio URL")
                execute_values(cur, """
                    UPDATE "Video" v SET "audioUrl"=data.audio_url, "updatedAt"=NOW()
                    FROM (VALUES %s) AS data(video_id,audio_url) WHERE v.id=data.video_id
                """, complete, page_size=BATCH_SIZE)
            if shorts:
                execute_values(cur, """
                    UPDATE "Video" v SET type='SHORT', "updatedAt"=NOW()
                    FROM (VALUES %s) AS data(video_id) WHERE v.id=data.video_id
                """, shorts, page_size=BATCH_SIZE)
            statuses = [(v, json.dumps({
                "status": "completed" if p["action"] == "complete" else "ignored",
                "lastError": None if p["action"] == "complete" else "Ignored: YouTube Short detected",
                **({"retryCount": 0, "lastRetryAt": None, "processedBy": "desktop",
                    "processedAt": datetime.datetime.now(datetime.timezone.utc).isoformat()}
                   if p["action"] == "complete" else {}),
            })) for v, p in items]
            execute_values(cur, """
                INSERT INTO "VideoPipelineStatus" ("videoId","ingest","updatedAt") VALUES %s
                ON CONFLICT ("videoId") DO UPDATE SET
                  "ingest"=COALESCE("VideoPipelineStatus"."ingest",'{}'::jsonb) || EXCLUDED."ingest", "updatedAt"=NOW()
            """, statuses, template="(%s,%s::jsonb,NOW())", page_size=BATCH_SIZE)
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        if was_autocommit:
            connection.autocommit = True
