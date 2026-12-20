"""PostgreSQL integration tests. Only databases created by this test are dropped."""
import importlib.util
import os
from pathlib import Path
import unittest
import uuid
from urllib.parse import urlsplit, urlunsplit

import psycopg2
from psycopg2 import sql

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("legacy_sync", ROOT / "scripts/legacy-user-sync.py")
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)

SCHEMA = """
CREATE TABLE "User" (id text PRIMARY KEY, email text UNIQUE NOT NULL, role text NOT NULL DEFAULT 'USER',
 "isBlocked" boolean NOT NULL DEFAULT false, "lastLoginAt" timestamp NOT NULL DEFAULT now(),
 "updatedAt" timestamp NOT NULL DEFAULT now());
CREATE TABLE "UserSession" ("userId" text, "lastUsedAt" timestamp);
CREATE TABLE "UserPreference" (id text PRIMARY KEY, "userId" text UNIQUE NOT NULL,
 "themeMode" text, "accentColor" text, "fieldTimestamps" jsonb, "updatedAt" timestamp NOT NULL);
CREATE TABLE "UserWatchItem" (id text PRIMARY KEY, "userId" text NOT NULL, "itemType" text NOT NULL,
 "itemId" text NOT NULL, "isDeleted" boolean NOT NULL, "clientUpdatedAt" timestamp NOT NULL,
 UNIQUE ("userId", "itemType", "itemId"));
CREATE TABLE "UserPlaylist" (id text PRIMARY KEY, "userId" text NOT NULL, title text NOT NULL,
 "clientUpdatedAt" timestamp NOT NULL);
CREATE TABLE "UserPlaylistItem" (id text PRIMARY KEY, "playlistId" text NOT NULL REFERENCES "UserPlaylist"(id),
 "videoId" text NOT NULL, position int NOT NULL, UNIQUE ("playlistId", "videoId"));
"""


