import datetime
import json
import os
import re
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).parent))

import worker
from worker import (
    Config,
    PermanentFailureError,
    QuotaExceededError,
    ShortsDatabase,
    build_crop_filter,
    build_youtube_metadata,
    download_clip,
    encode_clip,
    is_permanent_failure,
    load_config,
    notify_backend_complete,
    process_request,
    sanitize_db_url,
    upload_to_youtube,
)


def _make_mock_db():
    with patch("psycopg2.connect") as mock_connect:
        conn = MagicMock()
        cur_ctx = MagicMock()
        cur = cur_ctx.__enter__.return_value
        conn.cursor.return_value = cur_ctx
        mock_connect.return_value = conn
        db = ShortsDatabase("postgresql://user:pass@localhost:5432/christiantube?schema=public")
        conn.reset_mock()
        cur.reset_mock()
        return db, conn, cur


class TestBuildCropFilter(unittest.TestCase):
    def test_portrait_center_zero_offset(self):
        result = build_crop_filter("portrait9x16", 0.0)
        self.assertEqual(
            result,
            "crop=ih*9/16:ih:(iw-ih*9/16)/2*(1+0.000):0,"
            "scale=720:1280:force_original_aspect_ratio=decrease,"
            "pad=720:1280:(ow-iw)/2:(oh-ih)/2",
        )

    def test_portrait_clamps_offset_range(self):
        self.assertIn("(1+-1.000):0", build_crop_filter("portrait9x16", -2.5))
        self.assertIn("(1+1.000):0", build_crop_filter("portrait9x16", 3.0))
        self.assertIn("(1+0.350):0", build_crop_filter("portrait9x16", 0.35))
        self.assertIn("(1+0.000):0", build_crop_filter("portrait9x16", float("nan")))

    def test_landscape_16x9(self):
        self.assertEqual(build_crop_filter("landscape16x9", 0.5), "scale=-2:720")

    def test_empty_mode_defaults_to_portrait(self):
        self.assertTrue(build_crop_filter("", 0.0).startswith("crop=ih*9/16:ih:"))


class TestBuildYoutubeMetadata(unittest.TestCase):
    def test_title_truncation_and_shorts_suffix(self):
        long_title = "A" * 120
        meta = build_youtube_metadata(
            {
                "title": long_title,
                "sourceVideoId": "src123",
                "clipStartTime": 10.0,
                "clipEndTime": 40.0,
            },
            "unlisted",
        )
        title = meta["snippet"]["title"]
        self.assertLessEqual(len(title), 100)
        self.assertTrue(title.endswith("... #Shorts"))

    def test_avoids_duplicate_shorts_suffix(self):
        meta = build_youtube_metadata({"title": "Walking by Faith #shorts"}, "public")
        self.assertEqual(meta["snippet"]["title"], "Walking by Faith #Shorts")
        self.assertEqual(meta["status"]["privacyStatus"], "public")
        self.assertFalse(meta["status"]["selfDeclaredMadeForKids"])
        self.assertEqual(meta["snippet"]["categoryId"], "22")

    def test_embeds_ct_meta_and_source_link(self):
        req = {
            "title": "Grace Sufficient",
            "description": "Short excerpt on grace.",
            "sourceVideoId": "vid_abc123",
            "sourceChannelId": "UC_source_1",
            "sourceChannelName": "CFC India",
            "language": "English",
            "creatorUserId": "user_42",
            "creatorName": "John Doe",
            "clipStartTime": 12.5,
            "clipEndTime": 57.5,
            "cropOffsetX": -0.25,
        }
        meta = build_youtube_metadata(req, "unlisted")
        desc = meta["snippet"]["description"]
        self.assertIn("https://www.youtube.com/watch?v=vid_abc123", desc)

        match = re.search(r"<!--\s*CT_META:\s*(\{.*?\})\s*-->", desc, re.DOTALL)
        self.assertIsNotNone(match)
        parsed = json.loads(match.group(1))
        self.assertEqual(
            parsed,
            {
                "sourceVideoId": "vid_abc123",
                "sourceChannelId": "UC_source_1",
                "sourceChannelName": "CFC India",
                "language": "English",
                "creatorUserId": "user_42",
                "creatorName": "John Doe",
                "startTime": 12.5,
                "endTime": 57.5,
                "cropOffsetX": -0.25,
                "isCustomShort": True,
            },
        )

    def test_long_description_preserves_ct_meta_within_youtube_limit(self):
        meta = build_youtube_metadata(
            {
                "title": "Long Sermon Clip",
                "description": "Word " * 1500,
                "sourceVideoId": "vid_xyz",
            },
            "unlisted",
        )
        desc = meta["snippet"]["description"]
        self.assertLessEqual(len(desc), 5000)
        self.assertRegex(desc, r"<!-- CT_META: \{.*\} -->$")


