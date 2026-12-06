-- 1. Rename MicroFeedItem.likesCount -> favouritesCount (idempotent if fresh table already has favouritesCount)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'MicroFeedItem'
      AND column_name = 'likesCount'
  ) AND NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'MicroFeedItem'
      AND column_name = 'favouritesCount'
  ) THEN
    ALTER TABLE "MicroFeedItem" RENAME COLUMN "likesCount" TO "favouritesCount";
  END IF;
END $$;

-- 2. Deduplicate any conflicting UserWatchItem rows before rename
DELETE FROM "UserWatchItem" legacy
USING "UserWatchItem" target
WHERE legacy."userId" = target."userId"
  AND legacy."itemId" = target."itemId"
  AND (
    (legacy."itemType" = 'liked_video' AND target."itemType" = 'favourite_video') OR
    (legacy."itemType" = 'liked_short' AND target."itemType" = 'favourite_short')
  )
  AND legacy."clientUpdatedAt" <= target."clientUpdatedAt";

DELETE FROM "UserWatchItem" target
USING "UserWatchItem" legacy
WHERE legacy."userId" = target."userId"
  AND legacy."itemId" = target."itemId"
  AND (
    (legacy."itemType" = 'liked_video' AND target."itemType" = 'favourite_video') OR
    (legacy."itemType" = 'liked_short' AND target."itemType" = 'favourite_short')
  )
  AND legacy."clientUpdatedAt" > target."clientUpdatedAt";

-- 3. Rename UserWatchItem.itemType values
UPDATE "UserWatchItem" SET "itemType" = 'favourite_video' WHERE "itemType" = 'liked_video';
UPDATE "UserWatchItem" SET "itemType" = 'favourite_short' WHERE "itemType" = 'liked_short';
