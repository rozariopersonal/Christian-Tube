import unittest
from unittest.mock import MagicMock, patch

import worker


class UpstashWorkerTests(unittest.TestCase):
    def setUp(self):
        self.config = (
            patch.object(worker.Config, "vector_url", "https://vector.example"),
            patch.object(worker.Config, "namespace", "video-chunks"),
            patch.object(worker.Config, "daily_budget", 5),
        )
        for item in self.config:
            item.start()
            self.addCleanup(item.stop)
        self.payload = [{"id": "video:000001", "data": "chunk text", "metadata": {"videoId": "video"}}]

    def test_read_only_poll_releases_database_transaction(self):
        conn = MagicMock()
        cursor_context = MagicMock()
        cursor = cursor_context.__enter__.return_value
        cursor.fetchall.return_value = []
        conn.cursor.return_value = cursor_context

        self.assertEqual(worker.fetch_batch(conn, 10), [])
        conn.commit.assert_called_once_with()

    def test_daily_usage_read_releases_database_transaction(self):
        conn = MagicMock()
        cursor_context = MagicMock()
        cursor = cursor_context.__enter__.return_value
        cursor.fetchone.return_value = (101,)
        conn.cursor.return_value = cursor_context

        self.assertEqual(worker.current_usage(conn), 101)
        conn.commit.assert_called_once_with()

    def test_size_estimates_report_utf8_payload_and_vector_storage_estimates(self):
        with (
            patch.object(worker.Config, "embedding_dimensions", 1024),
            patch.object(worker.Config, "estimated_stored_bytes_per_chunk", 10983),
        ):
            estimates = worker.size_estimates(
                "Sermon: Café",
                [{"id": "c1", "data": "faith", "metadata": {"videoTitle": "Café"}}],
            )

        self.assertEqual(estimates["transcript_bytes"], len("Sermon: Café".encode("utf-8")))
        expected_payload = '[{"id":"c1","data":"faith","metadata":{"videoTitle":"Café"}}]'
        self.assertEqual(estimates["payload_json_bytes"], len(expected_payload.encode("utf-8")))
        self.assertEqual(estimates["vector_bytes_estimate"], 4096)
        self.assertEqual(estimates["stored_bytes_estimate"], 10983)

    def test_upserts_to_namespace_and_marks_ledger_complete(self):
        session = MagicMock()
        session.post.return_value.status_code = 200
        with (
            patch.object(worker, "current_usage", return_value=0),
            patch.object(worker, "record_usage") as record_usage,
            patch.object(worker, "mark_chunks_complete") as mark_complete,
        ):
            self.assertTrue(worker.upsert_chunks("db", self.payload, session))

        session.post.assert_called_once_with(
            "https://vector.example/upsert-data/video-chunks",
            json=self.payload,
            timeout=60,
        )
        record_usage.assert_called_once_with("db", 1)
        mark_complete.assert_called_once_with("db", ["video:000001"])

    def test_worker_budget_prevents_vector_request(self):
        session = MagicMock()
        with patch.object(worker, "current_usage", return_value=5):
            self.assertFalse(worker.upsert_chunks("db", self.payload, session))
        session.post.assert_not_called()

    def test_http_429_leaves_chunks_pending_for_retry(self):
        session = MagicMock()
        session.post.return_value.status_code = 429
        with (
            patch.object(worker, "current_usage", return_value=0),
            patch.object(worker, "record_usage") as record_usage,
            patch.object(worker, "mark_chunks_complete") as mark_complete,
        ):
            self.assertFalse(worker.upsert_chunks("db", self.payload, session))
        record_usage.assert_not_called()
        mark_complete.assert_not_called()


if __name__ == "__main__":
    unittest.main()