class TestPermanentFailureClassification(unittest.TestCase):
    def test_classifies_terminal_youtube_errors(self):
        for err in [
            "ERROR: Video unavailable",
            "This video is private",
            "This video has been removed by the uploader",
            "Sign in to confirm your age",
            "Blocked due to copyright claim",
            "Video has been taken down",
        ]:
            self.assertTrue(is_permanent_failure(err), f"Expected permanent: {err}")

    def test_classifies_transient_errors(self):
        for err in [
            "",
            None,
            "HTTP Error 429: Too Many Requests",
            "Connection timed out after 30s",
            "ffmpeg encode failed (exit 1): Broken pipe",
        ]:
            self.assertFalse(is_permanent_failure(err), f"Expected transient: {err}")


class TestConfigAndDbSanitization(unittest.TestCase):
    def test_load_config_defaults_and_overrides(self):
        cfg = load_config({"DATABASE_URL": "postgresql://u:p@db/ct"})
        self.assertEqual(cfg.default_privacy, "unlisted")
        self.assertEqual(cfg.poll_seconds, 15)
        self.assertEqual(cfg.work_dir, Path("/work"))
        self.assertEqual(cfg.daily_quota_units, 10000)
        self.assertEqual(cfg.upload_cost_units, 1600)
        self.assertEqual(cfg.max_attempts, 3)

        custom = load_config({
            "DATABASE_URL": "postgresql://u:p@db/ct",
            "SHORTS_DEFAULT_PRIVACY": "PUBLIC",
            "SHORTS_POLL_SECONDS": "30",
            "SHORTS_WORK_DIR": "/tmp/shorts",
            "BACKEND_INTERNAL_URL": "http://backend:3000/",
            "INTERNAL_WORKER_SECRET": "sec123",
            "SHORTS_DAILY_QUOTA_UNITS": "8000",
            "SHORTS_UPLOAD_COST_UNITS": "1600",
            "SHORTS_MAX_ATTEMPTS": "5",
        })
        self.assertEqual(custom.default_privacy, "public")
        self.assertEqual(custom.poll_seconds, 30)
        self.assertEqual(custom.work_dir, Path("/tmp/shorts"))
        self.assertEqual(custom.backend_internal_url, "http://backend:3000")
        self.assertEqual(custom.internal_worker_secret, "sec123")
        self.assertEqual(custom.daily_quota_units, 8000)
        self.assertEqual(custom.max_attempts, 5)

    def test_sanitize_db_url_strips_prisma_params(self):
        cleaned = sanitize_db_url(
            "postgresql://postgres:postgres@db:5432/christiantube?schema=public&sslmode=require&pgbouncer=true"
        )
        self.assertEqual(
            cleaned,
            "postgresql://postgres:postgres@db:5432/christiantube?sslmode=require",
        )


