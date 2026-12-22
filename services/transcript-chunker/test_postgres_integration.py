import os
import unittest
import uuid
from urllib.parse import urlsplit

import psycopg2
from psycopg2 import sql
from psycopg2.extensions import make_dsn

import worker


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"), "requires a disposable PostgreSQL database")
class ChunkerPostgresTests(unittest.TestCase):
    def test_batch_reads_cannot_write_to_postgres(self):
        url = os.environ["TEST_DATABASE_URL"]
        if urlsplit(url).hostname not in ("localhost", "127.0.0.1"):
            self.fail("Integration tests require a local disposable database")
        schema = "chunk_test_" + uuid.uuid4().hex
        admin = psycopg2.connect(url)
        admin.autocommit = True
        try:
            with admin.cursor() as cur:
                cur.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
                cur.execute(sql.SQL("SET search_path TO {}").format(sql.Identifier(schema)))
                cur.execute("""
                    CREATE TABLE "Video" (id text PRIMARY KEY, title text, "channelId" text, "channelName" text);
                    CREATE TABLE "Channel" (id text PRIMARY KEY, name text);
                    CREATE TABLE "AudioTrack" ("youtubeVideoId" text, speaker text, "updatedAt" timestamp);
                    CREATE TABLE "VideoPipelineStatus" ("videoId" text, transcription jsonb);
                    CREATE TABLE "Transcription" ("videoId" text PRIMARY KEY, "contentVersion" int,
                        "updatedAt" timestamp, content text);
                    INSERT INTO "Video" VALUES ('one', 'Title', 'channel', 'Channel');
                    INSERT INTO "Channel" VALUES ('channel', 'Channel');
                    INSERT INTO "Transcription" VALUES ('one', 1, now(), 'transcript');
                """)
            conn = worker.connect_read_only(make_dsn(url, options=f"-c search_path={schema}"))
            try:
                rows = worker.candidates(conn)
                self.assertEqual([r["video_id"] for r in rows], ["one"])
                self.assertEqual(list(worker.transcripts(conn, rows).values()), ["transcript"])
                with self.assertRaises(psycopg2.errors.ReadOnlySqlTransaction):
                    with conn.cursor() as cur:
                        cur.execute('UPDATE "Video" SET title=title WHERE false')
                conn.rollback()
            finally:
                conn.close()
        finally:
            with admin.cursor() as cur:
                cur.execute(sql.SQL("DROP SCHEMA IF EXISTS {} CASCADE").format(sql.Identifier(schema)))
            admin.close()


if __name__ == "__main__":
    unittest.main()
