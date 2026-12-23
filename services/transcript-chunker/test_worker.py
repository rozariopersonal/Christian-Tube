import copy
import unittest
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

import worker
from upstash_state import BudgetExhausted, UpstashState


class MemoryState:
    def __init__(self):
        self.values = {}
        self.writes = []
        self.used = 0

    def get(self, key):
        return copy.deepcopy(self.values.get(key))

    def get_many(self, keys):
        return {k: self.get(k) for k in keys}

    def put_many(self, values):
        self.writes.append(copy.deepcopy(values))
        self.values.update(copy.deepcopy(values))

    def remaining(self, limit):
        return max(0, limit - self.used)

    def reserve(self, count, limit):
        if self.used + count > limit:
            raise BudgetExhausted()
        self.used += count


class MemoryVector:
    def __init__(self):
        self.upserts = []
        self.deletes = []

    def fetch(self, ids):
        return {}

    def upsert(self, items):
        self.upserts.append(copy.deepcopy(items))

    def delete(self, ids):
        self.deletes.append(list(ids))


def video(i):
    return {"video_id": str(i), "version": 1, "updated_at": "2026-01-01T00:00:00",
            "title": "Title", "channel_id": "channel", "speaker": "Speaker"}


def contents(_conn, videos):
    return {(v["video_id"], v["version"], v["updated_at"]): "content" for v in videos}


def chunks(v, count=12):
    return [{"id": worker.chunk_id(v["video_id"], i), "data": "text " + str(i),
             "metadata": {"videoId": v["video_id"], "chunkSeq": i}} for i in range(count)]


