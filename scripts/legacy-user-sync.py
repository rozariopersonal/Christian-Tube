"""Incrementally copy legacy user state to production V2.

The source is always read-only. A target transaction owns the checkpoint and
serializes account removal with the import. No sessions or device tokens move.
"""
import argparse
import json
import os
from datetime import timedelta

import psycopg2
from psycopg2 import sql

LOCK = 724193862
STATE = "v1"
# Table, conflict keys, last-write timestamp, owner column.
SPECS = [
    ("ChannelSubscription", ("userId", "channelId"), "clientUpdatedAt", "userId"),
    ("UserPreference", ("userId",), "updatedAt", "userId"),
    ("UserWatchItem", ("userId", "itemType", "itemId"), "clientUpdatedAt", "userId"),
    ("UserItem", ("userId", "id"), "clientUpdatedAt", "userId"),
    ("UserPlayback", ("userEmail", "mediaType"), "updatedAt", "userEmail"),
    ("UserPlaylist", ("id",), "clientUpdatedAt", "userId"),
    ("UserNotificationRead", ("userId", "videoId"), "readAt", "userId"),
    ("ShortCreation", ("id",), "updatedAt", "userId"),
    ("ShortRequest", ("id",), "updatedAt", "userId"),
    ("Video", ("id",), "updatedAt", "creatorUserId"),
]
PREFS = (
    "languages", "videoChannelIds", "shortsChannelIds", "primaryBibleVersionId",
    "bibleVersionIds", "themeMode", "accentColor", "defaultPage",
    "dailyReminderEnabled", "dailyReminderTime", "lockScreenWordFeedEnabled",
    "lockScreenRefreshIntervalMinutes", "hasCompletedOnboarding",
)


def ident(name):
    return sql.Identifier(name)


def columns(cur):
    cur.execute("""SELECT table_name, column_name, is_nullable, column_default,
                          is_generated, is_identity
                   FROM information_schema.columns
                   WHERE table_schema = 'public' ORDER BY ordinal_position""")
    result = {}
    for table, name, nullable, default, generated, identity in cur.fetchall():
        result.setdefault(table, {})[name] = (nullable, default, generated, identity)
    return result


def fields_for(table, source, target, keys, stamp=None):
    if table not in source or table not in target:
        raise ValueError("Missing table " + table)
    fields = [f for f, (_, _, generated, identity) in target[table].items()
              if f in source[table] and generated != "ALWAYS" and identity != "YES"
              and not (table == "Video" and f == "searchVector")]
    required = [f for f, (nullable, default, generated, identity) in target[table].items()
                if nullable == "NO" and default is None
                and generated != "ALWAYS" and identity != "YES"]
    if not set(required).issubset(fields) or not set(keys).issubset(fields) or (stamp and stamp not in fields):
        raise ValueError("Incompatible schema for " + table)
    return fields


def pref_stamp(alias, field):
    return sql.SQL("""(CASE WHEN jsonb_typeof({a}."fieldTimestamps" -> {f}) = 'number'
        THEN ({a}."fieldTimestamps" ->> {f})::numeric
        ELSE extract(epoch from {a}."updatedAt") * 1000 END)""").format(
            a=sql.SQL(alias), f=sql.Literal(field))


def upsert_sql(table, fields, keys, stamp):
    names = sql.SQL(", ").join(map(ident, fields))
    key_sql = sql.SQL(", ").join(map(ident, keys))
    base = sql.SQL("""INSERT INTO {t} AS dst ({fields})
        SELECT {fields} FROM jsonb_populate_recordset(NULL::{t}, %s::jsonb)""").format(
            t=ident(table), fields=names)
    if table in ("ShortCreation", "ShortRequest", "Video"):
        return base + sql.SQL(" ON CONFLICT DO NOTHING")
    if table == "UserPreference":
        prefs = [f for f in PREFS if f in fields]
        if not prefs or "fieldTimestamps" not in fields:
            raise ValueError("Preference timestamps unavailable")
        updates, stamps, conditions = [], [], []
        for f in prefs:
            newer = sql.SQL("{} > {}").format(pref_stamp("EXCLUDED", f), pref_stamp("dst", f))
            updates.append(sql.SQL("{f} = CASE WHEN {n} THEN EXCLUDED.{f} ELSE dst.{f} END").format(
                f=ident(f), n=newer))
            stamps.append(sql.SQL("{f}, GREATEST({a}, {b})").format(
                f=sql.Literal(f), a=pref_stamp("EXCLUDED", f), b=pref_stamp("dst", f)))
            conditions.append(newer)
        updates.extend([
            sql.SQL('"fieldTimestamps" = COALESCE(dst."fieldTimestamps", \'{{}}\'::jsonb) || jsonb_build_object({})').format(sql.SQL(", ").join(stamps)),
            sql.SQL('"updatedAt" = GREATEST(dst."updatedAt", EXCLUDED."updatedAt")'),
        ])
        return base + sql.SQL(" ON CONFLICT ({}) DO UPDATE SET {} WHERE {}").format(
            key_sql, sql.SQL(", ").join(updates), sql.SQL(" OR ").join(conditions))
    updates = [f for f in fields if f not in keys and f not in ("id", "createdAt", "userId")]
    if not updates:
        return base + sql.SQL(" ON CONFLICT ({}) DO NOTHING").format(key_sql)
    return base + sql.SQL(" ON CONFLICT ({}) DO UPDATE SET {} WHERE EXCLUDED.{} > dst.{}").format(
        key_sql, sql.SQL(", ").join(sql.SQL("{} = EXCLUDED.{}").format(ident(f), ident(f)) for f in updates),
        ident(stamp), ident(stamp))


