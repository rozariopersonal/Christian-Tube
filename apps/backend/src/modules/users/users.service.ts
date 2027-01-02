import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { UserPlaylistsService } from './user-playlists.service';
import { mergeArticleEvent, parseArticleEvent } from './article-collection';
import { writeWatchItemBatch } from './watch-item-batch';
import { loadWatchState } from './watch-state-batch';

export type WatchItemType =
  | 'watch_later'
  | 'video_history'
  | 'video_playhead'
  | 'video_completion'
  | 'audio_playback'
  | 'favourite_video'
  | 'favourite_short'
  | 'video_search';

export interface WatchItemInput {
  opId?: string;
  itemType: WatchItemType;
  itemId: string;
  positionSeconds?: number;
  durationSeconds?: number;
  payloadJson?: string | null;
  isDeleted?: boolean;
  clientUpdatedAt?: number | string | Date;
}

const VALID_WATCH_ITEM_TYPES = new Set<string>([
  'watch_later',
  'video_history',
  'video_playhead',
  'video_completion',
  'audio_playback',
  'favourite_video',
  'favourite_short',
  'video_search',
]);

const PREF_FIELDS = [
  'languages',
  'videoChannelIds',
  'shortsChannelIds',
  'primaryBibleVersionId',
  'bibleVersionIds',
  'themeMode',
  'accentColor',
  'defaultPage',
  'dailyReminderEnabled',
  'dailyReminderTime',
  'lockScreenWordFeedEnabled',
  'lockScreenRefreshIntervalMinutes',
  'hasCompletedOnboarding',
] as const;

@Injectable()
export class UsersService {
  async getArticleCollections(userId: string) {
    const rows = await this.prisma.userWatchItem.findMany({
      where: { userId, itemType: 'article_collection' },
      select: { itemId: true, payloadJson: true },
    });
    return rows.map(row => ({ key: row.itemId, state: JSON.parse(row.payloadJson || '{}') }));
  }

