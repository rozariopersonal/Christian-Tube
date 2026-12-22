import json
import os
import sys
import tempfile
from pathlib import Path
import unittest
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).parent))

import worker
from worker import (
    audit_dead_audio_tracks,
    resolve_missing_stream_urls,
    slugify,
    map_language,
    is_short_content,
    detect_category,
    extract_speaker,
    detect_languages,
    clean_audiocom_tags,
    norm_title,
    parse_duration_seconds,
    is_permanent_failure,
    is_recent_video,
    should_run_daily_sync,
    sweep_stale_work_dirs,
    sync_with_neon,
    process_video,
    AudioComClient,
    Config,
    Database,
    load_config,
)


def _make_db():
    with patch("psycopg2.connect") as mock_connect:
        conn = MagicMock()
        cur = MagicMock()
        mock_connect.return_value = conn
        conn.cursor.return_value = cur
        conn.autocommit = True
        cur.connection = conn
        conn.encoding = "UTF8"
        db = Database("postgresql://user:pass@host/db?sslmode=require")
        cur.reset_mock()
        return db, cur


def _config_args():
    args = MagicMock()
    args.channels = None
    args.limit = None
    args.redo = False
    args.retry_failed = False
    args.once = False
    args.video_id = None
    args.purge_audiocom = False
    args.sync_now = False
    return args


