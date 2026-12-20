"""One-way public catalog replication from legacy Neon to production V2."""
import json
import logging
import os
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

log = logging.getLogger(__name__)

# Parent tables precede their dependants. User records and vector ledgers stay separate.
TABLES = (
    ("Channel", "id", "id name description thumbnail subscriberCount category language languages isActive noticePending syncCursor syncStatus lastSyncedAt createdAt updatedAt", ""),
    ("VideoGroup", "id", "id name slug description coverUrl iconName iconColor isActive createdAt updatedAt", ""),
    ("Video", "id", "id type mediaKind title description thumbnail channelId groupId channelName channelThumbnail channelSubscriberCount publishedAt curatedAt duration hasCaptions viewCount tags category metadata audioUrl audioLastRetryAt createdAt updatedAt", ' AND s."creatorUserId" IS NULL AND s."sourceVideoId" IS NULL'),
    ("AudioSeries", "id", "id title description speaker category language coverUrl channelId groupId trackCount latestPublishedAt createdAt updatedAt", ""),
    ("AudioTrack", "id", "id seriesId title speaker durationSeconds audioUrl streamUrl fallbackUrl ifCoverUrl thumbnailUrl youtubeVideoId publishedAt scriptureBook scriptureChapter scriptureVerse createdAt updatedAt", ' AND (s."youtubeVideoId" IS NULL OR EXISTS (SELECT 1 FROM "Video" v WHERE v.id = s."youtubeVideoId" AND v."creatorUserId" IS NULL AND v."sourceVideoId" IS NULL))'),
    ("Transcription", "videoId", "videoId content source contentVersion wordCount segmentCount maxSec createdAt updatedAt", ' AND EXISTS (SELECT 1 FROM "Video" v WHERE v.id = s."videoId" AND v."creatorUserId" IS NULL AND v."sourceVideoId" IS NULL)'),
    ("VideoPipelineStatus", "videoId", "videoId contentVersion ingest transcription chunk embedding createdAt updatedAt", ' AND EXISTS (SELECT 1 FROM "Video" v WHERE v.id = s."videoId" AND v."creatorUserId" IS NULL AND v."sourceVideoId" IS NULL)'),
)


def connection_url(url):
    parsed = urlsplit(url)
    allowed = {"sslmode", "sslcert", "sslkey", "sslrootcert", "channel_binding", "connect_timeout"}
    return urlunsplit(parsed._replace(query=urlencode([(k, v) for k, v in parse_qsl(parsed.query) if k in allowed])))


def validate_urls(source, target):
    a, b = urlsplit(source), urlsplit(target)
    if a.scheme not in ("postgres", "postgresql") or b.scheme not in ("postgres", "postgresql"):
        raise ValueError("PostgreSQL URLs required")
    if not a.hostname or not b.hostname or a.hostname.removesuffix("-pooler") == b.hostname.removesuffix("-pooler"):
        raise ValueError("Distinct source and target hosts required")
    if not b.hostname.startswith("ep-misty-queen-boz3phuo"):
        raise ValueError("Unexpected production V2 database")


def quote(name):
    return '"' + name.replace('"', '""') + '"'


def common_fields(source_cursor, target_cursor, table, key, fields):
    columns = []
    for cur in (source_cursor, target_cursor):
        cur.execute("SELECT column_name, is_nullable, column_default FROM information_schema.columns WHERE table_schema = 'public' AND table_name = %s", (table,))
        columns.append({row[0]: row for row in cur.fetchall()})
    source, target = columns
    shared = [field for field in fields.split() if field in source and field in target]
    required = {name for name, (_, nullable, default) in target.items() if nullable == "NO" and default is None}
    if key not in shared or "updatedAt" not in shared or not required.issubset(shared):
        raise ValueError(f"Incompatible {table} columns: {sorted(required - set(shared))}")
    return shared