  async updateArticleCollection(userId: string, email: string | null | undefined, input: unknown) {
    const event = parseArticleEvent(input);
    await this.ensureUser({ id: userId, email });
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${userId + ':' + event.key})::bigint)::text`);
      const where = { userId_itemType_itemId: { userId, itemType: 'article_collection', itemId: event.key } };
      const row = await tx.userWatchItem.findUnique({ where });
      const previous = row?.payloadJson ? JSON.parse(row.payloadJson) : {};
      const state = mergeArticleEvent(previous, event);
      const payloadJson = JSON.stringify(state);
      await tx.userWatchItem.upsert({
        where,
        create: { userId, itemType: 'article_collection', itemId: event.key, payloadJson },
        update: { payloadJson },
      });
      return { key: event.key, state };
    });
  }
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    @Optional() private readonly cache?: CacheService,
    @Optional() private readonly userPlaylistsService?: UserPlaylistsService,
  ) {}

  isAdmin(email?: string): boolean {
    if (!email) return false;
    const adminEmails = this.configService.get<string[]>('adminEmails') || [];
    return adminEmails.includes(email.trim().toLowerCase());
  }

  private clampTimestampMs(raw?: number | string | Date | null): number {
    const now = Date.now();
    const maxAllowed = now + 60_000;
    if (raw === undefined || raw === null) return now;
    const parsed =
      raw instanceof Date
        ? raw.getTime()
        : typeof raw === 'number'
          ? raw
          : Date.parse(String(raw));
    if (!Number.isFinite(parsed) || parsed <= 0) return now;
    return Math.min(parsed, maxAllowed);
  }

  private async ensureUser(data: {
    id: string;
    email?: string | null;
    displayName?: string;
    photoUrl?: string;
  }, includePreference = false) {
    const cleanEmail = (data.email || '').trim().toLowerCase();
    if (!cleanEmail) {
      if (typeof this.prisma.user?.findUnique === 'function') {
        const existing = await this.prisma.user.findUnique({
          where: { id: data.id },
          ...(includePreference ? { include: { preference: true } } : {}),
        });
        if (existing) {
          return existing;
        }
      }
      throw new BadRequestException('Valid email is required to create user');
    }

    const role = this.isAdmin(cleanEmail) ? 'ADMIN' : 'USER';

    try {
      return await this.prisma.user.upsert({
        where: { id: data.id },
        update: {
          email: cleanEmail,
          displayName: data.displayName || undefined,
          photoUrl: data.photoUrl || undefined,
          role,
          lastLoginAt: new Date(),
        },
        create: {
          id: data.id,
          email: cleanEmail,
          displayName: data.displayName || 'User',
          photoUrl: data.photoUrl || null,
          role,
          isBlocked: false,
          lastLoginAt: new Date(),
        },
        ...(includePreference ? { include: { preference: true } } : {}),
      });
    } catch (err: any) {
      if (err?.code === 'P2002' && typeof this.prisma.user?.findUnique === 'function') {
        const existing = await this.prisma.user.findUnique({
          where: { id: data.id },
          ...(includePreference ? { include: { preference: true } } : {}),
        });
        if (existing) {
          return existing;
        }
      }
      throw err;
    }
  }

  async syncUser(data: {
    id: string;
    email: string;
    displayName?: string;
    photoUrl?: string;
  }) {
    return this.ensureUser(data, true);
  }

  async getPreferences(userId: string, userEmail?: string | null) {
    return this.getPreferencesUncached(userId, userEmail);
  }

  private async getPreferencesUncached(userId: string, userEmail?: string | null) {
    let pref = await this.prisma.userPreference.findUnique({
      where: { userId },
    });
    if (!pref) {
      const cleanEmail = (userEmail || '').trim().toLowerCase();
      if (cleanEmail) {
        await this.ensureUser({ id: userId, email: cleanEmail });
      } else if (typeof this.prisma.user?.findUnique === 'function') {
        const existingUser = await this.prisma.user.findUnique({
          where: { id: userId },
        });
        if (!existingUser) {
          return {
            userId,
            languages: ['en'],
            videoChannelIds: [],
            shortsChannelIds: [],
            primaryBibleVersionId: 'NASB',
            bibleVersionIds: [],
            themeMode: 'system',
            accentColor: 'blue',
            defaultPage: 'feed',
            dailyReminderEnabled: false,
            dailyReminderTime: '07:00',
            lockScreenWordFeedEnabled: false,
            lockScreenRefreshIntervalMinutes: 60,
            hasCompletedOnboarding: false,
          };
        }
      }

      pref = await this.prisma.userPreference.create({
        data: {
          userId,
          languages: ['en'],
          videoChannelIds: [],
          shortsChannelIds: [],
          primaryBibleVersionId: 'NASB',
          bibleVersionIds: [],
          dailyReminderEnabled: false,
          dailyReminderTime: '07:00',
          defaultPage: 'feed',
          hasCompletedOnboarding: false,
        },
      });
    }

    return pref;
  }

  async savePreferences(
    userId: string,
    data: {
      languages?: string[];
      videoChannelIds?: string[];
      shortsChannelIds?: string[];
      primaryBibleVersionId?: string;
      bibleVersionIds?: string[];
      themeMode?: string;
      accentColor?: string;
      defaultPage?: string;
      dailyReminderEnabled?: boolean;
      dailyReminderTime?: string | null;
      lockScreenWordFeedEnabled?: boolean;
      lockScreenRefreshIntervalMinutes?: number;
      hasCompletedOnboarding?: boolean;
      clientUpdatedAt?: number | string;
      fieldTimestamps?: Record<string, number | string>;
    },
    userEmail?: string | null,
  ) {
    await this.ensureUser({ id: userId, email: userEmail });

    const defaultTs = this.clampTimestampMs(data.clientUpdatedAt);
    const incomingFieldTs = data.fieldTimestamps || {};

    const applySave = async (tx: any) => {
      if (typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw(
          Prisma.sql`SELECT "id" FROM "UserPreference" WHERE "userId" = ${userId} FOR UPDATE`,
        );
      }

      const existing = await tx.userPreference.findUnique({
        where: { userId },
      });

      const storedTs: Record<string, number> =
        existing?.fieldTimestamps && typeof existing.fieldTimestamps === 'object'
          ? { ...(existing.fieldTimestamps as Record<string, number>) }
          : {};

      const updateData: Record<string, any> = {};
      const nextTs: Record<string, number> = { ...storedTs };

      for (const field of PREF_FIELDS) {
        if ((data as any)[field] === undefined) continue;
        const fieldTs = this.clampTimestampMs(
          incomingFieldTs[field] ?? defaultTs,
        );
        const prevTs = typeof storedTs[field] === 'number' ? storedTs[field] : 0;
        if (fieldTs >= prevTs) {
          updateData[field] = (data as any)[field];
          nextTs[field] = fieldTs;
        }
      }

      if (Object.keys(updateData).length > 0) {
        updateData['fieldTimestamps'] = nextTs;
      }

      return tx.userPreference.upsert({
        where: { userId },
        update: updateData,
        create: {
          userId,
          languages: data.languages || ['en'],
          videoChannelIds: data.videoChannelIds || [],
          shortsChannelIds: data.shortsChannelIds || [],
          primaryBibleVersionId: data.primaryBibleVersionId || 'NASB',
          bibleVersionIds: data.bibleVersionIds || [],
          themeMode: data.themeMode || 'system',
          accentColor: data.accentColor || 'blue',
          defaultPage: data.defaultPage || 'feed',
          dailyReminderEnabled: data.dailyReminderEnabled ?? false,
          dailyReminderTime: data.dailyReminderTime || '07:00',
          lockScreenWordFeedEnabled: data.lockScreenWordFeedEnabled ?? false,
          lockScreenRefreshIntervalMinutes: data.lockScreenRefreshIntervalMinutes || 60,
          hasCompletedOnboarding: data.hasCompletedOnboarding ?? true,
          fieldTimestamps: nextTs,
        },
      });
    };

    const pref =
      typeof (this.prisma as any).$transaction === 'function'
        ? await (this.prisma as any).$transaction((tx: any) => applySave(tx))
        : await applySave(this.prisma);

    await this.cache?.invalidate(`user:${userId}`);

    return pref;
  }

  async findAll(query?: { search?: string }) {
    const where: any = {};
    if (query?.search) {
      where.OR = [
        { email: { contains: query.search, mode: 'insensitive' } },
        { displayName: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    return this.prisma.user.findMany({
      where,
      orderBy: { lastLoginAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
    });
    if (!user) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }
    return user;
  }

  async toggleBlock(id: string) {
    const user = await this.findOne(id);
    return this.prisma.user.update({
      where: { id },
      data: { isBlocked: !user.isBlocked },
    });
  }

  async blockUser(id: string) {
    return this.prisma.user.update({
      where: { id },
      data: { isBlocked: true },
    });
  }

  async unblockUser(id: string) {
    return this.prisma.user.update({
      where: { id },
      data: { isBlocked: false },
    });
  }

  async removeUser(id: string, currentAdminId?: string) {
    if (currentAdminId && id === currentAdminId) {
      throw new BadRequestException('Cannot remove your own admin account');
    }
    const user = await this.findOne(id);
    await this.prisma.$transaction(async tx => {
      // Serialize removal with the legacy importer before recording the exclusion.
      await tx.$queryRawUnsafe('SELECT pg_advisory_xact_lock(724193862)::text');
      await tx.legacyUserSyncExclusion.upsert({
        where: { userId: id },
        create: { userId: id },
        update: {},
      });
      await tx.userPlayback.deleteMany({
        where: {
          OR: [{ userId: id }, { userEmail: user.email }],
        },
      });
      await tx.user.delete({ where: { id } });
    });
    return { status: 'success', id };
  }

  async upsertWatchItemsBatch(
    userId: string,
    userEmail: string | null | undefined,
    items: WatchItemInput[],
  ) {
    if (!userId) throw new BadRequestException('userId is required');
    await this.ensureUser({ id: userId, email: userEmail });

    const results: Array<{ opId: string; status: 'ok' | 'rejected' | 'retry' }> = [];
    const valid: Array<{ item: WatchItemInput; index: number }> = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const opId = item?.opId || String(i);
      const itemId = (item?.itemId || '').trim();
      if (!item || !VALID_WATCH_ITEM_TYPES.has(item.itemType) || !itemId) {
        results.push({ opId, status: 'rejected' });
        continue;
      }
      results.push({ opId, status: 'ok' });
      valid.push({ index: i, item: {
        ...item, itemId,
        ...(item.itemType === 'video_completion' ? {
          positionSeconds: 0, durationSeconds: 0, payloadJson: null,
        } : {}),
      } });
    }

    for (let start = 0; start < valid.length; start += 100) {
      const batch = valid.slice(start, start + 100);
      const keys = new Set(batch.map(({ item }) => JSON.stringify([item.itemType, item.itemId])));
      // PostgreSQL cannot update the same conflict key twice in one INSERT.
      // Preserve sequential ordering and per-item error reporting for duplicates.
      if (batch.length > 1 && keys.size === batch.length && typeof this.prisma.$executeRaw === 'function') {
        try {
          await writeWatchItemBatch(this.prisma, userId, batch.map(({ item }) => ({
            itemType: item.itemType, itemId: item.itemId,
            positionSeconds: Math.max(0, Math.round(item.positionSeconds || 0)),
            durationSeconds: Math.max(0, Math.round(item.durationSeconds || 0)),
            payloadJson: item.payloadJson ?? null, isDeleted: Boolean(item.isDeleted),
            clientUpdatedAt: new Date(this.clampTimestampMs(item.clientUpdatedAt)).toISOString(),
          })));
          continue;
        } catch {
          // Retry individually so one malformed item cannot discard the rest.
        }
      }
      for (const { item, index } of batch) {
        try {
          await this.upsertWatchItemAtomic(userId, item);
        } catch (err: any) {
          if (err?.code === 'P2003' || err?.status === 400 || err?.status === 404) {
            results[index].status = 'rejected';
          } else {
            this.logger.warn(`Watch item upsert retry (${item.itemType}:${item.itemId}): ${err?.message || err}`);
            results[index].status = 'retry';
          }
        }
      }
    }
    return { serverTime: Date.now(), results };
  }

  private async upsertWatchItemAtomic(userId: string, item: WatchItemInput) {
    const ts = new Date(this.clampTimestampMs(item.clientUpdatedAt));
    const positionSeconds = Math.max(0, Math.round(item.positionSeconds || 0));
    const durationSeconds = Math.max(0, Math.round(item.durationSeconds || 0));
    const isDeleted = Boolean(item.isDeleted);
    const payloadJson = item.payloadJson ?? null;

    if (typeof (this.prisma as any).$executeRaw === 'function') {
      await (this.prisma as any).$executeRaw(
        Prisma.sql`
          INSERT INTO "UserWatchItem" (
            "id", "userId", "itemType", "itemId",
            "positionSeconds", "durationSeconds", "payloadJson",
            "isDeleted", "clientUpdatedAt", "createdAt"
          )
          VALUES (
            ${randomUUID()}, ${userId}, ${item.itemType}, ${item.itemId},
            ${positionSeconds}, ${durationSeconds}, ${payloadJson},
            ${isDeleted}, ${ts}, NOW()
          )
          ON CONFLICT ("userId", "itemType", "itemId") DO UPDATE
          SET "positionSeconds" = EXCLUDED."positionSeconds",
              "durationSeconds" = EXCLUDED."durationSeconds",
              "payloadJson" = COALESCE(EXCLUDED."payloadJson", "UserWatchItem"."payloadJson"),
              "isDeleted" = EXCLUDED."isDeleted",
              "clientUpdatedAt" = EXCLUDED."clientUpdatedAt"
          WHERE "UserWatchItem"."clientUpdatedAt" <= EXCLUDED."clientUpdatedAt"
        `,
      );
      return;
    }

    const watchItemModel = (this.prisma as any).userWatchItem;
    if (!watchItemModel) return;

    if (typeof watchItemModel.createMany === 'function') {
      await watchItemModel.createMany({
        data: [
          {
            userId,
            itemType: item.itemType,
            itemId: item.itemId,
            positionSeconds,
            durationSeconds,
            payloadJson,
            isDeleted,
            clientUpdatedAt: ts,
          },
        ],
        skipDuplicates: true,
      });
    }

    if (typeof watchItemModel.updateMany === 'function') {
      await watchItemModel.updateMany({
        where: {
          userId,
          itemType: item.itemType,
          itemId: item.itemId,
          clientUpdatedAt: { lte: ts },
        },
        data: {
          positionSeconds,
          durationSeconds,
          ...(payloadJson !== null ? { payloadJson } : {}),
          isDeleted,
          clientUpdatedAt: ts,
        },
      });
    }
  }

  async getSyncState(userId: string, userEmail?: string | null) {
    const serverTime = Date.now();
    const watchItemModel = (this.prisma as any).userWatchItem;
    const subModel = (this.prisma as any).channelSubscription;
    const batch = typeof this.prisma.$queryRaw === 'function' ? loadWatchState(this.prisma, userId) : null;

    const [
      preferences,
      subRows,
      watchLaterRows,
      historyRows,
      favouriteVideoRows,
      favouriteShortRows,
      playheadRows,
      completionRows,
      audioRow,
      videoSearchRows,
    ] = await Promise.all([
      this.getPreferencesUncached(userId, userEmail),
      subModel?.findMany
        ? subModel.findMany({
            where: { userId },
            select: { channelId: true, isActive: true, clientUpdatedAt: true },
          })
        : Promise.resolve([]),
      batch ? batch.then(groups => groups.get('watch_later') ?? []) :
      watchItemModel?.findMany
        ? watchItemModel.findMany({
            where: { userId, itemType: 'watch_later' },
            orderBy: { clientUpdatedAt: 'desc' },
            take: 500,
          })
        : Promise.resolve([]),
      batch ? batch.then(groups => groups.get('video_history') ?? []) :
      watchItemModel?.findMany
        ? watchItemModel.findMany({
            where: { userId, itemType: 'video_history' },
            orderBy: { clientUpdatedAt: 'desc' },
            take: 100,
          })
        : Promise.resolve([]),
      batch ? batch.then(groups => groups.get('favourite_video') ?? []) :
      watchItemModel?.findMany
        ? watchItemModel.findMany({
            where: { userId, itemType: 'favourite_video' },
            orderBy: { clientUpdatedAt: 'desc' },
            take: 1000,
          })
        : Promise.resolve([]),
      batch ? batch.then(groups => groups.get('favourite_short') ?? []) :
      watchItemModel?.findMany
        ? watchItemModel.findMany({
            where: { userId, itemType: 'favourite_short' },
            orderBy: { clientUpdatedAt: 'desc' },
            take: 1000,
          })
        : Promise.resolve([]),
      batch ? batch.then(groups => groups.get('video_playhead') ?? []) :
      watchItemModel?.findMany
        ? watchItemModel.findMany({
            where: { userId, itemType: 'video_playhead', isDeleted: false },
            orderBy: { clientUpdatedAt: 'desc' },
            take: 200,
          })
        : Promise.resolve([]),
      batch ? batch.then(groups => groups.get('video_completion') ?? []) :
      watchItemModel?.findMany
        ? watchItemModel.findMany({
            where: { userId, itemType: 'video_completion' },
            select: { itemId: true, isDeleted: true, clientUpdatedAt: true },
            orderBy: { itemId: 'asc' },
          })
        : Promise.resolve([]),
      batch ? batch.then(groups => groups.get('audio_playback')?.[0] ?? null) :
      watchItemModel?.findFirst
        ? watchItemModel.findFirst({
            where: { userId, itemType: 'audio_playback', isDeleted: false },
            orderBy: { clientUpdatedAt: 'desc' },
          })
        : Promise.resolve(null),
      batch ? batch.then(groups => groups.get('video_search') ?? []) : Promise.resolve([]),
    ]);

    const subscriptions: string[] = [];
    const subscriptionTombstones: Record<string, number> = {};
    for (const row of subRows || []) {
      const ts = row.clientUpdatedAt ? new Date(row.clientUpdatedAt).getTime() : 0;
      if (row.isActive !== false) {
        subscriptions.push(row.channelId);
      } else {
        subscriptionTombstones[row.channelId] = ts;
      }
    }

    // Hydrate video metadata from Video table for active watch_later & video_history
    const activeVideoIds = Array.from(
      new Set<string>([
        ...(watchLaterRows || [])
          .filter((r: any) => !r.isDeleted)
          .map((r: any) => String(r.itemId)),
        ...(historyRows || [])
          .filter((r: any) => !r.isDeleted)
          .map((r: any) => String(r.itemId)),
        ...(favouriteVideoRows || [])
          .filter((r: any) => !r.isDeleted)
          .map((r: any) => String(r.itemId)),
        ...(favouriteShortRows || [])
          .filter((r: any) => !r.isDeleted)
          .map((r: any) => String(r.itemId)),
      ]),
    );

    const videoMap = new Map<string, any>();
    if (activeVideoIds.length > 0 && (this.prisma as any).video?.findMany) {
      const videos = await (this.prisma as any).video.findMany({
        where: { id: { in: activeVideoIds } },
        include: {
          channel: { select: { id: true, name: true, thumbnail: true } },
          group: { select: { id: true, name: true, iconName: true, iconColor: true } },
        },
      });
      for (const v of videos || []) {
        videoMap.set(v.id, v);
      }
    }

    const watchLater: any[] = [];
    const watchLaterTombstones: Record<string, number> = {};
    for (const row of watchLaterRows || []) {
      const ts = new Date(row.clientUpdatedAt).getTime();
      if (row.isDeleted) {
        watchLaterTombstones[row.itemId] = ts;
        continue;
      }
      const rawVideo = videoMap.get(row.itemId);
      const video = rawVideo ? this.serializeFavouriteVideo(rawVideo) : null;
      if (video) {
        watchLater.push({ video, updatedAt: ts });
      }
    }

    const videoHistory: any[] = [];
    const videoHistoryTombstones: Record<string, number> = {};
    for (const row of historyRows || []) {
      const ts = new Date(row.clientUpdatedAt).getTime();
      if (row.isDeleted) {
        videoHistoryTombstones[row.itemId] = ts;
        continue;
      }
      const rawVideo = videoMap.get(row.itemId);
      const video = rawVideo ? this.serializeFavouriteVideo(rawVideo) : null;
      if (video) {
        videoHistory.push({
          video,
          progressSeconds: row.positionSeconds || 0,
          durationSeconds: row.durationSeconds || 0,
          watchedAt: ts,
        });
      }
    }

    const favouriteVideos: any[] = [];
    const favouriteVideoTombstones: Record<string, number> = {};
    for (const row of favouriteVideoRows || []) {
      const ts = new Date(row.clientUpdatedAt).getTime();
      if (row.isDeleted) {
        favouriteVideoTombstones[row.itemId] = ts;
        continue;
      }
      const rawVideo = videoMap.get(row.itemId) ?? this.parseVideoSnapshot(row.payloadJson);
      const video = rawVideo ? this.serializeFavouriteVideo(rawVideo) : null;
      if (video) favouriteVideos.push({ video, favouriteAt: ts });
    }

    const favouriteShorts: any[] = [];
    const favouriteShortTombstones: Record<string, number> = {};
    for (const row of favouriteShortRows || []) {
      const ts = new Date(row.clientUpdatedAt).getTime();
      if (row.isDeleted) {
        favouriteShortTombstones[row.itemId] = ts;
        continue;
      }
      const rawVideo = videoMap.get(row.itemId) ?? this.parseVideoSnapshot(row.payloadJson);
      const video = rawVideo ? this.serializeFavouriteVideo(rawVideo) : null;
      if (video) favouriteShorts.push({ video, favouriteAt: ts });
    }

    const videoCompletedIds: string[] = [];
    const videoCompletionTimes: Record<string, number> = Object.create(null);
    const videoCompletionTombstones: Record<string, number> = Object.create(null);
    for (const row of completionRows ?? []) {
      const completedAt = new Date(row.clientUpdatedAt).getTime();
      if (row.isDeleted) {
        videoCompletionTombstones[row.itemId] = completedAt;
      } else {
        videoCompletedIds.push(row.itemId);
        videoCompletionTimes[row.itemId] = completedAt;
      }
    }
    const videoPlayheads: Record<string, {
      positionSeconds: number;
      durationSeconds?: number;
      updatedAt: number;
    }> = {};
    for (const row of playheadRows || []) {
      videoPlayheads[row.itemId] = {
        positionSeconds: row.positionSeconds || 0,
        ...(row.durationSeconds > 0 ? { durationSeconds: row.durationSeconds } : {}),
        updatedAt: new Date(row.clientUpdatedAt).getTime(),
      };
    }

    // Legacy fallback if UserWatchItem has no rows yet
    let audioPlayback = audioRow
      ? {
          trackId: audioRow.itemId === 'audio' ? undefined : audioRow.itemId,
          positionSeconds: audioRow.positionSeconds || 0,
          durationSeconds: audioRow.durationSeconds || 0,
          payloadJson: audioRow.payloadJson,
          updatedAt: new Date(audioRow.clientUpdatedAt).getTime(),
        }
      : null;

    if (!audioPlayback && (this.prisma as any).userPlayback?.findFirst) {
      const legacyAudio = await this.getLegacyPlaybackRow(userId, userEmail, 'audio');
      if (legacyAudio) {
        audioPlayback = {
          trackId: legacyAudio.trackId,
          positionSeconds: legacyAudio.positionSeconds || 0,
          durationSeconds: legacyAudio.durationSeconds || 0,
          payloadJson: legacyAudio.payloadJson,
          updatedAt: new Date(legacyAudio.updatedAt).getTime(),
        };
      }
    }

    const playlistSlice = this.userPlaylistsService
      ? await this.userPlaylistsService.getPlaylistsSyncSlice(userId, videoMap)
      : { playlists: [], playlistTombstones: {} };

    return {
      serverTime,
      preferences,
      subscriptions,
      subscriptionTombstones,
      watchLater,
      watchLaterTombstones,
      playlists: playlistSlice.playlists,
      playlistTombstones: playlistSlice.playlistTombstones,
      videoHistory,
      videoHistoryTombstones,
      favouriteVideos,
      favouriteVideoTombstones,
      favouriteShorts,
      favouriteShortTombstones,
      videoPlayheads,
      videoCompletedIds,
      videoCompletionTimes,
      videoCompletionTombstones,
      audioPlayback,
      videoSearches: (() => {
        const items: Array<{ query: string; updatedAt: number }> = [];
        for (const row of videoSearchRows || []) {
          if (row.isDeleted) continue;
          const ts = row.clientUpdatedAt ? new Date(row.clientUpdatedAt).getTime() : 0;
          const parsed = this.parseVideoSnapshot(row.payloadJson);
          const query = typeof parsed?.query === 'string' && parsed.query.trim()
            ? parsed.query.trim()
            : row.itemId;
          if (query) items.push({ query, updatedAt: ts });
        }
        return items;
      })(),
      videoSearchTombstones: (() => {
        const tombstones: Record<string, number> = {};
        for (const row of videoSearchRows || []) {
          if (!row.isDeleted) continue;
          const ts = row.clientUpdatedAt ? new Date(row.clientUpdatedAt).getTime() : 0;
          tombstones[row.itemId] = ts;
        }
        return tombstones;
      })(),
    };
  }

  private parseVideoSnapshot(payloadJson?: string | null): any | null {
    if (!payloadJson) return null;
    try {
      const parsed = JSON.parse(payloadJson);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }

  private serializeFavouriteVideo(video: any) {
    return {
      id: String(video.id ?? ''),
      type: String(video.type ?? 'VIDEO'),
      mediaKind: video.mediaKind ?? 'VIDEO',
      title: video.title ?? '',
      description: video.description ?? undefined,
      thumbnailUrl: video.thumbnailUrl ?? video.thumbnail ?? '',
      channelId: video.channelId ?? '',
      channelTitle: video.channelTitle ?? video.channelName ?? video.channel?.name ?? 'Channel',
      channelAvatarUrl: video.channelAvatarUrl ?? video.channelThumbnail ?? video.channel?.thumbnail ?? undefined,
      subscriberCount: video.subscriberCount ?? video.channelSubscriberCount ?? undefined,
      groupId: video.groupId ?? video.group?.id ?? undefined,
      groupName: video.groupName ?? video.group?.name ?? undefined,
      groupIconName: video.groupIconName ?? video.group?.iconName ?? undefined,
      groupIconColor: video.groupIconColor ?? video.group?.iconColor ?? undefined,
      viewCount: Number(video.viewCount ?? 0),
      publishedAt: video.publishedAt ?? new Date(0).toISOString(),
      duration: video.duration ?? '0:00',
      streamUrl: video.streamUrl ?? video.stream_url ?? undefined,
      sourceVideoId: video.sourceVideoId ?? undefined,
      clipStartTime: video.clipStartTime ?? undefined,
      clipEndTime: video.clipEndTime ?? undefined,
      cropOffsetX: video.cropOffsetX ?? undefined,
      isLive: Boolean(video.isLive ?? video.is_live ?? false),
    };
  }

  private async getLegacyPlaybackRow(
    userId?: string | null,
    userEmail?: string | null,
    mediaType = 'audio',
  ) {
    const userPlayback = (this.prisma as any).userPlayback;
    if (!userPlayback) return null;
    const lookupOr: any[] = [];
    if (userId) lookupOr.push({ userId }, { userEmail: userId });
    if (userEmail) lookupOr.push({ userEmail: userEmail.trim().toLowerCase() });
    if (lookupOr.length === 0) return null;

    return userPlayback.findFirst
      ? userPlayback.findFirst({
          where: { mediaType, OR: lookupOr },
          orderBy: { updatedAt: 'desc' },
        })
      : userPlayback.findUnique({
          where: {
            userEmail_mediaType: {
              userEmail: (userEmail || userId || '').trim().toLowerCase(),
              mediaType,
            },
          },
        });
  }

  async savePlayback(data: {
    userId: string;
    userEmail?: string;
    deviceId?: string;
    mediaType?: string;
    trackId: string;
    seriesId?: string;
    title?: string;
    speaker?: string;
    coverUrl?: string;
    audioUrl?: string;
    positionSeconds: number;
    durationSeconds: number;
    payloadJson?: string;
    updatedAt?: string;
  }) {
    const userId = (data.userId || '').trim();
    const email = (data.userEmail || '').trim().toLowerCase();
    const mediaType = (data.mediaType || 'audio').toLowerCase();

    if (!userId || !data.trackId) {
      return { success: false, message: 'userId and trackId are required' };
    }

    await this.ensureUser({ id: userId, email });
    const tsMs = this.clampTimestampMs(data.updatedAt);

    // Delegate to UserWatchItem for unified cross-version sync
    if (mediaType === 'audio') {
      await this.upsertWatchItemAtomic(userId, {
        itemType: 'audio_playback',
        itemId: 'audio',
        positionSeconds: data.positionSeconds,
        durationSeconds: data.durationSeconds,
        payloadJson: data.payloadJson ?? null,
        isDeleted: false,
        clientUpdatedAt: tsMs,
      });
    } else if (mediaType === 'video') {
      await this.upsertWatchItemAtomic(userId, {
        itemType: 'video_playhead',
        itemId: data.trackId,
        positionSeconds: data.positionSeconds,
        durationSeconds: data.durationSeconds,
        isDeleted: false,
        clientUpdatedAt: tsMs,
      });
    } else if (mediaType === 'video_playheads' && data.payloadJson) {
      try {
        const parsed = JSON.parse(data.payloadJson) as Record<string, any>;
        for (const [vid, entry] of Object.entries(parsed || {})) {
          await this.upsertWatchItemAtomic(userId, {
            itemType: 'video_playhead',
            itemId: vid,
            positionSeconds: entry?.positionSeconds || 0,
            durationSeconds: 0,
            isDeleted: false,
            clientUpdatedAt: entry?.updatedAt || tsMs,
          });
        }
      } catch {
        // ignore malformed legacy payload
      }
    }

    const updatedAtDate = new Date(tsMs);
    const record = {
      userId,
      userEmail: email || null,
      deviceId: data.deviceId || null,
      mediaType,
      trackId: data.trackId,
      seriesId: data.seriesId || null,
      title: data.title || null,
      speaker: data.speaker || null,
      coverUrl: data.coverUrl || null,
      audioUrl: data.audioUrl || null,
      positionSeconds: Math.max(0, Math.round(data.positionSeconds || 0)),
      durationSeconds: Math.max(0, Math.round(data.durationSeconds || 0)),
      payloadJson: data.payloadJson || null,
      updatedAt: updatedAtDate,
    };

    try {
      const userPlayback = (this.prisma as any).userPlayback;
      if (userPlayback) {
        const existing = await this.getLegacyPlaybackRow(userId, email, mediaType);
        if (existing) {
          if (new Date(existing.updatedAt).getTime() <= tsMs) {
            await userPlayback.update({
              where: { id: existing.id },
              data: {
                ...record,
                userEmail: email || existing.userEmail || userId,
                updatedAt: updatedAtDate,
              },
            });
          }
        } else {
          await userPlayback.upsert({
            where: {
              userEmail_mediaType: {
                userEmail: email || userId,
                mediaType,
              },
            },
            update: {
              ...record,
              userEmail: email || userId,
              updatedAt: updatedAtDate,
            },
            create: {
              ...record,
              userEmail: email || userId,
              updatedAt: updatedAtDate,
            },
          });
        }
      }
    } catch (e) {
      this.logger.warn(`Database playback upsert non-critical fallback: ${e}`);
    }

    return { success: true, playback: record };
  }

  async getPlayback(query: { userId?: string; userEmail?: string; mediaType?: string }) {
    const userId = (query.userId || '').trim();
    const email = (query.userEmail || '').trim().toLowerCase();
    const mediaType = (query.mediaType || 'audio').toLowerCase();

    if (!userId && !email) {
      return null;
    }

    if (userId && mediaType === 'audio' && (this.prisma as any).userWatchItem?.findFirst) {
      const row = await (this.prisma as any).userWatchItem.findFirst({
        where: { userId, itemType: 'audio_playback', isDeleted: false },
        orderBy: { clientUpdatedAt: 'desc' },
      });
      if (row) {
        let parsedTrackId = row.itemId === 'audio' ? '' : row.itemId;
        if (!parsedTrackId && row.payloadJson) {
          try {
            parsedTrackId = JSON.parse(row.payloadJson)?.id || '';
          } catch {}
        }
        return {
          userId,
          userEmail: email || null,
          mediaType: 'audio',
          trackId: parsedTrackId,
          positionSeconds: row.positionSeconds,
          durationSeconds: row.durationSeconds,
          payloadJson: row.payloadJson,
          updatedAt: row.clientUpdatedAt,
        };
      }
    }

    try {
      const row = await this.getLegacyPlaybackRow(userId, email, mediaType);
      if (row) return row;
    } catch (e) {
      this.logger.warn(`Database playback query non-critical fallback: ${e}`);
    }

    return null;
  }
}