class TestWorkerCollections(unittest.TestCase):
    def test_detect_languages(self):
        # Bilingual patterns
        self.assertEqual(detect_languages("10. Baptism in Fire by Bro Victor [Tamil-English]", ""), ("Tamil", "English"))
        self.assertEqual(detect_languages("Don't Ever Lose Heart (SPANISH & ENGLISH)", ""), ("Spanish", "English"))
        self.assertEqual(detect_languages("Sunday Service with Hindi Translation", ""), ("Hindi", "English"))

        # Indic script titles with English secondary
        self.assertEqual(detect_languages("பிலிப்பியர் மூன்றாம் பகுதி | Philippians Third Session", ""), ("Tamil", "English"))

        # Pure native script
        self.assertEqual(detect_languages("சகரியா பூணன் செய்தி", ""), ("Tamil", None))

        # Pure English
        self.assertEqual(detect_languages("Devotion to Christ - Zac Poonen", ""), ("English", None))

        # Romanized keyword
        self.assertEqual(detect_languages("Tamil Message by Bro. Vincent", ""), ("Tamil", None))

    def test_extract_speaker(self):
        # Known speakers from title (English)
        self.assertEqual(extract_speaker("Devotion to Christ - Zac Poonen", "", "CFC India"), "Zac Poonen")
        self.assertEqual(extract_speaker("Love and Grace - Charles Banna", "", "CFC India"), "Charles Banna")
        self.assertEqual(extract_speaker("Knowing God | Ian Robson", "", "CFC India"), "Ian Robson")
        self.assertEqual(extract_speaker("Bro. Parisutham - The Body of Christ", "", "CHENNAI CFC"), "Parisutham")

        # Known speakers from title (Tamil)
        self.assertEqual(extract_speaker("இயேசு போதித்த அனைத்தும் | சகோ. சகரியா பூணன்", "", "CHENNAI CFC"), "Zac Poonen")
        self.assertEqual(extract_speaker("மாம்சத்திற்கென்று விதையாதிருப்போம் | சகோ. செல்லையா", "", "CHENNAI CFC"), "Chellaiah")

        # Known speakers from description
        self.assertEqual(extract_speaker("Sunday Sermon", "Preached by Bro. Sam Varghese at Chennai", "CHENNAI CFC"), "Sam Varghese")

        # Heuristic unknown person names
        self.assertEqual(extract_speaker("Special Message | Bro. Arthur Pink", "", "CFC India"), "Arthur Pink")
        self.assertEqual(extract_speaker("General Meeting", "Sharing by Bro. John Wesley during Sunday Service", "CFC Thanjavur"), "John Wesley")

        # Fallback to default speaker when no person name detected
        self.assertEqual(extract_speaker("Sunday Service Live Stream", "Praise and worship", "CFC Thanjavur"), "CFC Thanjavur")

    def test_detect_category(self):
        self.assertEqual(detect_category("CFC Songs & Hymns"), "Songs")
        self.assertEqual(detect_category("Tamil Padalgal"), "Songs")
        self.assertEqual(detect_category("மாசில்லா வாலிபம் Maasilla Valibam"), "Songs")
        self.assertEqual(detect_category("CFC India - Zac Poonen"), "YouTube")
        self.assertEqual(detect_category("CHENNAI CFC"), "YouTube")

    def test_is_short_content(self):
        # By duration
        self.assertTrue(is_short_content("Regular Title", "desc", duration=45, width=1920, height=1080))
        self.assertTrue(is_short_content("Regular Title", "desc", duration=60, width=1920, height=1080))
        self.assertFalse(is_short_content("Full Sermon", "desc", duration=1800, width=1920, height=1080))

        # By aspect ratio (vertical)
        self.assertTrue(is_short_content("Vertical Video", "desc", duration=120, width=1080, height=1920))

        # By hashtag
        self.assertTrue(is_short_content("Great message #shorts", "desc", duration=120, width=1920, height=1080))
        self.assertTrue(is_short_content("Great message", "Check this out #short", duration=120, width=1920, height=1080))
        self.assertFalse(is_short_content("Shortest Path in Grace", "Full description", duration=3600, width=1920, height=1080))

        # Song channels: bypass short duration check if horizontal
        self.assertFalse(is_short_content("Altogether lovely", "Hymn", duration=84, width=1920, height=1080, is_song_channel=True))
        self.assertFalse(is_short_content("King of kings, Majesty", "Song", duration=45, width=1920, height=1080, is_song_channel=True))
        # Song channels: still catch vertical or explicit #shorts
        self.assertTrue(is_short_content("Song clip #shorts", "Hymn", duration=45, width=1920, height=1080, is_song_channel=True))
        self.assertTrue(is_short_content("Song clip", "Hymn", duration=45, width=1080, height=1920, is_song_channel=True))

    def test_slugify(self):
        self.assertEqual(slugify("Zac Poonen Sermons"), "zac_poonen_sermons")
        self.assertEqual(slugify("English Channel (Live!)"), "english_channel_live")
        self.assertEqual(slugify("  ***Special---Talks***  "), "special_talks")
        self.assertEqual(slugify(""), "misc")

    def test_map_language(self):
        self.assertEqual(map_language("en"), "English")
        self.assertEqual(map_language("fr"), "French")
        self.assertEqual(map_language("ta"), "Tamil")
        self.assertEqual(map_language(None), "English")
        self.assertEqual(map_language("italian"), "Italian")

    def test_norm_title(self):
        self.assertEqual(norm_title("  My Sermon (v12345)  "), "my sermon")
        self.assertEqual(norm_title("My Sermon [720p]"), "my sermon")
        self.assertEqual(norm_title(None), "")
        self.assertEqual(norm_title("Grace and Truth"), "grace and truth")

    def test_clean_audiocom_tags(self):
        # Long YouTube tags are truncated to the Audio.com 40-char limit.
        self.assertEqual(
            clean_audiocom_tags([
                "zac poonen cfc Christian Fellowship Church Church Fellowship Christian Zac Poonen",
                "  ",
                "sermon",
            ]),
            [
                "zac poonen cfc Christian Fellowship Chur",
                "sermon",
            ],
        )
        # Deduplicates and caps at the limit.
        self.assertEqual(
            clean_audiocom_tags(["a", "a", "b", "c", "d", "e", "f"]),
            ["a", "b", "c", "d", "e"],
        )
        self.assertEqual(clean_audiocom_tags([]), [])
        self.assertEqual(clean_audiocom_tags(None), [])

    def test_audiocom_collection_resolution(self):
        client = AudioComClient("test_token")

        # Test finding existing collection
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = [
            {"id": "12345", "title": "Zac Poonen Sermons"},
            {"id": "67890", "title": "Another Channel"},
        ]
        client._requests.get = MagicMock(return_value=mock_resp)

        cid = client.get_or_create_collection("Zac Poonen Sermons")
        self.assertEqual(cid, "12345")
        # Should be cached
        self.assertIn("zac poonen sermons", client._collection_cache)

        # Test creating new collection
        create_resp = MagicMock()
        create_resp.status_code = 201
        create_resp.json.return_value = {"id": "99999", "title": "Brand New Channel"}
        client._requests.post = MagicMock(return_value=create_resp)

        new_cid = client.get_or_create_collection("Brand New Channel")
        self.assertEqual(new_cid, "99999")
        client._requests.post.assert_called_once()

    def test_audiocom_add_to_collection(self):
        client = AudioComClient("test_token")
        mock_resp = MagicMock()
        mock_resp.status_code = 204
        client._requests.post = MagicMock(return_value=mock_resp)

        client.add_to_collection("12345", "audio_999")
        client._requests.post.assert_called_once_with(
            "https://api.audio.com/v1/collection/item/add?id=12345",
            headers=client.headers,
            json={"audio": "audio_999"},
            timeout=20,
        )

    def test_upload_audio_sends_metadata_at_create(self):
        client = AudioComClient("test_token")
        tmp = tempfile.NamedTemporaryFile(suffix=".mp3", delete=False)
        tmp.close()
        try:
            create_resp = MagicMock()
            create_resp.status_code = 201
            create_resp.json.return_value = {
                "url": "https://presigned/put",
                "success": "https://api.audio.com/v1/audio/upload/success?id=1&token=t",
                "audio": {"id": "1876", "title": "My Title"},
            }
            ok = MagicMock(status_code=204)
            client.find_existing_title_ids = MagicMock(return_value=[])
            client._resolve_stream_url = MagicMock(return_value="https://stream/1")
            client._requests.post = MagicMock(side_effect=[create_resp, ok])
            client._requests.put = MagicMock(return_value=ok)

            url, stream = client.upload_audio(
                Path(tmp.name),
                {"title": "My Title", "description": "Big desc", "tags": ["a", "b"]},
            )

            create_call = client._requests.post.call_args_list[0]
            create_payload = create_call.kwargs["json"]
            self.assertEqual(create_payload["title"], "My Title")
            self.assertEqual(create_payload["description"], "Big desc")
            self.assertEqual(create_payload["tags"], ["a", "b"])
            self.assertIs(create_payload["is_listed"], True)
            self.assertEqual(create_payload["category"], "podcast")
            # No metadata PUT attempt to /v1/audio/{id} (missing route)
            for call in client._requests.put.call_args_list:
                self.assertNotIn("api.audio.com/v1/audio/", call[0][0])
            self.assertIn("1876", url)
            self.assertIsNone(stream)
            client._resolve_stream_url.assert_not_called()
        finally:
            os.unlink(tmp.name)

    def test_upload_audio_reuses_unreferenced_title_match(self):
        client = AudioComClient("test_token")
        tmp = tempfile.NamedTemporaryFile(suffix=".mp3", delete=False)
        tmp.close()
        try:
            client.find_existing_title_ids = MagicMock(return_value=["5555"])
            client.is_audio_live = MagicMock(return_value=True)
            client._resolve_stream_url = MagicMock(return_value="https://stream/5555")
            client._requests = MagicMock()

            url, stream = client.upload_audio(
                Path(tmp.name),
                {"title": "Grace and Truth"},
                referenced_ids={"1111"},
            )
            self.assertEqual(url, "https://audio.com/5555")
            self.assertIsNone(stream)
            client._resolve_stream_url.assert_not_called()
            client._requests.post.assert_not_called()
        finally:
            os.unlink(tmp.name)

    def test_upload_audio_skips_referenced_title_match(self):
        client = AudioComClient("test_token")
        tmp = tempfile.NamedTemporaryFile(suffix=".mp3", delete=False)
        tmp.close()
        try:
            # 5555 is in referenced_ids -> cannot be reused, so a fresh upload happens.
            client.find_existing_title_ids = MagicMock(return_value=["5555"])
            client.is_audio_live = MagicMock(return_value=True)
            client._resolve_stream_url = MagicMock(return_value="https://stream/6666")
            client._requests = MagicMock()

            create_resp = MagicMock()
            create_resp.status_code = 201
            create_resp.json.return_value = {
                "url": "https://presigned/put",
                "success": "https://api.audio.com/v1/audio/upload/success?id=1&token=t",
                "audio": {"id": "6666", "title": "Grace and Truth"},
            }
            ok = MagicMock(status_code=204)
            client._requests.post = MagicMock(side_effect=[create_resp, ok])
            client._requests.put = MagicMock(return_value=ok)

            url, stream = client.upload_audio(
                Path(tmp.name),
                {"title": "Grace and Truth"},
                referenced_ids={"5555"},
            )
            self.assertEqual(url, "https://audio.com/6666")
            self.assertIsNone(stream)
            client._resolve_stream_url.assert_not_called()
        finally:
            os.unlink(tmp.name)