def read_rows(cur, table, fields, owner, value, terminal=False, email=None):
    suffix = sql.SQL(" AND status::text IN ('PUBLISHED', 'FAILED')") if terminal else sql.SQL("")
    condition = sql.SQL("{o} = %s").format(o=ident(owner))
    params = [value]
    if owner == "userEmail":
        condition = sql.SQL("lower(trim({o})) = %s").format(o=ident(owner))
    email_field = "creatorEmail" if table == "Video" else "userEmail"
    if email and owner != "userEmail" and email_field in fields:
        condition = sql.SQL("({c} OR ({o} IS NULL AND lower(trim({e})) = %s))").format(
            c=condition, o=ident(owner), e=ident(email_field))
        params.append(email)
    cur.execute(sql.SQL("SELECT to_jsonb(t) FROM (SELECT {f} FROM {t} WHERE {c}{suffix}) t").format(
        f=sql.SQL(", ").join(map(ident, fields)), t=ident(table), c=condition, suffix=suffix), params)
    return [r[0] for r in cur.fetchall()]


def candidate_ids(cur, source, since):
    queries = [sql.SQL('SELECT id FROM "User" WHERE "lastLoginAt" >= %s OR "updatedAt" >= %s')]
    params = [since, since]
    if "UserSession" in source:
        queries.append(sql.SQL('SELECT "userId" FROM "UserSession" WHERE "lastUsedAt" >= %s'))
        params.append(since)
    for table, _, stamp, owner in SPECS:
        if table not in source or stamp not in source[table] or owner not in source[table]:
            continue
        times = [stamp] + [f for f in ("createdAt", "updatedAt") if f in source[table] and f != stamp]
        recent = sql.SQL("(") + sql.SQL(" OR ").join(
            sql.SQL("x.{} >= %s").format(ident(f)) for f in times) + sql.SQL(")")
        if owner == "userEmail":
            queries.append(sql.SQL('SELECT u.id FROM {t} x JOIN "User" u ON lower(trim(u.email)) = lower(trim(x.{o})) WHERE {recent}').format(
                t=ident(table), o=ident(owner), recent=recent))
        elif owner == "creatorUserId":
            queries.append(sql.SQL("SELECT x.{o} FROM {t} x WHERE {recent} AND x.{o} IS NOT NULL").format(
                t=ident(table), o=ident(owner), recent=recent))
        else:
            queries.append(sql.SQL("SELECT x.{o} FROM {t} x WHERE {recent} AND x.{o} IS NOT NULL").format(
                t=ident(table), o=ident(owner), recent=recent))
        params.extend([since] * len(times))
        email_field = "creatorEmail" if table == "Video" else "userEmail"
        if owner != "userEmail" and email_field in source[table]:
            queries.append(sql.SQL('SELECT u.id FROM {t} x JOIN "User" u ON lower(trim(u.email)) = lower(trim(x.{e})) WHERE {recent} AND x.{o} IS NULL').format(
                t=ident(table), e=ident(email_field), recent=recent, o=ident(owner)))
            params.extend([since] * len(times))
    cur.execute(sql.SQL('SELECT id FROM "User" WHERE id IN ({}) ORDER BY id').format(sql.SQL(" UNION ").join(queries)), params)
    return [r[0] for r in cur.fetchall()]


