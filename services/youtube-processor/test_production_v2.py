import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).parent))
import worker


class ProductionV2Tests(unittest.TestCase):
    def test_audio_collections_are_scoped_to_v2(self):
        self.assertEqual(worker.collection_for_generation("Sermons", True), "[Prod V2] Sermons")
        self.assertEqual(worker.collection_for_generation("Sermons", False), "Sermons")
        self.assertIsNone(worker.collection_for_generation(None, True))

    def test_v2_upload_does_not_reuse_another_generations_audio(self):
        client = worker.AudioComClient("test")
        client.find_existing_title_ids = MagicMock(return_value=["old"])
        created = MagicMock(status_code=201)
        created.json.return_value = {"url": "https://upload", "audio": {"id": "new"}}
        client._requests = MagicMock()
        client._requests.post.return_value = created
        client._requests.put.return_value = MagicMock(status_code=200)
        with tempfile.TemporaryDirectory() as directory:
            audio = Path(directory) / "sermon.mp3"
            audio.write_bytes(b"")
            result = client.upload_audio(audio, {"title": "Sermon"}, reuse_existing=False)
        self.assertEqual(result, ("https://audio.com/new", None))
        client.find_existing_title_ids.assert_not_called()

    def test_v2_processing_does_not_search_legacy_audio(self):
        db = MagicMock()
        db.find_audio_track.return_value = None
        db.find_audio_track_by_video.return_value = None
        db.referenced_audio_ids.return_value = set()
        audio = MagicMock()
        with tempfile.TemporaryDirectory() as directory, patch.object(
            worker, "extract_audio", return_value=(Path("dummy.mp3"), {"title": "Sermon", "duration": 600}),
        ):
            audio.upload_audio.return_value = ("https://audio.com/new", None)
            cfg = worker.Config("db", "token", Path(directory), single_database=True)
            result = worker.process_video(db, audio, cfg, ("video", "Sermon", "Channel", None, "", "en", "channel", "10:00", None))
        self.assertEqual(result, ("video", "https://audio.com/new"))
        audio.find_existing_title_ids.assert_not_called()
        self.assertFalse(audio.upload_audio.call_args.kwargs["reuse_existing"])
        self.assertEqual(audio.upload_audio.call_args.kwargs["collection_name"], "[Prod V2] Channel")

    def test_rejects_legacy_endpoint(self):
        with patch.dict(os.environ, {
            "PROCESSOR_DATABASE_MODE": "production-v2",
            "PRODUCTION_V2_DATABASE_URL": "postgresql://user@legacy.example/db",
            "AUDIO_COM_TOKEN": "test",
        }, clear=True), self.assertRaises(SystemExit):
            worker.load_config(MagicMock())

    def test_uses_only_explicit_v2_database(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {
            "PROCESSOR_DATABASE_MODE": "production-v2",
            "PRODUCTION_V2_DATABASE_URL": "postgresql://user@ep-misty-queen-boz3phuo-pooler.example/db",
            "LOCAL_DATABASE_URL": "postgresql://user@legacy.example/db",
            "NEON_DATABASE_URL": "postgresql://user@legacy.example/db",
            "AUDIO_COM_TOKEN": "test", "WORK_DIR": directory,
        }, clear=True):
            args = MagicMock()
            args.channels = args.limit = args.video_id = None
            cfg = worker.load_config(args)
            self.assertTrue(cfg.single_database)
            self.assertIn("ep-misty-queen-boz3phuo", cfg.database_url)
            self.assertIsNone(cfg.neon_database_url)
            self.assertEqual(worker.sync_with_neon(None, None, cfg), {"pushed": 0, "pulled": 0})

    def test_direct_writes_do_not_enqueue_legacy_sync(self):
        db = worker.Database.__new__(worker.Database)
        db.single_database = True
        db.cur = MagicMock()
        with patch.object(worker, "invalidate_upstash_cache") as invalidate:
            db.mark_dirty("video")
            self.assertEqual(db.get_dirty_video_ids(), [])
            db.cur.execute.assert_not_called()
            invalidate.assert_called_once_with("videos", "channels", "audio")


if __name__ == "__main__":
    unittest.main()