def inspect_catalog(source_url, target_url):
    import psycopg2
    validate_urls(source_url, target_url)
    with psycopg2.connect(connection_url(source_url), connect_timeout=30) as source, \
            psycopg2.connect(connection_url(target_url), connect_timeout=30) as target:
        with source.cursor() as src, target.cursor() as dst:
            for table, key, fields, predicate in TABLES:
                shared = common_fields(src, dst, table, key, fields)
                src.execute(f'EXPLAIN SELECT {", ".join(map(quote, shared))} FROM {quote(table)} s WHERE true{predicate} AND s."updatedAt" >= now()')
                print(table, "optional columns omitted:", sorted(set(fields.split()) - set(shared)))
        print("Catalog schema preflight passed")


def mirror_catalog(source_url, target_url):
    import psycopg2
    from psycopg2.extras import Json, execute_values

    validate_urls(source_url, target_url)
    source = psycopg2.connect(connection_url(source_url), connect_timeout=30)
    target = None
    counts = {}
    try:
        source.set_session(isolation_level="REPEATABLE READ", readonly=True)
        target = psycopg2.connect(connection_url(target_url), connect_timeout=30)
        with target, target.cursor() as dst, source.cursor() as control:
            dst.execute("SELECT pg_advisory_xact_lock(724056291)")
            dst.execute('CREATE TABLE IF NOT EXISTS "ProductionCatalogMirrorState" ("id" text PRIMARY KEY, "watermark" timestamptz NOT NULL)')
            dst.execute('CREATE TABLE IF NOT EXISTS "ProductionCatalogMirrorTrack" ("id" text PRIMARY KEY, "sourceUpdatedAt" timestamp(3) NOT NULL)')
            dst.execute('CREATE TABLE IF NOT EXISTS "ProductionCatalogNotice" ("videoId" text PRIMARY KEY, "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "leaseUntil" timestamp(3), "attempts" integer NOT NULL DEFAULT 0)')
            dst.execute('SELECT "watermark" FROM "ProductionCatalogMirrorState" WHERE "id" = %s', ("legacy-catalog",))
            row = dst.fetchone()
            watermark = row[0] if row else None
            if watermark is None and os.environ.get("CATALOG_MIRROR_INITIAL") != "true":
                raise ValueError("Initial catalog mirror requires explicit approval")
            control.execute("SELECT transaction_timestamp()")
            snapshot_at = control.fetchone()[0]
            for table, key, field_string, predicate in TABLES:
                fields = common_fields(control, dst, table, key, field_string)
                names = ", ".join(map(quote, fields))
                # Overlap catches transactions committed shortly after the previous snapshot.
                time_filter = ' AND s."updatedAt" >= %s::timestamptz - interval \'5 minutes\'' if watermark else ""
                params = (watermark,) if watermark else ()
                query = f'SELECT row_to_json(x)::text FROM (SELECT {names} FROM {quote(table)} s WHERE true{predicate}{time_filter} ORDER BY {quote(key)}) x'
                with source.cursor(name="catalog_" + table.lower()) as reader:
                    reader.execute(query, params)
                    count = 0
                    while True:
                        rows = reader.fetchmany(250)
                        if not rows:
                            break
                        updates = ", ".join(f'{quote(f)} = EXCLUDED.{quote(f)}' for f in fields if f not in (key, "createdAt"))
                        changed = " OR ".join(f'dst.{quote(f)} IS DISTINCT FROM EXCLUDED.{quote(f)}'
                                              for f in fields if f not in (key, "createdAt"))
                        guard = f'EXCLUDED."updatedAt" >= dst."updatedAt" AND ({changed})'
                        if table == "Video":
                            guard += ' AND dst."creatorUserId" IS NULL AND dst."sourceVideoId" IS NULL'
                        sql = (f'INSERT INTO {quote(table)} AS dst ({names}) '
                               f'SELECT {names} FROM jsonb_populate_recordset(NULL::{quote(table)}, %s::jsonb) '
                               f'ON CONFLICT ({quote(key)}) DO UPDATE SET {updates} WHERE {guard}')
                        payload = Json([json.loads(r[0]) for r in rows])
                        new_videos = []
                        if table == "Video" and watermark is not None:
                            dst.execute('SELECT s.id FROM jsonb_populate_recordset(NULL::"Video", %s::jsonb) s '
                                        'LEFT JOIN "Video" v ON v.id = s.id WHERE v.id IS NULL '
                                        'AND s."channelId" IS NOT NULL AND s."publishedAt" >= CURRENT_TIMESTAMP - interval \'48 hours\'', (payload,))
                            new_videos = dst.fetchall()
                        dst.execute(sql, (payload,))
                        count += dst.rowcount
                        if new_videos:
                            execute_values(dst, 'INSERT INTO "ProductionCatalogNotice" ("videoId") VALUES %s ON CONFLICT DO NOTHING', new_videos)
                    counts[table] = count
            # Remove only tracks previously mirrored and unchanged in V2.
            dst.execute('CREATE TEMP TABLE catalog_track_ids (id text PRIMARY KEY, "sourceUpdatedAt" timestamp(3) NOT NULL) ON COMMIT DROP')
            with source.cursor(name="catalog_track_ids") as reader:
                reader.execute('SELECT s.id, s."updatedAt" FROM "AudioTrack" s WHERE true' + TABLES[4][3])
                while True:
                    ids = reader.fetchmany(1000)
                    if not ids:
                        break
                    execute_values(dst, 'INSERT INTO catalog_track_ids (id, "sourceUpdatedAt") VALUES %s', ids)
            dst.execute('INSERT INTO "ProductionCatalogMirrorTrack" (id, "sourceUpdatedAt") '
                        'SELECT s.id, s."sourceUpdatedAt" FROM catalog_track_ids s '
                        'JOIN "AudioTrack" t ON t.id = s.id AND t."updatedAt" = s."sourceUpdatedAt" '
                        'ON CONFLICT (id) DO UPDATE SET "sourceUpdatedAt" = EXCLUDED."sourceUpdatedAt"')
            dst.execute('DELETE FROM "AudioTrack" t USING "ProductionCatalogMirrorTrack" m '
                        'WHERE t.id = m.id AND t."updatedAt" = m."sourceUpdatedAt" '
                        'AND NOT EXISTS (SELECT 1 FROM catalog_track_ids s WHERE s.id = m.id)')
            counts["DeletedAudioTrack"] = dst.rowcount
            dst.execute('DELETE FROM "ProductionCatalogMirrorTrack" m '
                        'WHERE NOT EXISTS (SELECT 1 FROM catalog_track_ids s WHERE s.id = m.id)')
            dst.execute('INSERT INTO "ProductionCatalogMirrorState" ("id", "watermark") VALUES (%s, %s) '
                        'ON CONFLICT ("id") DO UPDATE SET "watermark" = EXCLUDED."watermark"',
                        ("legacy-catalog", snapshot_at))
        return counts
    finally:
        source.close()
        if target:
            target.close()