@unittest.skipUnless(os.environ.get("LEGACY_SYNC_TEST_ADMIN_URL"), "PostgreSQL admin URL required")
class LegacySyncTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.admin_url = os.environ["LEGACY_SYNC_TEST_ADMIN_URL"]
        cls.admin = psycopg2.connect(cls.admin_url)
        cls.admin.autocommit = True
        cls.names = []
        cls.urls = []
        try:
            for _ in range(2):
                name = "legacy_sync_test_" + uuid.uuid4().hex
                with cls.admin.cursor() as cur:
                    cur.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))
                cls.names.append(name)
                url = urlsplit(cls.admin_url)
                cls.urls.append(urlunsplit((url.scheme, url.netloc, "/" + name, url.query, "")))
        except Exception:
            cls.tearDownClass()
            raise

    @classmethod
    def tearDownClass(cls):
        try:
            for name in cls.names:
                if not name.startswith("legacy_sync_test_"):
                    raise ValueError("Unexpected test database")
                with cls.admin.cursor() as cur:
                    cur.execute(sql.SQL("DROP DATABASE {} WITH (FORCE)").format(sql.Identifier(name)))
        finally:
            cls.admin.close()

    def execute(self, index, query, params=None, fetch=False):
        with psycopg2.connect(self.urls[index]) as conn:
            with conn.cursor() as cur:
                cur.execute(query, params)
                return cur.fetchall() if fetch else None

    def setUp(self):
        for index in (0, 1):
            self.execute(index, 'DROP SCHEMA public CASCADE; CREATE SCHEMA public; ' + SCHEMA)
            self.execute(index, (ROOT / "apps/backend/prisma/migrations/20261221000000_legacy_user_sync/migration.sql").read_text(encoding="utf-8-sig"))
        self.execute(0, """INSERT INTO "User" (id,email,role) VALUES ('u','u@example.org','ADMIN');
            INSERT INTO "UserPreference" VALUES ('p','u','dark','red','{"themeMode":100,"accentColor":100}', '2020-01-01');
            INSERT INTO "UserWatchItem" VALUES ('w','u','watch_later','v',false,'2020-01-01');
            INSERT INTO "UserPlaylist" VALUES ('pl','u','Legacy','2020-01-01');
            INSERT INTO "UserPlaylistItem" VALUES ('pi','pl','v',0);
            INSERT INTO "UserSession" VALUES ('u',now());""")

    def run_sync(self, apply=True):
        return sync.run(*self.urls, apply=apply)

    def test_audit_and_incremental_conflicts(self):
        self.assertEqual(self.run_sync(False)["candidates"], 1)
        self.assertEqual(self.execute(1, 'SELECT count(*) FROM "User"', fetch=True), [(0,)])
        self.run_sync()
        self.assertEqual(self.execute(1, 'SELECT role FROM "User"', fetch=True), [("USER",)])
        self.assertEqual(self.execute(1, 'SELECT count(*) FROM "UserSession"', fetch=True), [(0,)])
        self.execute(1, """UPDATE "UserWatchItem" SET "isDeleted"=true, "clientUpdatedAt"='2030-01-01';
            UPDATE "UserPreference" SET "themeMode"='light', "fieldTimestamps"='{"themeMode":300,"accentColor":100}';
            UPDATE "UserPlaylist" SET title='V2', "clientUpdatedAt"='2030-01-01';
            DELETE FROM "UserPlaylistItem";""")
        self.execute(0, """UPDATE "UserPreference" SET "accentColor"='blue',
            "fieldTimestamps"='{"themeMode":100,"accentColor":200}', "updatedAt"=now();
            UPDATE "UserPlaylist" SET title='Legacy edit', "clientUpdatedAt"=now();""")
        self.assertFalse(self.run_sync()["full"])
        self.assertEqual(self.execute(1, 'SELECT "themeMode","accentColor" FROM "UserPreference"', fetch=True), [("light","blue")])
        self.assertEqual(self.execute(1, 'SELECT "isDeleted" FROM "UserWatchItem"', fetch=True), [(True,)])
        self.assertEqual(self.execute(1, 'SELECT title FROM "UserPlaylist"', fetch=True), [("V2",)])
        self.assertEqual(self.execute(1, 'SELECT count(*) FROM "UserPlaylistItem"', fetch=True), [(0,)])

    def test_legacy_playlist_removal_and_exclusion(self):
        self.run_sync()
        self.execute(0, 'DELETE FROM "UserPlaylistItem"; UPDATE "UserPlaylist" SET "clientUpdatedAt"=now();')
        self.run_sync()
        self.assertEqual(self.execute(1, 'SELECT count(*) FROM "UserPlaylistItem"', fetch=True), [(0,)])
        self.execute(1, """INSERT INTO "LegacyUserSyncExclusion" ("userId") VALUES ('u');
            DELETE FROM "UserPlaylist"; DELETE FROM "User";""")
        self.run_sync()
        self.assertEqual(self.execute(1, 'SELECT count(*) FROM "User"', fetch=True), [(0,)])

    def test_identity_conflict_rolls_back_checkpoint(self):
        self.execute(1, """INSERT INTO "User" (id,email) VALUES ('other','u@example.org')""")
        with self.assertRaisesRegex(ValueError, "identity conflict"):
            self.run_sync()
        self.assertEqual(self.execute(1, 'SELECT count(*) FROM "LegacyUserSyncState"', fetch=True), [(0,)])

    def test_block_is_preserved_and_newer_playlist_replaces(self):
        self.run_sync()
        self.execute(0, """UPDATE "User" SET "isBlocked"=true;
            UPDATE "UserPlaylist" SET title='Changed', "clientUpdatedAt"=now();
            DELETE FROM "UserPlaylistItem";
            INSERT INTO "UserPlaylistItem" VALUES ('pi2','pl','v2',0);""")
        self.run_sync()
        self.assertEqual(self.execute(1, 'SELECT "isBlocked" FROM "User"', fetch=True), [(True,)])
        self.assertEqual(self.execute(1, 'SELECT "videoId" FROM "UserPlaylistItem"', fetch=True), [("v2",)])
        self.execute(0, 'UPDATE "User" SET "isBlocked"=false')
        self.run_sync()
        self.assertEqual(self.execute(1, 'SELECT "isBlocked" FROM "User"', fetch=True), [(True,)])


if __name__ == "__main__":
    unittest.main()
