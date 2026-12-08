-- Eligible videos for the YouTube processor (services/youtube-processor/worker.py).
-- Read from disk on every batch so it can be edited at any time, without a restart.
--
-- The worker substitutes exactly four tokens before execution, in this order:
--   1. status_ph      -> the IN-list for the ingest JSONB status
--   2. retry_clause   -> optional retry-count filter (empty when not retrying failed)
--   3. channel_clause -> optional channel-name ILIKE filter (empty when unset)
--   4. priority_clause-> optional "priority channels first" ORDER BY tier (empty when unset)
-- Each token is written in the query as left-brace + name + right-brace.
--
-- WARNING: comment lines must not contain those token names, nor the psycopg2
-- parameter marker (single percent followed by the letter s) or doubled
-- percent, because they would be counted as extra query parameters.
SELECT v.id, v.title, COALESCE(v."channelName", c.name, 'Unknown'), v."publishedAt", v.description, c.language, v."channelId", v."duration", v."thumbnail", COALESCE(v."mediaKind"::text, 'VIDEO'), v."groupId", g.name
FROM "Video" v
LEFT JOIN "Channel" c ON c.id = v."channelId"
LEFT JOIN "VideoGroup" g ON g.id = v."groupId"
LEFT JOIN "VideoPipelineStatus" s ON s."videoId" = v.id
LEFT JOIN (
    SELECT "channelId", COUNT(*) AS video_count
    FROM "Video"
    WHERE "channelId" IS NOT NULL
    GROUP BY "channelId"
) vc ON vc."channelId" = v."channelId"
WHERE (
    (v."channelId" IS NOT NULL AND (c."isActive" = true OR c."isActive" IS NULL) AND c.id != 'UC_ChristianTubeOfficial')
    OR (v."channelId" IS NULL AND (v."groupId" IS NULL OR g."isActive" = true))
  )
  AND COALESCE(v."mediaKind"::text, 'VIDEO') != 'SHORT'
  AND (v."duration" IS NULL OR (v."duration" != '0:00' AND v."duration" NOT LIKE '0:0%%'))
  AND (COALESCE(s.ingest->>'status', 'pending') IS NULL OR COALESCE(s.ingest->>'status', 'pending') IN ({status_ph}))
  {retry_clause}
  {channel_clause}
ORDER BY {priority_clause}
         CASE WHEN v."publishedAt" >= NOW() - INTERVAL '7 days' THEN 0 ELSE 1 END,
         CASE c.language
           WHEN 'Tamil' THEN 0
           WHEN 'English' THEN 1
           ELSE 2
         END,
         COALESCE(vc.video_count, 0) DESC,
         v."publishedAt" ASC
LIMIT %s