def invalidate_cache():
    import urllib.request
    url = os.environ.get("PROD_V2_REDIS_REST_URL", "").rstrip("/")
    token = os.environ.get("PROD_V2_REDIS_REST_TOKEN", "")
    prefix = os.environ.get("PROD_V2_CACHE_PREFIX", "")
    if not all((url, token, prefix)):
        return
    for namespace in ("videos", "channels", "audio"):
        request = urllib.request.Request(url, data=json.dumps(["INCR", f"{prefix}:ver:{namespace}"]).encode(),
                                         headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"})
        with urllib.request.urlopen(request, timeout=10) as response:
            if "error" in json.load(response):
                raise RuntimeError("Cache invalidation failed")


if __name__ == "__main__":
    try:
        if os.environ.get("CATALOG_MIRROR_AUDIT") == "true":
            inspect_catalog(os.environ["SOURCE_DATABASE_URL"], os.environ["PROD_V2_DATABASE_URL"])
            raise SystemExit(0)
        counts = mirror_catalog(os.environ["SOURCE_DATABASE_URL"], os.environ["PROD_V2_DATABASE_URL"])
        print("Catalog rows mirrored:", counts)
        if any(counts.values()):
            invalidate_cache()
    except Exception as exc:
        # Database exceptions can contain connection details.
        print("Catalog mirror failed:", type(exc).__name__, str(exc) if type(exc) is ValueError else "")
        raise SystemExit(1)