def sync_user(sc, tc, plans, user_id):
    sc.execute('SELECT to_jsonb(u) FROM "User" u WHERE id = %s', (user_id,))
    row = sc.fetchone()
    if not row:
        return 0
    user = row[0]
    email = (user.get("email") or "").strip().lower()
    if not email:
        raise ValueError("Invalid source identity")
    tc.execute('SELECT 1 FROM "LegacyUserSyncExclusion" WHERE "userId" = %s', (user_id,))
    if tc.fetchone():
        return 0
    tc.execute('SELECT id, email FROM "User" WHERE id = %s OR lower(trim(email)) = %s FOR UPDATE', (user_id, email))
    existing = tc.fetchall()
    if any(i != user_id or e.strip().lower() != email for i, e in existing):
        raise ValueError("Account identity conflict")
    # Never import legacy privileges or overwrite a V2 profile.
    if not existing:
        user["email"] = email
        user["role"] = "USER"
        fields = plans["User"]
        tc.execute(sql.SQL("INSERT INTO \"User\" ({f}) SELECT {f} FROM jsonb_populate_record(NULL::\"User\", %s::jsonb)").format(
            f=sql.SQL(", ").join(map(ident, fields))), (json.dumps(user),))
    elif user.get("isBlocked"):
        tc.execute('UPDATE "User" SET "isBlocked" = true WHERE id = %s', (user_id,))
    count = 1
    for table, keys, stamp, owner in SPECS:
        if table not in plans:
            continue
        value = email if owner == "userEmail" else user_id
        rows = read_rows(sc, table, plans[table], owner, value, table == "ShortRequest",
                         email if table in ("ShortCreation", "ShortRequest", "Video") else None)
        if not rows:
            continue
        if table in ("ShortCreation", "ShortRequest", "Video"):
            for row in rows:
                if row[owner] is None:
                    row[owner] = user_id
        statement = upsert_sql(table, plans[table], keys, stamp)
        if table == "UserPlaylist":
            # Items have no tombstones. Replace them only when the parent wins.
            for playlist in rows:
                tc.execute('SELECT "userId", "clientUpdatedAt" FROM "UserPlaylist" WHERE id = %s FOR UPDATE', (playlist["id"],))
                old = tc.fetchone()
                if old and old[0] != user_id:
                    raise ValueError("Playlist ownership conflict")
                tc.execute(statement, (json.dumps([playlist]),))
                if not tc.rowcount:
                    continue
                item_fields = plans["UserPlaylistItem"]
                items = read_rows(sc, "UserPlaylistItem", item_fields, "playlistId", playlist["id"])
                tc.execute('DELETE FROM "UserPlaylistItem" WHERE "playlistId" = %s', (playlist["id"],))
                if items:
                    tc.execute(sql.SQL('INSERT INTO "UserPlaylistItem" ({f}) SELECT {f} FROM jsonb_populate_recordset(NULL::"UserPlaylistItem", %s::jsonb)').format(
                        f=sql.SQL(", ").join(map(ident, item_fields))), (json.dumps(items),))
            continue
        # Limit statement payload size for large histories.
        for offset in range(0, len(rows), 500):
            tc.execute(statement, (json.dumps(rows[offset:offset + 500]),))
        count += len(rows)
    return count


def run(source_url, target_url, apply=False, require_initialized=False):
    source = psycopg2.connect(source_url, connect_timeout=15)
    target = psycopg2.connect(target_url, connect_timeout=15)
    try:
        source.set_session(isolation_level="REPEATABLE READ", readonly=True)
        with source.cursor() as sc, target.cursor() as tc:
            sc.execute("SET LOCAL TIME ZONE 'UTC'")
            tc.execute("SET LOCAL TIME ZONE 'UTC'")
            tc.execute("SET LOCAL lock_timeout = '15s'")
            tc.execute("SELECT pg_try_advisory_xact_lock(%s)", (LOCK,))
            if not tc.fetchone()[0]:
                raise ValueError("Another sync or account removal is running")
            tc.execute('SELECT watermark, "lastFullSyncAt" FROM "LegacyUserSyncState" WHERE id = %s', (STATE,))
            state = tc.fetchone()
            if require_initialized and not state:
                raise ValueError("Initial sync requires an explicit apply")
            sc.execute("SELECT now()")
            now = sc.fetchone()[0]
            full = not state or now - state[1] >= timedelta(days=7)
            since = now - timedelta(days=90) if full else state[0] - timedelta(days=1)
            if state and state[0] > now:
                raise ValueError("Source clock is behind checkpoint")
            src, dst = columns(sc), columns(tc)
            plans = {"User": fields_for("User", src, dst, ("id", "email", "role"))}
            for table, keys, stamp, owner in SPECS:
                if table not in src:
                    continue
                plans[table] = fields_for(table, src, dst, keys, stamp)
            plans["UserPlaylistItem"] = fields_for("UserPlaylistItem", src, dst, ("id", "playlistId", "videoId"))
            ids = candidate_ids(sc, src, since)
            processed = 0
            for user_id in ids:
                processed += sync_user(sc, tc, plans, user_id)
            tc.execute('''INSERT INTO "LegacyUserSyncState" (id, watermark, "lastFullSyncAt")
                VALUES (%s, %s, %s) ON CONFLICT (id) DO UPDATE SET
                watermark = EXCLUDED.watermark, "lastFullSyncAt" = EXCLUDED."lastFullSyncAt"''',
                       (STATE, now, now if full else state[1]))
            if apply:
                target.commit()
            else:
                target.rollback()
            return {"mode": "apply" if apply else "audit", "full": full,
                    "candidates": len(ids), "recordsExamined": processed}
    finally:
        source.close()
        target.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--require-initialized", action="store_true")
    args = parser.parse_args()
    source, target = os.environ["SOURCE_DATABASE_URL"], os.environ["TARGET_DATABASE_URL"]
    from urllib.parse import urlparse
    a, b = urlparse(source), urlparse(target)
    if a.scheme not in ("postgres", "postgresql") or b.scheme not in ("postgres", "postgresql") or a.hostname == b.hostname:
        raise ValueError("Distinct PostgreSQL hosts required")
    print(json.dumps(run(source, target, args.apply, args.require_initialized)))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # Database errors may contain credentials or user data.
        print("Legacy user sync failed: " + type(exc).__name__)
        raise SystemExit(1)