class TestDatabaseAndErrorHandling(unittest.TestCase):
    def test_recover_stale_jobs_sql(self):
        db, conn, cur = _make_mock_db()
        cur.rowcount = 2
        recovered = db.recover_stale_jobs(3)
        self.assertEqual(recovered, 2)
        sql, params = cur.execute.call_args[0]
        self.assertIn("('PROCESSING', 'UPLOADING')", sql)
        self.assertIn("INTERVAL '30 minutes'", sql)
        self.assertEqual(params, (3, 3))
        conn.commit.assert_called_once()

    def test_claim_next_job_atomic_skip_locked(self):
        db, conn, cur = _make_mock_db()
        cur.description = [
            ("id",), ("sourceVideoId",), ("attempts",), ("status",)
        ]
        cur.fetchone.return_value = ("req-1", "vid-1", 0, "PENDING")

        req = db.claim_next_job()
        self.assertIsNotNone(req)
        self.assertEqual(req["id"], "req-1")
        self.assertEqual(req["status"], "PROCESSING")
        self.assertEqual(req["attempts"], 1)

        select_sql = cur.execute.call_args_list[0][0][0]
        update_sql, update_params = cur.execute.call_args_list[1][0]
        self.assertIn("FOR UPDATE SKIP LOCKED", select_sql)
        self.assertIn("QUOTA_DEFERRED", select_sql)
        self.assertIn("SET status = 'PROCESSING'", update_sql)
        self.assertIn("attempts = COALESCE(attempts, 0) + 1", update_sql)
        self.assertEqual(update_params, ("req-1",))
        conn.commit.assert_called_once()

    def test_check_quota_available_and_defer_for_quota(self):
        db, conn, cur = _make_mock_db()
        cur.fetchone.return_value = None
        allowed, remaining = db.check_quota_available(10000, 1600)
        self.assertTrue(allowed)
        self.assertEqual(remaining, 10000)

        cur.fetchone.return_value = (9000, 10000)
        allowed, remaining = db.check_quota_available(10000, 1600)
        self.assertFalse(allowed)
        self.assertEqual(remaining, 1000)

        cur.reset_mock()
        conn.reset_mock()
        db.defer_for_quota("req-1", "quota full")
        defer_sql, defer_params = cur.execute.call_args[0]
        self.assertIn("QUOTA_DEFERRED", defer_params)
        self.assertIn("INTERVAL '5 hours'", defer_sql)
        conn.commit.assert_called_once()

    def test_transient_failure_exponential_backoff_and_terminal_fail(self):
        db, conn, cur = _make_mock_db()
        status_1 = db.mark_transient_failure("req-1", "network timeout", attempts=1, max_attempts=3)
        self.assertEqual(status_1, "QUOTA_DEFERRED")
        sql1, params1 = cur.execute.call_args[0]
        self.assertIn("status = 'QUOTA_DEFERRED'", sql1)
        self.assertEqual(params1[0], 60)

        cur.reset_mock()
        status_2 = db.mark_transient_failure("req-1", "network timeout", attempts=2, max_attempts=3)
        self.assertEqual(status_2, "QUOTA_DEFERRED")
        self.assertEqual(cur.execute.call_args[0][1][0], 120)

        cur.reset_mock()
        status_3 = db.mark_transient_failure("req-1", "network timeout", attempts=3, max_attempts=3)
        self.assertEqual(status_3, "FAILED")
        sql3, params3 = cur.execute.call_args[0]
        self.assertIn('"status" = %s', sql3)
        self.assertIn("FAILED", params3)

    def test_complete_directly_upserts_video_short_creation_quota_and_request(self):
        db, conn, cur = _make_mock_db()
        # 1) Source Video lookup, 2) User existence lookup
        cur.fetchone.side_effect = [
            ("UC_src", "Source Channel", "https://thumb/ch.jpg", "Sermons", None, None, None, "Tamil"),
            (1,),
        ]
        cfg = Config(database_url="postgresql://x/y")
        req = {
            "id": "req-99",
            "sourceVideoId": "src_vid",
            "userId": "u1",
            "creatorName": "Alice",
            "userEmail": "alice@example.com",
            "clipStartTime": 5.0,
            "clipEndTime": 35.0,
            "cropOffsetX": 0.1,
        }
        metadata = build_youtube_metadata({"title": "Grace", **req}, "unlisted")
        db.complete_directly(req, "yt_short_99", metadata, 30, cfg)

        executed_sql = "\n".join(c[0][0] for c in cur.execute.call_args_list)
        self.assertIn('INSERT INTO "Channel"', executed_sql)
        self.assertIn('INSERT INTO "Video"', executed_sql)
        self.assertIn('INSERT INTO "ShortCreation"', executed_sql)
        self.assertIn('INSERT INTO "DailyQuotaLog"', executed_sql)
        self.assertIn('UPDATE "ShortRequest"', executed_sql)
        self.assertIn('"publishedYoutubeId" = %s', executed_sql)
        # Verify source channel attribution was passed to Video upsert
        video_insert_call = next(
            c for c in cur.execute.call_args_list if 'INSERT INTO "Video"' in c[0][0]
        )
        self.assertIn("UC_src", video_insert_call[0][1])
        self.assertIn("Source Channel", video_insert_call[0][1])
        conn.commit.assert_called_once()


