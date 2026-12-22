import os
import tempfile
import unittest
import uuid
from pathlib import Path
from unittest.mock import MagicMock, patch

import production_batch
import worker


def track(video_id):
    return {
        "series_id": "series", "series_title": "Series", "series_description": "Description",
        "series_speaker": "Speaker", "series_category": "Sermons", "series_language": "English",
        "cover_url": None, "channel_id": None, "group_id": None, "published_at": None,
        "track": {"id": video_id, "title": video_id, "audioUrl": "https://audio.com/123",
                  "youtubeVideoId": video_id},
    }


class ProductionBatchTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.invalidate = MagicMock(return_value=True)
        self.batch = production_batch.ProductionVideoBatch(self.directory.name, self.invalidate)

    def tearDown(self):
        self.batch.close()
        self.directory.cleanup()

    def add_video(self, video_id):
        self.batch.stage_track(video_id, track(video_id))
        self.batch.complete(video_id, "https://audio.com/123")

    @patch.object(production_batch, "_write_batch")
    def test_full_batches_and_idle_flush(self, write):
        for index in range(101):
            self.add_video(str(index))
        self.batch.flush(None)
        self.assertEqual(len(write.call_args.args[1]), 100)
        self.invalidate.assert_called_once_with("videos", "channels", "audio", "audio-catalog")
        self.batch.flush(None, force=True)
        self.assertEqual(len(write.call_args.args[1]), 1)
        self.assertEqual(write.call_count, 2)
        self.assertEqual(self.invalidate.call_count, 2)

    @patch.object(production_batch, "_write_batch")
    def test_failed_write_is_retained_and_cache_is_not_invalidated(self, write):
        self.add_video("one")
        write.side_effect = RuntimeError("database unavailable")
        with self.assertRaises(RuntimeError):
            self.batch.flush(None, force=True)
        self.invalidate.assert_not_called()
        self.assertEqual(self.batch.store.execute("SELECT count(*) FROM videos").fetchone()[0], 1)
        write.side_effect = None
        self.batch.flush(None, force=True)
        self.assertEqual(self.batch.store.execute("SELECT count(*) FROM videos").fetchone()[0], 0)

    @patch.object(production_batch, "_write_batch")
    def test_restart_recovers_uploaded_track_and_retries_cache(self, write):
        self.batch.stage_track("one", track("one"))
        self.batch.close()
        self.batch = production_batch.ProductionVideoBatch(self.directory.name, self.invalidate)
        self.batch.recover()
        self.invalidate.return_value = False
        self.batch.flush(None, force=True)
        self.assertEqual(write.call_args.args[1][0][1]["track"]["track"]["id"], "one")
        self.invalidate.return_value = True
        self.batch.retry_invalidation()
        self.assertIsNone(self.batch.store.execute("SELECT 1 FROM cache_pending").fetchone())

    def test_short_is_ready_without_an_audio_url(self):
        self.batch.short("short")
        self.assertEqual(self.batch.store.execute("SELECT ready FROM videos").fetchone()[0], 1)

    @patch.object(production_batch, "_write_batch")
    def test_video_only_batch_does_not_invalidate_catalog(self, write):
        self.batch.short("short")
        self.batch.complete("video", "https://audio.com/123")
        self.batch.flush(None, force=True)
        self.invalidate.assert_called_once_with("videos", "channels", "audio")

    @patch.object(production_batch, "_write_batch")
    def test_catalog_invalidation_survives_retry(self, write):
        self.add_video("one")
        self.invalidate.return_value = False
        self.batch.flush(None, force=True)
        self.assertEqual({row[0] for row in self.batch.store.execute("SELECT id FROM cache_pending")}, {1, 2})
        self.invalidate.return_value = True
        self.batch.retry_invalidation()
        self.invalidate.assert_called_with("videos", "channels", "audio", "audio-catalog")
        self.assertEqual(list(self.batch.store.execute("SELECT id FROM cache_pending")), [])

    def test_v2_does_not_download_the_entire_audio_catalog(self):
        db = MagicMock()
        db.find_audio_track_by_video.return_value = None
        db.find_audio_track.return_value = None
        cfg = worker.Config("local", "token", Path(self.directory.name), single_database=True)
        row = ("video", "Title", "Channel", None, "Description", "English", "channel", "30:00", None)
        with patch.object(worker, "extract_audio", side_effect=RuntimeError("stop")):
            worker.process_video(db, MagicMock(), cfg, row)
        db.referenced_audio_ids.assert_not_called()

    def test_cache_prefix_matches_backend(self):
        with patch.dict(os.environ, {"CACHE_PREFIX": "ct:christian_tube_prod_v2"}):
            self.assertEqual(worker._redis_prefix(), "ct:christian_tube_prod_v2")


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"), "requires a disposable PostgreSQL database")
class ProductionBatchDatabaseTests(unittest.TestCase):
    def test_transactional_upserts(self):
        import psycopg2
        from psycopg2 import sql
        schema = "batch_test_" + uuid.uuid4().hex
        conn = psycopg2.connect(os.environ["TEST_DATABASE_URL"])
        conn.autocommit = True
        try:
            with conn.cursor() as cur:
                cur.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
                cur.execute(sql.SQL("SET search_path TO {}").format(sql.Identifier(schema)))
                cur.execute("""
                    CREATE TYPE video_type AS ENUM ('VIDEO','SHORT');
                    CREATE TABLE "Video" (id text PRIMARY KEY, type video_type DEFAULT 'VIDEO',
                        "audioUrl" text, "updatedAt" timestamp);
                    CREATE TABLE "AudioSeries" (id text PRIMARY KEY, title text, description text,
                        speaker text, category text, language text, "coverUrl" text, "channelId" text,
                        "groupId" text, "trackCount" int, "latestPublishedAt" timestamp,
                        "updatedAt" timestamp, "createdAt" timestamp);
                    CREATE TABLE "AudioTrack" (id text PRIMARY KEY, "seriesId" text REFERENCES "AudioSeries",
                        title text, speaker text, "durationSeconds" int, "audioUrl" text, "streamUrl" text,
                        "thumbnailUrl" text, "youtubeVideoId" text, "publishedAt" timestamp,
                        "updatedAt" timestamp, "createdAt" timestamp);
                    CREATE TABLE "VideoPipelineStatus" ("videoId" text PRIMARY KEY REFERENCES "Video",
                        ingest jsonb, "updatedAt" timestamp);
                    INSERT INTO "Video" (id) VALUES ('one'),('two'),('short');
                """)
            items = [(v, {"action": "complete", "track": track(v)}) for v in ("one", "two")]
            items.append(("short", {"action": "short"}))
            production_batch._write_batch(conn, items)
            production_batch._write_batch(conn, items)
            with conn.cursor() as cur:
                cur.execute('SELECT "trackCount" FROM "AudioSeries" WHERE id=\'series\'')
                self.assertEqual(cur.fetchone()[0], 2)
                cur.execute('SELECT count(*) FROM "VideoPipelineStatus"')
                self.assertEqual(cur.fetchone()[0], 3)
                cur.execute('SELECT type::text FROM "Video" WHERE id=\'short\'')
                self.assertEqual(cur.fetchone()[0], "SHORT")
        finally:
            with conn.cursor() as cur:
                cur.execute("SET search_path TO public")
                cur.execute(sql.SQL("DROP SCHEMA IF EXISTS {} CASCADE").format(sql.Identifier(schema)))
            conn.close()


if __name__ == "__main__":
    unittest.main()