class ChunkBatchTests(unittest.TestCase):
    def setUp(self):
        for p in (patch.object(worker, "transcripts", side_effect=contents),
                  patch.object(worker, "payloads", side_effect=lambda v, _: chunks(v)),
                  patch.object(worker.Config, "daily_budget", 5000)):
            p.start()
            self.addCleanup(p.stop)
        self.state = MemoryState()
        self.vector = MemoryVector()

    def test_100_videos_share_one_checkpoint_and_bounded_vector_requests(self):
        checkpoint = {"video_id": "99", "updated_at": "2026-01-01T00:00:00", "scan_started": 1}
        with patch.object(worker, "transcripts", side_effect=contents) as read:
            worker.index_batch(None, self.state, self.vector, [video(i) for i in range(100)], checkpoint)
        read.assert_called_once()
        self.assertEqual([len(x) for x in self.vector.upserts], [1000, 200])
        self.assertEqual(len(self.state.writes), 1)
        self.assertEqual(len(self.state.writes[0]), 101)
        self.assertEqual(self.state.get("cursor"), checkpoint)
        self.assertEqual(self.state.used, 1200)

    def test_resume_after_budget_without_rewriting_completed_vectors(self):
        videos = [video(i) for i in range(100)]
        with patch.object(worker.Config, "daily_budget", 1050):
            with self.assertRaises(BudgetExhausted):
                worker.index_batch(None, self.state, self.vector, videos, {"done": True})
            self.assertNotIn("cursor", self.state.values)
            self.state.used = 0
            worker.index_batch(None, self.state, self.vector, videos, {"done": True})
        self.assertEqual([len(x) for x in self.vector.upserts], [1000, 50, 150])
        ids = [p["id"] for batch in self.vector.upserts for p in batch]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertEqual(self.state.get("cursor"), {"done": True})

    def test_unchanged_videos_do_not_read_transcripts_or_write_vectors(self):
        v = video(1)
        self.state.values["video:1"] = {"signature": worker.signature(v), "hashes": []}
        with patch.object(worker, "transcripts") as read:
            worker.index_batch(None, self.state, self.vector, [v], {"done": True})
        read.assert_called_once_with(None, [])
        self.assertFalse(self.vector.upserts)
        self.assertEqual(self.state.writes, [{"cursor": {"done": True}}])

    def test_adopts_existing_vectors_across_videos_without_rewriting(self):
        videos = [video(i) for i in range(100)]
        stored = {item["id"]: item for v in videos for item in chunks(v)}
        with patch.object(self.vector, "fetch", side_effect=lambda ids: {
            id: stored[id] for id in ids if id in stored
        }) as fetch:
            worker.index_batch(None, self.state, self.vector, videos, {"done": True})
        self.assertEqual(fetch.call_count, 13)
        self.assertFalse(self.vector.upserts)
        self.assertFalse(self.vector.deletes)
        self.assertEqual(self.state.used, 0)

    def test_failed_adoption_does_not_checkpoint_unverified_vectors(self):
        with patch.object(self.vector, "fetch", side_effect=RuntimeError("network")):
            with self.assertRaises(RuntimeError):
                worker.index_batch(None, self.state, self.vector, [video(1)], {"done": True})
        self.assertFalse(self.state.writes)

    def test_adoption_removes_only_existing_tail(self):
        v = video(1)
        stored = {item["id"]: item for item in chunks(v, 3)}
        with (patch.object(worker, "payloads", return_value=chunks(v, 2)),
              patch.object(self.vector, "fetch", side_effect=lambda ids: {
                  id: stored[id] for id in ids if id in stored
              })):
            worker.index_batch(None, self.state, self.vector, [v])
        self.assertEqual(self.vector.deletes, [[worker.chunk_id("1", 2)]])

    def test_exhausted_budget_does_not_read_transcripts(self):
        self.state.used = 5000
        with patch.object(worker, "transcripts") as read:
            with self.assertRaises(BudgetExhausted):
                worker.index_batch(None, self.state, self.vector, [video(1)])
        read.assert_not_called()

    def test_changed_video_removes_old_tail_and_checkpoints(self):
        self.state.values["video:1"] = {"signature": "old", "hashes": ["old"] * 5}
        with patch.object(worker, "payloads", side_effect=lambda v, _: chunks(v, 2)):
            worker.index_batch(None, self.state, self.vector, [video(1)])
        self.assertEqual(self.vector.deletes, [[worker.chunk_id("1", i) for i in [4, 3, 2]]])
        self.assertEqual(len(self.state.get("video:1")["hashes"]), 2)
        self.assertEqual(self.state.get("video:1")["signature"], worker.signature(video(1)))

    def test_failed_vector_request_never_advances_cursor(self):
        with patch.object(self.vector, "upsert", side_effect=RuntimeError("network")):
            with self.assertRaises(RuntimeError):
                worker.index_batch(None, self.state, self.vector, [video(1)], {"done": True})
        self.assertNotIn("cursor", self.state.values)
        self.assertIsNone(self.state.get("video:1")["signature"])

    def test_partial_recent_batch_waits_and_old_batch_runs(self):
        recent = video(1)
        recent["updated_at"] = datetime.now(timezone.utc).isoformat()
        with patch.object(worker, "candidates", return_value=[recent]), patch.object(worker, "index_batch") as index:
            worker.scan_once(None, self.state, self.vector)
        index.assert_not_called()
        with (patch.object(worker, "candidates", side_effect=[[video(1)], []]),
              patch.object(worker, "index_batch") as index):
            worker.scan_once(None, self.state, self.vector)
        index.assert_called_once()

    def test_postgres_connection_is_read_only(self):
        conn = MagicMock()
        with patch.object(worker.psycopg2, "connect", return_value=conn):
            self.assertIs(worker.connect_read_only("postgresql://test"), conn)
        conn.set_session.assert_called_once_with(readonly=True, autocommit=False)

    def test_vector_delete_checks_documented_response(self):
        session = MagicMock()
        session.request.return_value.json.return_value = {"result": {"deleted": 2}}
        vector = worker.Vector(session)
        vector.delete(["a", "b"])
        session.request.assert_called_once()
        session.request.return_value.json.return_value = {"result": "Success"}
        with self.assertRaises(RuntimeError):
            vector.delete(["a"])

    def test_vector_fetch_retries_transient_errors_without_reloading_transcripts(self):
        vector = worker.Vector(MagicMock())
        with (patch.object(vector, "request", side_effect=[
                worker.requests.Timeout(), worker.requests.ConnectionError(),
                [{"id": "a", "data": "text"}],
              ]) as request, patch.object(worker.time, "sleep") as sleep):
            self.assertEqual(vector.fetch(["a"]), {"a": {"id": "a", "data": "text"}})
        self.assertEqual(request.call_count, 3)
        self.assertEqual([call.args[0] for call in sleep.call_args_list], [1, 2])

    def test_vector_fetch_stops_after_three_attempts_and_does_not_retry_auth_errors(self):
        vector = worker.Vector(MagicMock())
        with (patch.object(vector, "request", side_effect=worker.requests.Timeout()) as request,
              patch.object(worker.time, "sleep")):
            with self.assertRaises(worker.requests.Timeout):
                vector.fetch(["a"])
            self.assertEqual(request.call_count, 3)
        response = worker.requests.Response()
        response.status_code = 401
        with patch.object(vector, "request", side_effect=worker.requests.HTTPError(response=response)) as request:
            with self.assertRaises(worker.requests.HTTPError):
                vector.fetch(["a"])
            request.assert_called_once()

    def test_vector_fetch_retries_service_unavailable(self):
        vector = worker.Vector(MagicMock())
        response = worker.requests.Response()
        response.status_code = 503
        with (patch.object(vector, "request", side_effect=[
                worker.requests.HTTPError(response=response), []]) as request,
              patch.object(worker.time, "sleep")):
            self.assertEqual(vector.fetch(["a"]), {})
            self.assertEqual(request.call_count, 2)


class RedisStateTests(unittest.TestCase):
    def test_checkpoint_uses_one_mset(self):
        state = UpstashState("https://example.test", "token", "ns", MagicMock())
        with patch.object(state, "command", return_value="OK") as command:
            state.put_many({"video:1": {"a": 1}, "cursor": {"a": 2}})
        self.assertEqual(command.call_count, 1)
        self.assertEqual(command.call_args.args[0], "MSET")

    def test_reservation_is_atomic_and_rejects_over_budget(self):
        state = UpstashState("https://example.test", "token", "ns", MagicMock())
        with patch.object(state, "command", return_value=0) as command:
            with self.assertRaises(BudgetExhausted):
                state.reserve(10, 20)
        self.assertEqual(command.call_args.args[0], "EVAL")

    def test_read_many_and_lease(self):
        state = UpstashState("https://example.test", "token", "ns", MagicMock())
        with patch.object(state, "command", return_value=['{"x":1}', None]):
            self.assertEqual(state.get_many(["a", "b"]), {"a": {"x": 1}, "b": None})
        with patch.object(state, "command", return_value=None):
            self.assertFalse(state.acquire("owner"))
        with patch.object(state, "command", return_value=0):
            with self.assertRaises(RuntimeError):
                state.renew("owner")


if __name__ == "__main__":
    unittest.main()
