import { isDeepStrictEqual } from 'node:util';

// Sync updates contain plain values. Normalize JSON the same way it is stored
// by Prisma, including omission of undefined properties in extracted metadata.
export function changedSyncFields(
  existing: object,
  desired: Record<string, unknown>,
): Record<string, unknown> {
  const current = existing as Record<string, unknown>;
  const changes: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(desired)) {
    if (value === undefined) continue;
    const stored = key === 'metadata' ? JSON.parse(JSON.stringify(value)) : value;
    if (!isDeepStrictEqual(current[key], stored)) changes[key] = stored;
  }
  return changes;
}

export const VIDEO_SYNC_NAMESPACES = ['videos', 'channels', 'video-search'] as const;

// A sweep shares one batch. Flush new uploads at the end of each page and
// bound the delay for edits during long imports. Live WebSub remains immediate.
export class SyncInvalidationBatch {
  private count = 0;
  private firstChangeAt = 0;
  private hasNew = false;

  constructor(
    private readonly invalidate: (...namespaces: string[]) => Promise<void>,
    private readonly now: () => number = Date.now,
  ) {}

  async record(isNew = false): Promise<void> {
    if (this.count === 0) this.firstChangeAt = this.now();
    this.count++;
    this.hasNew ||= isNew;
    await this.flushIfDue();
  }

  async flushIfDue(): Promise<void> {
    if (this.count && (this.count >= 50 || this.now() - this.firstChangeAt >= 2000)) {
      await this.flush();
    }
  }

  async flushNew(): Promise<void> {
    if (this.hasNew) await this.flush();
  }

  async flush(): Promise<void> {
    if (!this.count) return;
    this.count = 0;
    this.hasNew = false;
    await this.invalidate(...VIDEO_SYNC_NAMESPACES);
  }
}

// Include every field compared by the sync and every vector input field.
// Avoid transferring unrelated video data on every scheduled sync.
export const SYNC_VIDEO_SELECT = {
  id: true, title: true, description: true, thumbnail: true, channelId: true,
  channelName: true, channelThumbnail: true, channelSubscriberCount: true,
  publishedAt: true, duration: true, hasCaptions: true, viewCount: true,
  tags: true, category: true, metadata: true, type: true, mediaKind: true,
  curatedAt: true, groupId: true, creatorUserId: true, creatorName: true,
  creatorEmail: true, sourceVideoId: true, clipStartTime: true, clipEndTime: true,
  cropOffsetX: true,
} as const;
