"""Provision a SELECT-only role for the V2 login refresh on the legacy database."""
import os
import psycopg2
from psycopg2 import sql

ROLE = "christian_prod_v2_legacy_reader"
MARKER = "Christian Tube production V2 legacy login reader"
TABLES = ("User", "ChannelSubscription", "UserPreference", "UserWatchItem", "UserItem",
          "UserPlayback", "UserPlaylist", "UserPlaylistItem", "UserNotificationRead",
          "Video", "Channel", "VideoGroup", "ShortCreation", "ShortRequest", "AnalyticsEvent",
          "UserFeatureSummary", "DiscoveryNudgeEvent")


def configure():
    password = os.environ["LEGACY_READER_PASSWORD"]
    if len(password) < 32:
        raise ValueError("Invalid password")
    with psycopg2.connect(os.environ["SOURCE_DATABASE_URL"], connect_timeout=15) as conn:
        with conn.cursor() as cur:
            cur.execute("""SELECT rolsuper, rolcreaterole, rolcreatedb, rolreplication,
                rolbypassrls, shobj_description(oid, 'pg_authid') FROM pg_roles WHERE rolname = %s""", (ROLE,))
            role = cur.fetchone()
            if role:
                if any(role[:5]) or role[5] != MARKER:
                    raise ValueError("Existing role is not managed by this integration")
                cur.execute("""SELECT 1 FROM pg_auth_members
                    WHERE member = (SELECT oid FROM pg_roles WHERE rolname = %s) LIMIT 1""", (ROLE,))
                if cur.fetchone():
                    raise ValueError("Unexpected role membership")
                cur.execute(sql.SQL("ALTER ROLE {} PASSWORD %s").format(sql.Identifier(ROLE)), (password,))
            else:
                cur.execute(sql.SQL("CREATE ROLE {} LOGIN PASSWORD %s").format(sql.Identifier(ROLE)), (password,))
                cur.execute(sql.SQL("COMMENT ON ROLE {} IS %s").format(sql.Identifier(ROLE)), (MARKER,))
            cur.execute(sql.SQL("ALTER ROLE {} SET default_transaction_read_only = on").format(sql.Identifier(ROLE)))
            cur.execute(sql.SQL("GRANT USAGE ON SCHEMA public TO {}").format(sql.Identifier(ROLE)))
            for table in TABLES:
                cur.execute("SELECT to_regclass(%s)", ('public."' + table + '"',))
                if not cur.fetchone()[0]:
                    if table in ("UserPlaylist", "UserPlaylistItem", "UserNotificationRead"):
                        continue
                    raise ValueError("Required legacy table missing")
                cur.execute(sql.SQL("GRANT SELECT ON TABLE {} TO {}").format(sql.Identifier(table), sql.Identifier(ROLE)))
                cur.execute("""SELECT has_table_privilege(%s, %s, 'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')""",
                            (ROLE, 'public."' + table + '"'))
                if cur.fetchone()[0]:
                    raise ValueError("Reader has unexpected write privileges")
            cur.execute("""SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                JOIN pg_roles r ON r.oid = c.relowner WHERE r.rolname = %s AND n.nspname = 'public' LIMIT 1""", (ROLE,))
            if cur.fetchone():
                raise ValueError("Reader owns database objects")


if __name__ == "__main__":
    try:
        configure()
        print("Legacy reader configured")
    except Exception as exc:
        print("Legacy reader configuration failed: " + type(exc).__name__)
        raise SystemExit(1)