class TestAudioCatalogDb(unittest.TestCase):
    """DB-authors the audio catalog directly in PostgreSQL (no releases repo)."""

    def test_find_audio_track_returns_audio_url(self):
        db, cur = _make_db()
        cur.fetchone.return_value = ("https://audio.com/123",)
        res = db.find_audio_track("series_id", "vid1")
        self.assertEqual(res, {"audioUrl": "https://audio.com/123"})

    def test_find_audio_track_missing(self):
        db, cur = _make_db()
        cur.fetchone.return_value = None
        self.assertIsNone(db.find_audio_track("series_id", "vid1"))

    def test_audio_id_referenced(self):
        db, cur = _make_db()
        cur.fetchone.return_value = (1,)
        self.assertTrue(db.audio_id_referenced("1876636242"))
        sql, params = cur.execute.call_args[0]
        self.assertIn("%audio.com/1876636242%", params[0])

    def test_audio_id_referenced_empty(self):
        db, _ = _make_db()
        self.assertFalse(db.audio_id_referenced(""))
        self.assertFalse(db.audio_id_referenced(None))

    def test_referenced_audio_ids_extracts_digits(self):
        db, cur = _make_db()
        cur.fetchall.return_value = [
            ("https://audio.com/123",),
            ("https://audio.com/abc456",),
        ]
        self.assertEqual(db.referenced_audio_ids(), {"123", "456"})

    def test_delete_audio_track_updates_series_counts(self):
        db, cur = _make_db()
        cur.rowcount = 1
        self.assertTrue(db.delete_audio_track("series_id", "vid1"))

    def test_upsert_audio_series_and_track_registers_rows(self):
        db, cur = _make_db()
        db.upsert_audio_series_and_track(
            series_id="cfc_india",
            series_title="CFC India",
            series_description="Audio sermons from CFC India",
            series_speaker="Zac Poonen",
            series_category="YouTube",
            series_language="English",
            cover_url="https://img/thumb",
            channel_id="UC_1",
            published_at="2026-09-11T00:00:00Z",
            track={
                "id": "vid123",
                "title": "Grace and Truth",
                "speaker": "Zac Poonen",
                "youtubeVideoId": "vid123",
                "thumbnailUrl": "https://img/thumb",
                "publishedAt": "2026-09-11T00:00:00Z",
                "durationSeconds": 1800,
                "audioUrl": "https://audio.com/123",
                "streamUrl": "https://stream/123",
            },
        )
        # series upsert + track lookup/upsert + tombstone clear + series recount
        self.assertGreaterEqual(cur.execute.call_count, 4)
        inserts = [c[0][0] for c in cur.execute.call_args_list]
        self.assertTrue(any('INSERT INTO "AudioSeries"' in s for s in inserts))
        self.assertTrue(any('INSERT INTO "AudioTrack"' in s for s in inserts))


