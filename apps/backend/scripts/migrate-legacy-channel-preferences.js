/**
 * Copy legacy per-feed channel picks into the unified ChannelSubscription table.
 * The original preference arrays remain in UserPreference so their per-feed
 * meaning is retained for older clients and can be migrated more precisely
 * later. Existing subscription state always wins on conflict.
 */
const { PrismaClient } = require('@prisma/client');

async function main() {
  const prisma = new PrismaClient();
  try {
    const inserted = await prisma.$executeRawUnsafe(`
      INSERT INTO "ChannelSubscription"
        ("id", "userId", "channelId", "isActive", "clientUpdatedAt", "createdAt")
      SELECT DISTINCT
        'legacy-pref-' || md5(p."userId" || ':' || selected."channelId"),
        p."userId",
        selected."channelId",
        true,
        p."updatedAt",
        p."createdAt"
      FROM "UserPreference" p
      CROSS JOIN LATERAL unnest(
        COALESCE(p."videoChannelIds", ARRAY[]::TEXT[]) ||
        COALESCE(p."shortsChannelIds", ARRAY[]::TEXT[])
      ) AS selected("channelId")
      INNER JOIN "Channel" c ON c."id" = selected."channelId"
      WHERE selected."channelId" <> ''
      ON CONFLICT ("userId", "channelId") DO NOTHING
    `);
    console.log(`[legacy-channel-preferences] Added ${inserted} subscription rows; source preferences retained.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(`[legacy-channel-preferences] Failed: ${err?.message || err}`);
  process.exitCode = 1;
});