class TestMediaDownloadEncodeAndUpload(unittest.TestCase):
    def test_download_clip_uses_sections_and_cookies_then_falls_back_on_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            cookies_path = tmp_path / "cookies.txt"
            cookies_path.write_text("# Netscape HTTP Cookie File\n", encoding="utf-8")

            calls = []

            def fake_run(cmd, capture_output, text, timeout):
                calls.append(cmd)
                res = MagicMock()
                if "--download-sections" in cmd:
                    res.returncode = 1
                    res.stderr = "ERROR: ffmpeg exited with code 1"
                    res.stdout = ""
                else:
                    (tmp_path / "full.mp4").write_bytes(b"mp4bytes")
                    res.returncode = 0
                    res.stderr = ""
                    res.stdout = ""
                return res

            with patch("subprocess.run", side_effect=fake_run):
                path, is_trimmed = download_clip(
                    "vid123", 10.5, 42.0, tmp_path, cookies_file=str(cookies_path)
                )

            self.assertFalse(is_trimmed)
            self.assertEqual(path.name, "full.mp4")
            self.assertEqual(len(calls), 2)
            self.assertIn("--download-sections", calls[0])
            self.assertIn("*10.500-42.000", calls[0])
            self.assertIn("--cookies", calls[0])
            self.assertIn(str(cookies_path), calls[0])
            self.assertNotIn("--download-sections", calls[1])

    def test_download_clip_does_not_fallback_on_permanent_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            res = MagicMock(returncode=1, stderr="ERROR: Video unavailable", stdout="")
            with patch("subprocess.run", return_value=res) as mock_run:
                with self.assertRaises(PermanentFailureError):
                    download_clip("dead123", 0.0, 20.0, Path(tmp))
                mock_run.assert_called_once()

    def test_encode_clip_runs_ffmpeg_with_expected_flags(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            src = tmp_path / "in.mp4"
            out = tmp_path / "out.mp4"
            src.write_bytes(b"input")

            def fake_ffmpeg(cmd, capture_output, text, timeout):
                out.write_bytes(b"encoded")
                return MagicMock(returncode=0, stderr="", stdout="")

            with patch("subprocess.run", side_effect=fake_ffmpeg) as mock_run:
                encode_clip(src, out, "portrait9x16", 0.25, 15.0, 45.0, is_trimmed=False)

            cmd = mock_run.call_args[0][0]
            self.assertEqual(cmd[0], "ffmpeg")
            self.assertIn("-ss", cmd)
            self.assertLess(cmd.index("-ss"), cmd.index("-i"))
            self.assertIn("libx264", cmd)
            self.assertIn("-movflags", cmd)
            self.assertIn("+faststart", cmd)

    def test_upload_to_youtube_resumable_flow_and_quota_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            mp4 = Path(tmp) / "short.mp4"
            mp4.write_bytes(b"fake_mp4_payload")
            cfg = Config(
                database_url="postgresql://x/y",
                youtube_client_id="cid",
                youtube_client_secret="csec",
                youtube_refresh_token="rtok",
            )
            session = MagicMock()
            token_resp = MagicMock(status_code=200)
            token_resp.json.return_value = {"access_token": "acc_123"}
            init_resp = MagicMock(status_code=200, headers={"Location": "https://upload.youtube/session1"})
            put_resp = MagicMock(status_code=200)
            put_resp.json.return_value = {"id": "yt_short_abc"}

            session.post.side_effect = [token_resp, init_resp]
            session.put.return_value = put_resp

            yt_id = upload_to_youtube(session, mp4, {"snippet": {}, "status": {}}, cfg)
            self.assertEqual(yt_id, "yt_short_abc")
            self.assertEqual(session.post.call_count, 2)
            self.assertEqual(session.put.call_args[0][0], "https://upload.youtube/session1")

            # Quota error 403 raises QuotaExceededError
            quota_resp = MagicMock(
                status_code=403,
                text='{"error":{"errors":[{"reason":"quotaExceeded"}]}}',
            )
            quota_resp.json.return_value = {"error": {"errors": [{"reason": "quotaExceeded"}]}}
            session.post.side_effect = [token_resp, quota_resp]
            with self.assertRaises(QuotaExceededError):
                upload_to_youtube(session, mp4, {"snippet": {}, "status": {}}, cfg)


class TestProcessRequestOrchestration(unittest.TestCase):
    def test_process_request_quota_deferred_skips_download(self):
        db = MagicMock()
        db.check_quota_available.return_value = (False, 200)
        cfg = Config(database_url="postgresql://x/y", work_dir=Path(tempfile.gettempdir()))
        req = {
            "id": "req-quota",
            "sourceVideoId": "vid1",
            "clipStartTime": 0.0,
            "clipEndTime": 30.0,
        }
        with patch("worker.download_clip") as mock_dl:
            status = process_request(db, MagicMock(), cfg, req)
        self.assertEqual(status, "QUOTA_DEFERRED")
        mock_dl.assert_not_called()
        db.defer_for_quota.assert_called_once()

    def test_process_request_internal_webhook_then_direct_fallback_on_http_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            work_dir = Path(tmp)
            db = MagicMock()
            db.check_quota_available.return_value = (True, 10000)
            cfg = Config(
                database_url="postgresql://x/y",
                work_dir=work_dir,
                backend_internal_url="http://backend:3000",
                internal_worker_secret="secret-token",
            )
            session = MagicMock()
            session.post.return_value = MagicMock(status_code=500, text="Internal error")

            req = {
                "id": "req-2",
                "title": "Trust God",
                "sourceVideoId": "vid2",
                "clipStartTime": 10.0,
                "clipEndTime": 40.0,
                "attempts": 1,
            }

            def fake_encode(source_path, output_path, **_kwargs):
                output_path.write_bytes(b"mp4")
                return output_path

            with (
                patch("worker.download_clip", return_value=(work_dir / "src.mp4", True)),
                patch("worker.encode_clip", side_effect=fake_encode),
                patch("worker.upload_to_youtube", return_value="yt_new_2"),
            ):
                status = process_request(db, session, cfg, req)

            self.assertEqual(status, "PUBLISHED")
            session.post.assert_called_once()
            self.assertEqual(
                session.post.call_args[0][0],
                "http://backend:3000/api/shorts/internal/complete",
            )
            self.assertEqual(
                session.post.call_args[1]["headers"]["X-Internal-Secret"],
                "secret-token",
            )
            db.complete_directly.assert_called_once()
            # Ensure temp directory was cleaned up in finally
            self.assertEqual(list(work_dir.glob("short_*")), [])

    def test_process_request_internal_webhook_success_skips_direct_db(self):
        with tempfile.TemporaryDirectory() as tmp:
            work_dir = Path(tmp)
            db = MagicMock()
            db.check_quota_available.return_value = (True, 10000)
            cfg = Config(
                database_url="postgresql://x/y",
                work_dir=work_dir,
                backend_internal_url="http://backend:3000",
                internal_worker_secret="secret-token",
            )
            session = MagicMock()
            session.post.return_value = MagicMock(status_code=200, text='{"ok":true}')

            req = {
                "id": "req-3",
                "title": "Peace",
                "sourceVideoId": "vid3",
                "clipStartTime": 5.0,
                "clipEndTime": 25.0,
                "attempts": 1,
            }

            with (
                patch("worker.download_clip", return_value=(work_dir / "src.mp4", True)),
                patch("worker.encode_clip", return_value=work_dir / "short.mp4"),
                patch("worker.upload_to_youtube", return_value="yt_new_3"),
            ):
                status = process_request(db, session, cfg, req)

            self.assertEqual(status, "PUBLISHED")
            db.complete_directly.assert_not_called()
            self.assertEqual(list(work_dir.glob("short_*")), [])

    def test_process_request_cleans_up_temp_dir_and_classifies_errors(self):
        with tempfile.TemporaryDirectory() as tmp:
            work_dir = Path(tmp)
            db = MagicMock()
            db.check_quota_available.return_value = (True, 10000)
            db.mark_transient_failure.return_value = "QUOTA_DEFERRED"
            cfg = Config(database_url="postgresql://x/y", work_dir=work_dir, max_attempts=3)
            req = {
                "id": "req-err",
                "sourceVideoId": "vid_err",
                "clipStartTime": 0.0,
                "clipEndTime": 30.0,
                "attempts": 1,
            }

            # 1) Transient error
            with patch("worker.download_clip", side_effect=RuntimeError("HTTP 429 Too Many Requests")):
                status = process_request(db, MagicMock(), cfg, req)
            self.assertEqual(status, "QUOTA_DEFERRED")
            db.mark_transient_failure.assert_called_once()
            self.assertEqual(list(work_dir.glob("short_*")), [])

            # 2) Permanent error
            db.reset_mock()
            db.check_quota_available.return_value = (True, 10000)
            with patch("worker.download_clip", side_effect=RuntimeError("This video is private")):
                status = process_request(db, MagicMock(), cfg, req)
            self.assertEqual(status, "FAILED")
            db.mark_permanent_failure.assert_called_once()
            self.assertEqual(list(work_dir.glob("short_*")), [])


if __name__ == "__main__":
    unittest.main()