class TestDailyRetryPolicy(unittest.TestCase):
    """Per-day retry budget: failed videos retried daily until one passes,
    permanent failures marked 'dead' so they are never retried."""

    def test_mark_failed_transient_keeps_failed_status(self):
        db, cur = _make_db()
        db.mark_failed("vid1", "yt-dlp extraction failed: too many requests")
        sql, params = cur.execute.call_args[0]
        self.assertIn("VideoPipelineStatus", sql)
        self.assertEqual(params[1], "failed")
        self.assertEqual(params[2], "yt-dlp extraction failed: too many requests")
        self.assertEqual(params[0], "vid1")

    def test_mark_failed_permanent_sets_dead_status(self):
        db, cur = _make_db()
        db.mark_failed("vid1", "ERROR: This video is not available", permanent=True)
        sql, params = cur.execute.call_args[0]
        self.assertIn("VideoPipelineStatus", sql)
        self.assertEqual(params[1], "dead")

    def test_mark_failed_increments_retry_count(self):
        db, cur = _make_db()
        db.mark_failed("vid1", "desc")
        sql, params = cur.execute.call_args[0]
        self.assertIn("retryCount", sql)
        self.assertIn('"VideoPipelineStatus"."ingest"->>\'retryCount\'', sql)

    def test_mark_completed_resets_retry_state(self):
        db, cur = _make_db()
        db.mark_completed("vid1", "https://audio.com/123")
        first_sql, first_params = cur.execute.call_args_list[0][0]
        second_sql, second_params = cur.execute.call_args_list[1][0]
        self.assertIn('UPDATE "Video" SET "audioUrl"', first_sql)
        self.assertEqual(first_params[0], "https://audio.com/123")
        self.assertIn('INSERT INTO "VideoPipelineStatus"', second_sql)
        payload = json.loads(second_params[1])
        self.assertEqual(payload["status"], "completed")
        self.assertEqual(payload["retryCount"], 0)
        self.assertIsNone(payload["lastRetryAt"])

    def test_batch_mark_completed_resets_retry_state(self):
        db, cur = _make_db()
        captured = []
        def fake_execute_values(cursor, sql, argslist, template=None, page_size=100, fetch=False):
            captured.append((sql, argslist))
        with patch("psycopg2.extras.execute_values", side_effect=fake_execute_values):
            db.batch_mark_completed([("vid1", "https://audio.com/1"), ("vid2", "https://audio.com/2")])
        video_update_sql, video_args = captured[0]
        status_sql, status_args = captured[1]
        self.assertIn('UPDATE "Video" AS v', video_update_sql)
        self.assertIn("SET \"audioUrl\"=data.audio_url", video_update_sql)
        self.assertIn("FROM (VALUES %s)", video_update_sql)
        self.assertEqual(video_args, [("vid1", "https://audio.com/1"), ("vid2", "https://audio.com/2")])
        self.assertIn('INSERT INTO "VideoPipelineStatus"', status_sql)
        self.assertEqual(status_args[0][0], "vid1")
        payload = json.loads(status_args[0][1])
        self.assertEqual(payload["status"], "completed")
        self.assertEqual(payload["retryCount"], 0)
        self.assertIsNone(payload["lastRetryAt"])

    def test_is_permanent_failure_classifies_terminal_errors(self):
        terminal = [
            "ERROR: This video is not available",
            "ERROR: This video has been removed by the uploader",
            "Video unavailable",
            "This video is private",
            "Sign in to confirm your age",
            "This video is not available in your country",
            "UNSUPPORTED URL: https://youtu.be/xyz",
            "This video does not exist",
            "Copyright claim: video taken down",
        ]
        for err in terminal:
            self.assertTrue(is_permanent_failure(err), f"expected terminal: {err}")

    def test_is_permanent_failure_keeps_transient_errors(self):
        transient = [
            "yt-dlp extraction failed: too many requests",
            "HTTP Error 403: Forbidden",
            "Audio.com create failed: 500 Internal Server Error",
            "Timed out after 30s",
            "No eligible videos found",
        ]
        for err in transient:
            self.assertFalse(is_permanent_failure(err), f"expected transient: {err}")

    def test_is_permanent_failure_handles_empty(self):
        self.assertFalse(is_permanent_failure(None))
        self.assertFalse(is_permanent_failure(""))
        self.assertFalse(is_permanent_failure("   "))


class TestProcessVideo(unittest.TestCase):
    """process_video: title-match first, no download when an orphan matches."""

    def test_title_match_registers_without_download(self):
        db = MagicMock(spec=Database)
        audiocom = MagicMock(spec=AudioComClient)
        cfg = Config(
            database_url="x",
            audio_com_token="x",
            work_dir=Path("."),
        )
        row = ("vid1", "Grace and Truth", "CFC India", "2026-09-11T00:00:00Z",
               "desc", "en", "UC_1", "30:00", "https://img/thumb")

        db.find_audio_track.return_value = None
        db.find_audio_track_by_video.return_value = None
        db.referenced_audio_ids.return_value = {"1111"}
        audiocom.find_existing_title_ids.return_value = ["5555"]
        audiocom.is_audio_live.return_value = True
        audiocom._resolve_stream_url.return_value = "https://stream/5555"

        with patch("worker.extract_audio") as mock_extract:
            res = process_video(db, audiocom, cfg, row)

        self.assertEqual(res, ("vid1", "https://audio.com/5555"))
        mock_extract.assert_not_called()
        db.upsert_audio_series_and_track.assert_called_once()

    def test_permanent_error_marks_dead(self):
        db = MagicMock(spec=Database)
        audiocom = MagicMock(spec=AudioComClient)
        cfg = Config(
            database_url="x",
            audio_com_token="x",
            work_dir=Path("."),
        )
        row = ("vid1", "Grace", "CFC India", "2026-09-11T00:00:00Z",
               "", "en", "UC_1", "30:00", None)

        db.find_audio_track.return_value = None
        db.find_audio_track_by_video.return_value = None
        db.referenced_audio_ids.return_value = set()
        audiocom.find_existing_title_ids.return_value = []

        with patch("worker.extract_audio", side_effect=RuntimeError("ERROR: This video is not available")):
            res = process_video(db, audiocom, cfg, row)

        self.assertIsNone(res)
        db.mark_failed.assert_called_once_with("vid1", "ERROR: This video is not available", permanent=True)


