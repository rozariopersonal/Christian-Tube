-- MicroFeedItem.favouritesCount maps to the existing physical likesCount column
-- in Prisma. Do not rename/drop that column; it contains the live like totals.

-- Deduplicate any conflicting UserWatchItem rows before rename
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

-- Rename UserWatchItem.itemType values
UPDATE "UserWatchItem" SET "itemType" = 'favourite_video' WHERE "itemType" = 'liked_video';
UPDATE "UserWatchItem" SET "itemType" = 'favourite_short' WHERE "itemType" = 'liked_short';
