-- Run only on a fresh, isolated benchmark database after Prisma schema push.
DO $$
BEGIN
  IF current_database() <> 'bench_video_search' OR EXISTS (SELECT 1 FROM "Video")
     OR EXISTS (SELECT 1 FROM "Channel") OR EXISTS (SELECT 1 FROM "VideoGroup") THEN
    RAISE EXCEPTION 'Expected an empty bench_video_search database';
  END IF;
END $$;

INSERT INTO "Channel" (id, name, thumbnail, "subscriberCount", "isActive", "updatedAt")
SELECT 'c' || i, 'Channel ' || i, 'https://img.example/c/' || i,
  (i * 100)::text, i % 37 <> 0, now()
FROM generate_series(1, 600) i;

INSERT INTO "VideoGroup" (id, name, slug, "iconName", "iconColor", "isActive", "updatedAt")
SELECT 'g' || i, 'Group ' || i, 'group-' || i, 'folder', 'accent', i % 13 <> 0, now()
FROM generate_series(1, 30) i;

INSERT INTO "Video" (id, type, "mediaKind", title, description, thumbnail, "channelId",
  "groupId", "channelName", "channelThumbnail", "publishedAt", duration, "viewCount",
  tags, category, "searchVector", "updatedAt")
SELECT 'v' || lpad(i::text, 10, '0'),
  (CASE WHEN i % 9 = 0 THEN 'SHORT' ELSE 'VIDEO' END)::"VideoType", 'VIDEO'::"VideoKind",
  (CASE i % 5 WHEN 0 THEN 'Hebrews sermon ' WHEN 1 THEN 'Prayer and faith '
    WHEN 2 THEN 'Gospel study ' WHEN 3 THEN 'Bible teaching ' ELSE 'Church fellowship ' END) || i,
  repeat('A sermon on scripture, faith and prayer. ', 5), 'https://img.example/v/' || i,
  CASE WHEN i % 17 = 0 THEN NULL ELSE 'c' || (i % 600 + 1) END,
  CASE WHEN i % 17 = 0 THEN 'g' || (i % 30 + 1) ELSE NULL END,
  'Channel ' || (i % 600 + 1), 'https://img.example/c/' || (i % 600 + 1),
  now() - i * interval '1 minute', '35:20', i % 12000, ARRAY['bible', 'sermon'], 'Teaching',
  to_tsvector('english', 'sermon scripture faith prayer ' ||
    CASE i % 5 WHEN 0 THEN 'hebrews' WHEN 1 THEN 'prayer' ELSE 'bible' END), now()
FROM generate_series(1, 49000) i;

ANALYZE "Video";
ANALYZE "Channel";
ANALYZE "VideoGroup";