class TestFetchEligiblePriority(unittest.TestCase):
    """Channel-priority ordering in the eligible-videos query."""

    def test_priority_order_clause_included(self):
        db, cur = _make_db()
        cfg = Config(
            database_url="x",
            audio_com_token="x",
            work_dir=Path("."),
            priority_channel_ids=["UCpZG4Vl2tqg5cIfGMocI2Ag"],
        )
        db.fetch_eligible_videos(cfg)
        sql = cur.execute.call_args[0][0]
        self.assertIn('LOWER(c."name") LIKE ANY(%s::text[]) THEN 0 ELSE 1 END', sql)
        self.assertIn('v."channelId" = ANY(%s::text[]) THEN 0 ELSE 1 END', sql)
        params = cur.execute.call_args[0][1]
        self.assertIn("%daily devotion%", params[3])
        self.assertIn("%river of life%", params[4])
        self.assertIn(["UCpZG4Vl2tqg5cIfGMocI2Ag"], params)
        # The daily devotion tier sorts before the rest of the named channels.
        self.assertLess(
            sql.index('CASE WHEN LOWER(c."name") LIKE ANY'),
            sql.index("INTERVAL '7 days'"),
        )

    def test_language_tier_and_video_count_ordering(self):
        db, cur = _make_db()
        cfg = Config(
            database_url="x",
            audio_com_token="x",
            work_dir=Path("."),
        )
        db.fetch_eligible_videos(cfg)
        sql = cur.execute.call_args[0][0]
        self.assertIn('CASE c.language', sql)
        self.assertIn("WHEN 'Tamil' THEN 0", sql)
        self.assertIn("WHEN 'English' THEN 1", sql)
        self.assertIn('COALESCE(vc.video_count, 0) DESC', sql)
        self.assertIn('LEFT JOIN (', sql)
        # Shorts are eligible: no type restriction and no #short filters.
        self.assertNotIn("v.type = 'VIDEO'", sql)
        self.assertNotIn('#short', sql)

    def test_priority_order_clause_uses_default_channel_groups(self):
        db, cur = _make_db()
        cfg = Config(
            database_url="x",
            audio_com_token="x",
            work_dir=Path("."),
        )
        db.fetch_eligible_videos(cfg)
        sql = cur.execute.call_args[0][0]
        self.assertIn("ANY(%s::text[])", sql)
        self.assertEqual(cur.execute.call_args[0][1][3], [
            "%daily devotion%", "%daily devotions%", "%daily devotional%",
        ])

    def test_tokens_substituted_from_sql_file(self):
        db, cur = _make_db()
        cfg = Config(
            database_url="x",
            audio_com_token="x",
            work_dir=Path("."),
            priority_channel_ids=["UCpZG4Vl2tqg5cIfGMocI2Ag"],
        )
        db.fetch_eligible_videos(cfg)
        sql = cur.execute.call_args[0][0]
        for token in ["{status_ph}", "{retry_clause}", "{channel_clause}", "{priority_clause}"]:
            self.assertNotIn(token, sql)
        # LIMIT stays as a psycopg2 %s parameter.
        self.assertIn("LIMIT %s", sql)

    def test_retry_clause_gate_included(self):
        db, cur = _make_db()
        cfg = Config(
            database_url="x",
            audio_com_token="x",
            work_dir=Path("."),
        )
        db.fetch_eligible_videos(cfg)
        sql = cur.execute.call_args[0][0]
        # Failed videos retry when last attempt was a previous day or budget left.
        self.assertIn("s.ingest->>'lastRetryAt'", sql)
        self.assertIn("s.ingest->>'status'", sql)
        self.assertIn("s.ingest->>'retryCount'", sql)

    def test_eligible_sql_env_override(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        custom = Path(directory.name) / "custom_eligible.sql"
        custom.write_text(
            'SELECT 1 FROM "Video" WHERE y = %s AND z = %s LIMIT %s',
            encoding="utf-8",
        )
        try:
            with patch.dict(os.environ, {"ELIGIBLE_SQL_PATH": str(custom.resolve())}):
                db, cur = _make_db()
                cfg = Config(
                    database_url="x",
                    audio_com_token="x",
                    work_dir=Path("."),
                )
                db.fetch_eligible_videos(cfg)
                sql = cur.execute.call_args[0][0]
                self.assertIn("SELECT 1 FROM", sql)
                self.assertNotIn("CASE c.language", sql)
        finally:
            custom.unlink(missing_ok=True)

    def test_marker_guard_catches_bad_sql(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        custom = Path(directory.name) / "custom_eligible.sql"
        custom.write_text(
            "SELECT 1 FROM \"Video\" WHERE x = %s AND y = %s AND z = %s LIMIT %s",
            encoding="utf-8",
        )
        try:
            with patch.dict(os.environ, {"ELIGIBLE_SQL_PATH": str(custom.resolve())}):
                db, cur = _make_db()
                cfg = Config(
                    database_url="x",
                    audio_com_token="x",
                    work_dir=Path("."),
                )
                with self.assertRaisesRegex(RuntimeError, "parameter marker"):
                    db.fetch_eligible_videos(cfg)
        finally:
            custom.unlink(missing_ok=True)

    def test_load_config_parses_priority_ids(self):
        args = MagicMock()
        args.channels = None
        args.limit = None
        args.redo = False
        args.retry_failed = False
        args.once = False
        args.video_id = None
        args.purge_audiocom = False
        with patch(
            "os.environ",
            {
                "LOCAL_DATABASE_URL": "postgresql://postgres:postgres@db:5432/christiantube",
                "DATABASE_URL": "postgresql://user:pass@neon/db",
                "AUDIO_COM_TOKEN": "aud",
                "NEON_PUSH_BATCH_SIZE": "5",
                "PRIORITY_CHANNEL_IDS": "UCpZG4Vl2tqg5cIfGMocI2Ag,UC_OTHER",
            },
        ):
            cfg = load_config(args)
        self.assertEqual(
            cfg.priority_channel_ids,
            ["UCpZG4Vl2tqg5cIfGMocI2Ag", "UC_OTHER"],
        )
        self.assertEqual(cfg.neon_push_batch_size, 100)


class TestStreamUrlBackfill(unittest.TestCase):
    def test_candidate_query_scopes_completed_audiocom_tracks_and_retry_age(self):
        db, cur = _make_db()
        db.fetch_missing_stream_url_tracks(limit=25, retry_after_seconds=900)
        sql, params = cur.execute.call_args.args
        self.assertNotIn("processedBy' IN ('desktop', 'mobile')", sql)
        self.assertIn("t.\"audioUrl\" LIKE 'https://audio.com/%%'", sql)
        self.assertIn("status' = 'completed'", sql)
        self.assertIn('"streamUrl" IS NULL OR BTRIM(t."streamUrl")', sql)
        self.assertIn("INTERVAL '1 second'", sql)
        self.assertEqual(params, (900, 25))

    def test_recorded_stream_urls_are_batched_guarded_and_mark_only_resolved_videos(self):
        db, cur = _make_db()
        with patch("psycopg2.extras.execute_values", return_value=[("track1",), ("track2",)]) as execute, patch.object(db, "mark_dirty") as mark_dirty:
            updated = db.record_stream_url_attempts([
                ("track1", "video1", "https://cdn/1.mp3"),
                ("track2", "video2", None),
                ("track3", "video3", "https://cdn/3.mp3"),
            ])
        self.assertEqual(updated, {"track1", "track2"})
        sql, values = execute.call_args.args[1:3]
        self.assertIn('"streamUrl" IS NULL OR BTRIM', sql)
        self.assertEqual(len(values), 3)
        self.assertEqual(execute.call_args.kwargs["page_size"], 100)
        mark_dirty.assert_called_once_with("video1")

    def test_empty_stream_attempts_do_not_write(self):
        db, _ = _make_db()
        with patch("psycopg2.extras.execute_values") as execute:
            self.assertEqual(db.record_stream_url_attempts([]), set())
        execute.assert_not_called()


class TestDualDbAndSync(unittest.TestCase):
    def test_eligible_sql_has_7day_rescue_and_oldest_first(self):
        db, cur = _make_db()
        cfg = Config(database_url="x", audio_com_token="x", work_dir=Path("."))
        db.fetch_eligible_videos(cfg)
        sql = cur.execute.call_args[0][0]
        self.assertIn("INTERVAL '7 days'", sql)
        self.assertIn('v."publishedAt" ASC', sql)
        self.assertNotIn('v."publishedAt" DESC', sql)

    def test_is_recent_video(self):
        import datetime
        now = datetime.datetime(2026, 11, 27, 12, 0, tzinfo=datetime.timezone.utc)
        self.assertTrue(is_recent_video("2026-11-25T10:00:00Z", days=7, now=now))
        self.assertFalse(is_recent_video("2026-11-10T10:00:00Z", days=7, now=now))
        self.assertFalse(is_recent_video(None, days=7, now=now))

    def test_should_run_daily_sync_intermittent_pc(self):
        import datetime
        tz = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
        # Never synced -> True
        self.assertTrue(should_run_daily_sync(None))
        # Already synced today at 12:05 IST -> False at 20:00 IST
        synced_today = datetime.datetime(2026, 11, 27, 12, 5, tzinfo=tz)
        evening_today = datetime.datetime(2026, 11, 27, 20, 0, tzinfo=tz)
        self.assertFalse(should_run_daily_sync(synced_today, 12, 0, "Asia/Kolkata", now=evening_today))
        # Synced yesterday at 12:05 IST, PC boots today at 20:00 IST (missed noon) -> True
        synced_yesterday = datetime.datetime(2026, 11, 26, 12, 5, tzinfo=tz)
        self.assertTrue(should_run_daily_sync(synced_yesterday, 12, 0, "Asia/Kolkata", now=evening_today))
        # Synced 2 days ago, PC boots at 09:00 IST (before noon, >24h elapsed) -> True
        synced_two_days_ago = datetime.datetime(2026, 11, 25, 20, 0, tzinfo=tz)
        morning_today = datetime.datetime(2026, 11, 27, 9, 0, tzinfo=tz)
        self.assertTrue(should_run_daily_sync(synced_two_days_ago, 12, 0, "Asia/Kolkata", now=morning_today))
        # Synced yesterday at 20:00 IST, now 09:00 IST (<24h and before noon) -> False
        synced_last_night = datetime.datetime(2026, 11, 26, 20, 0, tzinfo=tz)
        self.assertFalse(should_run_daily_sync(synced_last_night, 12, 0, "Asia/Kolkata", now=morning_today))

    def test_sweep_stale_work_dirs(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "proc_old1").mkdir()
            (root / "proc_old1" / "a.mp3").write_bytes(b"123")
            (root / "keep_me").mkdir()
            removed = sweep_stale_work_dirs(root)
            self.assertEqual(removed, 1)
            self.assertFalse((root / "proc_old1").exists())
            self.assertTrue((root / "keep_me").exists())

    def test_load_config_dual_db_mode(self):
        args = MagicMock()
        args.channels = None
        args.limit = None
        args.redo = False
        args.retry_failed = False
        args.once = False
        args.video_id = None
        args.purge_audiocom = False
        args.sync_now = False
        with patch(
            "os.environ",
            {
                "LOCAL_DATABASE_URL": "postgresql://postgres:postgres@db:5432/christiantube",
                "DATABASE_URL": "postgresql://neon_user:pass@neon/db",
                "AUDIO_COM_TOKEN": "aud",
                "VIDEO_PACE_SECONDS": "45",
                "DAILY_PROCESS_CAP": "1",  # Legacy setting is ignored; processing is uncapped.
                "NEON_PUSH_BATCH_SIZE": "100",
            },
        ):
            cfg = load_config(args)
        self.assertEqual(cfg.database_url, "postgresql://postgres:postgres@db:5432/christiantube")
        self.assertEqual(cfg.neon_database_url, "postgresql://neon_user:pass@neon/db")
        self.assertEqual(cfg.video_pace_seconds, 45)
        self.assertFalse(hasattr(cfg, "daily_process_cap"))
        self.assertEqual(cfg.neon_push_batch_size, 100)

    def test_load_config_rejects_single_db_mode(self):
        with patch(
            "os.environ",
            {
                "LOCAL_DATABASE_URL": "",
                "NEON_DATABASE_URL": "",
                "DATABASE_URL": "postgresql://user:pass@neon/db",
                "AUDIO_COM_TOKEN": "aud",
            },
        ):
            with self.assertRaises(SystemExit):
                load_config(_config_args())

    def test_load_config_rejects_missing_neon_url(self):
        with patch(
            "os.environ",
            {
                "LOCAL_DATABASE_URL": "postgresql://postgres:postgres@db:5432/christiantube",
                "NEON_DATABASE_URL": "",
                "DATABASE_URL": "",
                "AUDIO_COM_TOKEN": "aud",
            },
        ):
            with self.assertRaises(SystemExit):
                load_config(_config_args())

    def test_load_config_rejects_same_local_and_neon_url(self):
        url = "postgresql://postgres:postgres@db:5432/christiantube"
        with patch(
            "os.environ",
            {
                "LOCAL_DATABASE_URL": url,
                "DATABASE_URL": url,
                "AUDIO_COM_TOKEN": "aud",
            },
        ):
            with self.assertRaises(SystemExit):
                load_config(_config_args())

    def test_neon_push_coalesces_null_pipeline_ingest(self):
        import worker

        local_db, cur = _make_db()
        cur.fetchall.side_effect = [
            [],
            [("vid1", "VIDEO", "https://audio.com/1")],
            [],
            [],
            [("vid1", "[00:00 00:05] Sermon text.", "parakeet", 2, 3, 1, 5.0, None, None)],
            [("vid1", "{}", "{}")],
        ]
        neon_db, _ = _make_db()
        cfg = Config(
            database_url="local",
            neon_database_url="neon",
            audio_com_token="x",
            work_dir=Path("."),
            neon_push_batch_size=1,
        )
        captured = []

        def capture(cursor, sql, argslist, template=None, page_size=100, fetch=False):
            captured.append((cursor, sql, argslist))

        with (
            patch.object(worker, "Database", return_value=neon_db),
            patch("psycopg2.extras.execute_values", side_effect=capture),
            patch.object(worker, "invalidate_upstash_cache"),
        ):
            sync_with_neon(local_db, "neon://db", cfg, rescue_video_ids=["vid1"])

        select_sqls = [call[0][0] for call in cur.execute.call_args_list]
        self.assertTrue(
            any('COALESCE("ingest", \'{}\'::jsonb)::text' in sql for sql in select_sqls)
        )
        status_inserts = [sql for _, sql, _ in captured if 'INSERT INTO "VideoPipelineStatus"' in sql]
        self.assertEqual(len(status_inserts), 1)
        self.assertIn("COALESCE(data.ingest::jsonb, '{}'::jsonb)", status_inserts[0])
        transcript_inserts = [sql for _, sql, _ in captured if 'INSERT INTO "Transcription"' in sql]
        self.assertEqual(len(transcript_inserts), 1)
        self.assertIn('ON CONFLICT ("videoId") DO UPDATE SET', transcript_inserts[0])
        self.assertTrue(
            any('"transcription", "updatedAt"' in sql for sql in status_inserts)
        )

    def test_neon_rescue_push_waits_for_hundred_dirty_videos(self):
        import worker

        local_db, cur = _make_db()
        neon_db, _ = _make_db()
        cfg = Config(
            database_url="local",
            neon_database_url="neon",
            audio_com_token="x",
            work_dir=Path("."),
            neon_push_batch_size=100,
        )
        with patch.object(worker, "Database", return_value=neon_db) as make_neon_db:
            result = sync_with_neon(local_db, "neon://db", cfg, rescue_video_ids=["vid1"])

        self.assertEqual(result["pushed"], 0)
        self.assertFalse(any('UPDATE "Video"' in call.args[0] for call in cur.execute.call_args_list))
        make_neon_db.assert_not_called()

    def test_neon_pull_coalesces_null_pipeline_ingest(self):
        import datetime
        import worker

        local_db, cur = _make_db()
        cur.fetchall.return_value = []
        cur.fetchone.return_value = None
        neon_db, neon_cur = _make_db()
        neon_cur.fetchone.return_value = (datetime.datetime.now(datetime.timezone.utc),)
        neon_cur.fetchall.side_effect = [[], [], [], [], [], [("vid2", None)]]
        cfg = Config(
            database_url="local",
            neon_database_url="neon",
            audio_com_token="x",
            work_dir=Path("."),
        )
        captured = []

        def capture(cursor, sql, argslist, template=None, page_size=100, fetch=False):
            captured.append((cursor, sql, argslist))

        with (
            patch.object(worker, "Database", return_value=neon_db),
            patch("psycopg2.extras.execute_values", side_effect=capture),
            patch.object(worker, "write_desktop_sync_telemetry"),
        ):
            sync_with_neon(local_db, "neon://db", cfg)

        select_sqls = [call[0][0] for call in neon_cur.execute.call_args_list]
        self.assertTrue(
            any('COALESCE("ingest", \'{}\'::jsonb)::text' in sql for sql in select_sqls)
        )
        status_inserts = [sql for _, sql, _ in captured if 'INSERT INTO "VideoPipelineStatus"' in sql]
        self.assertEqual(len(status_inserts), 1)
        self.assertIn("COALESCE(data.ingest::jsonb, '{}'::jsonb)", status_inserts[0])

    def test_audiocom_401_retries_with_redis_token(self):
        client = AudioComClient("old_token")
        tmp = tempfile.NamedTemporaryFile(suffix=".mp3", delete=False)
        tmp.write(b"fake_mp3")
        tmp.close()
        try:
            resp_401 = MagicMock(status_code=401, text="Unauthorized")
            resp_201 = MagicMock(status_code=201)
            resp_201.json.return_value = {"url": "https://upload/1", "audio": {"id": "777"}}
            put_ok = MagicMock(status_code=200)
            client._requests.post = MagicMock(side_effect=[resp_401, resp_201])
            client._requests.put = MagicMock(return_value=put_ok)
            client.find_existing_title_ids = MagicMock(return_value=[])
            client._resolve_stream_url = MagicMock(return_value="https://cdn/777.mp3")

            with patch("worker.get_audiocom_token_from_redis", return_value="fresh_token"):
                audio_url, stream_url = client.upload_audio(Path(tmp.name), {"title": "Test"})

            self.assertEqual(audio_url, "https://audio.com/777")
            self.assertIsNone(stream_url)
            client._resolve_stream_url.assert_not_called()
            self.assertEqual(client.token, "fresh_token")
        finally:
            os.unlink(tmp.name)

    def test_collection_rollover_on_1000_item_limit(self):
        client = AudioComClient("test_token")
        client.get_or_create_collection = MagicMock(side_effect=["col_p1", "col_p2"])
        full_resp = MagicMock(status_code=422, text='{"errors":{"audio":"There can be maximum 1000 items in this collection"}}')
        ok_resp = MagicMock(status_code=204, text="")
        client._requests.post = MagicMock(side_effect=[full_resp, ok_resp])

        col_id = client.add_to_channel_collection("CFC India", "audio_1001")
        self.assertEqual(col_id, "col_p2")
        client.get_or_create_collection.assert_any_call("CFC India")
        client.get_or_create_collection.assert_any_call("CFC India (Part 2)")
        self.assertEqual(client._active_part_cache["cfc india"], 2)


class TestDeadTrackPreventionAndAudit(unittest.TestCase):
    def test_process_video_completes_upload_when_stream_url_is_none(self):
        db = MagicMock()
        db.find_audio_track.return_value = None
        db.referenced_audio_ids.return_value = set()

        audiocom = MagicMock()
        audiocom.find_existing_title_ids.return_value = []
        audiocom.upload_audio.return_value = ("https://audio.com/999", None)

        cfg = MagicMock()
        cfg.work_dir = Path(tempfile.gettempdir())

        row = ("vid_pending", "Sunday Service", "CFC Tambaram", None, "", "Tamil", "ch1", "10:00", None)
        with patch.object(
            worker,
            "extract_audio",
            return_value=(Path("dummy.mp3"), {"title": "Sunday Service", "duration": 600}),
        ):
            res = process_video(db, audiocom, cfg, row)

        self.assertEqual(res, ("vid_pending", "https://audio.com/999"))
        db.upsert_audio_series_and_track.assert_called_once()
        track = db.upsert_audio_series_and_track.call_args.kwargs["track"]
        self.assertIsNone(track["streamUrl"])
        db.mark_failed.assert_not_called()

    def test_resolver_batch_saves_urls_and_defers_unresolved_rows(self):
        db = MagicMock()
        db.fetch_missing_stream_url_tracks.return_value = [
            ("track1", "series1", "video1", "https://audio.com/111"),
            ("track2", "series2", "video2", "https://audio.com/222"),
            ("track3", "series3", "video3", "https://audio.com/333"),
        ]
        db.record_stream_url_attempts.return_value = {"track1", "track2"}
        db.requeue_dead_audio_track.return_value = True
        db.get_dirty_video_ids.return_value = []
        audiocom = MagicMock()
        audiocom._fetch_stream_url_once.side_effect = [
            ("https://cdn/111.mp3", 200),
            (None, 200),
            (None, 404),
        ]

        cfg = Config(database_url="local", neon_database_url="neon", audio_com_token="x", work_dir=Path("."))
        with patch.object(worker, "Database", return_value=db):
            stats = resolve_missing_stream_urls(
                "local", "neon", audiocom, cfg, limit=3, retry_after_seconds=900
            )

        self.assertEqual(stats, {"checked": 3, "resolved": 1, "unresolved": 1, "requeued": 1, "pushed": 0})
        db.record_stream_url_attempts.assert_called_once_with([
            ("track1", "video1", "https://cdn/111.mp3"),
            ("track2", "video2", None),
        ])
        db.requeue_dead_audio_track.assert_called_once_with("series3", "video3", 404)
        self.assertCountEqual(
            audiocom._fetch_stream_url_once.call_args_list,
            [unittest.mock.call("111"), unittest.mock.call("222"), unittest.mock.call("333")],
        )
        db.close.assert_called_once()

    def test_audit_dead_audio_tracks_only_requeues_404_and_410(self):
        db = MagicMock()
        db.fetch_audio_tracks_for_audit.return_value = [
            ("cfc_tambaram", "vid_dead", "https://audio.com/111"),
            ("cfc_tambaram", "vid_live", "https://audio.com/222"),
            ("cfc_tambaram", "vid_neterr", "https://audio.com/333"),
        ]
        db.requeue_dead_audio_track.return_value = True

        audiocom = MagicMock()
        audiocom.check_audio_status.side_effect = [404, 200, None]

        requeued = worker.audit_dead_audio_tracks(db, audiocom, limit=50)

        self.assertEqual(requeued, 1)
        db.requeue_dead_audio_track.assert_called_once_with("cfc_tambaram", "vid_dead", 404)

    def test_check_audio_status_returns_http_code_and_none_on_error(self):
        client = AudioComClient("tok")
        client._requests.get = MagicMock(return_value=MagicMock(status_code=404))
        self.assertEqual(client.check_audio_status("https://audio.com/1879023028587721"), 404)
        self.assertFalse(client.is_audio_live("https://audio.com/1879023028587721"))

        client._requests.get = MagicMock(side_effect=RuntimeError("timeout"))
        self.assertIsNone(client.check_audio_status("https://audio.com/1879023028587721"))


if __name__ == "__main__":
    unittest.main()
