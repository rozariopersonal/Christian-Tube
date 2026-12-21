import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).parent))
import worker


class ProductionV2Tests(unittest.TestCase):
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
