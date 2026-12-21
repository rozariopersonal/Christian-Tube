export interface NotificationPreferences {
  readonly channelUploads: boolean;
  readonly contentNotices: boolean;
  readonly wordFeedReminders: boolean;
  readonly inAppBadges: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  channelUploads: true,
  contentNotices: true,
  wordFeedReminders: false,
  inAppBadges: true,
};

export interface ArticleNoticeTarget {
  readonly id: string;
  readonly language: string;
  readonly revision?: string | null;
}

export interface AudioNoticeTarget {
  readonly seriesId: string;
  readonly trackId?: string | null;
  readonly revision?: string | null;
}

export interface ContentNotice {
  readonly id: string;
  readonly kind: string;
  readonly title: string;
  readonly body: string;
  readonly publishedAt: string;
  readonly channelId?: string | null;
  readonly channelName?: string | null;
  readonly channelThumbnail?: string | null;
  readonly article?: ArticleNoticeTarget | null;
  readonly audio?: AudioNoticeTarget | null;
}

export interface UserNotificationItem {
  readonly videoId: string;
  readonly title: string;
  readonly thumbnail?: string | null;
  readonly duration?: string | null;
  readonly publishedAt: string;
  readonly type: string;
  readonly mediaKind: string;
  readonly channelId?: string | null;
  readonly channelName: string;
  readonly channelThumbnail?: string | null;
  readonly route: string;
  readonly isRead: boolean;
  readonly notice?: ContentNotice | null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function safeHttpsThumbnail(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 512) return null;
  try {
    const uri = new URL(value);
    if (uri.protocol !== 'https:' || uri.username || uri.password) return null;
    const allowedHosts = new Set([
      'yt3.ggpht.com',
      'yt3.googleusercontent.com',
      'i.ytimg.com',
      'img.youtube.com',
    ]);
    return allowedHosts.has(uri.hostname) ? uri.toString() : null;
  } catch {
    return null;
  }
}

const ARTICLE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const ARTICLE_LANG_RE = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/;
const AUDIO_ID_RE = /^[a-z0-9_-]{1,249}$/;
const GIT_REV_RE = /^[a-f0-9]{40}$/;

function parseArticleNoticeTarget(rec: Record<string, unknown>): ArticleNoticeTarget | null {
  const id = rec['articleId'];
  const language = rec['language'];
  const revision = rec['revision'];
  if (
    typeof id !== 'string' ||
    !ARTICLE_ID_RE.test(id) ||
    typeof language !== 'string' ||
    !ARTICLE_LANG_RE.test(language) ||
    language.length > 32
  ) {
    return null;
  }
  if (revision !== undefined && revision !== null) {
    if (typeof revision !== 'string' || !GIT_REV_RE.test(revision)) return null;
  }
  return {
    id,
    language,
    revision: typeof revision === 'string' ? revision : null,
  };
}

function parseAudioNoticeTarget(rec: Record<string, unknown>): AudioNoticeTarget | null {
  const seriesId = rec['seriesId'];
  const trackId = rec['trackId'];
  const revision = rec['revision'];
  if (typeof seriesId !== 'string' || !AUDIO_ID_RE.test(seriesId)) {
    return null;
  }
  if (trackId !== undefined && trackId !== null) {
    if (typeof trackId !== 'string' || !AUDIO_ID_RE.test(trackId)) return null;
  }
  if (revision !== undefined && revision !== null) {
    if (typeof revision !== 'string' || !GIT_REV_RE.test(revision)) return null;
  }
  return {
    seriesId,
    trackId: typeof trackId === 'string' ? trackId : null,
    revision: typeof revision === 'string' ? revision : null,
  };
}

export function parseContentNotice(raw: unknown): ContentNotice | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  if (rec['schemaVersion'] !== 1 && rec['schemaVersion'] !== '1') return null;
  const id = rec['noticeId'] ?? rec['id'];
  const kind = rec['kind'];
  const title = rec['title'];
  const body = rec['body'];
  const publishedAt = typeof rec['publishedAt'] === 'string' ? rec['publishedAt'] : '';
  if (
    typeof id !== 'string' ||
    !id.trim() ||
    typeof kind !== 'string' ||
    typeof title !== 'string' ||
    !title.trim() ||
    typeof body !== 'string' ||
    !publishedAt ||
    Number.isNaN(Date.parse(publishedAt))
  ) {
    return null;
  }
  return {
    id,
    kind,
    title,
    body,
    publishedAt,
    channelId: typeof rec['channelId'] === 'string' ? rec['channelId'] : null,
    channelName: typeof rec['channelName'] === 'string' ? rec['channelName'] : null,
    channelThumbnail:
      kind === 'channel_added' ? safeHttpsThumbnail(rec['channelThumbnail']) : null,
    article: kind === 'article_added' ? parseArticleNoticeTarget(rec) : null,
    audio: kind === 'audio_added' ? parseAudioNoticeTarget(rec) : null,
  };
}

export function notificationFromNotice(notice: ContentNotice, isRead = false): UserNotificationItem {
  const route =
    notice.kind === 'channel_added' && notice.channelId
      ? `/channels/${notice.channelId}`
      : notice.kind === 'article_added'
        ? notice.article
          ? `/article/${encodeURIComponent(notice.article.id)}?lang=${encodeURIComponent(notice.article.language)}`
          : '/articles'
        : notice.kind === 'audio_added'
          ? notice.audio
            ? `/audio/series/${encodeURIComponent(notice.audio.seriesId)}`
            : '/audio'
          : '';
  return {
    videoId: `notice:${notice.id}`,
    title: notice.title,
    publishedAt: notice.publishedAt,
    type: 'NOTICE',
    mediaKind: 'NOTICE',
    channelId: notice.channelId ?? null,
    channelName: notice.channelName ?? '',
    channelThumbnail: notice.channelThumbnail ?? null,
    route,
    isRead,
    notice,
  };
}

export function parseNotificationItem(raw: unknown): UserNotificationItem | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  if (rec['notice']) {
    const notice = parseContentNotice(rec['notice']);
    if (notice) return notificationFromNotice(notice, rec['isRead'] === true);
  }
  const videoId = rec['videoId'] !== undefined && rec['videoId'] !== null ? String(rec['videoId']) : '';
  if (!videoId) return null;
  const type = typeof rec['type'] === 'string' ? rec['type'] : 'VIDEO';
  const mediaKind = typeof rec['mediaKind'] === 'string' ? rec['mediaKind'] : 'VIDEO';
  const isShort = type === 'SHORT' || mediaKind === 'SHORT';
  const rawRoute = typeof rec['route'] === 'string' ? rec['route'].trim() : '';
  const publishedAt =
    typeof rec['publishedAt'] === 'string' && !Number.isNaN(Date.parse(rec['publishedAt']))
      ? rec['publishedAt']
      : new Date().toISOString();
  return {
    videoId,
    title: typeof rec['title'] === 'string' && rec['title'].trim() ? rec['title'] : 'New Video',
    thumbnail: typeof rec['thumbnail'] === 'string' ? rec['thumbnail'] : null,
    duration: typeof rec['duration'] === 'string' ? rec['duration'] : null,
    publishedAt,
    type,
    mediaKind,
    channelId: typeof rec['channelId'] === 'string' ? rec['channelId'] : null,
    channelName: typeof rec['channelName'] === 'string' ? rec['channelName'] : 'Channel',
    channelThumbnail: typeof rec['channelThumbnail'] === 'string' ? rec['channelThumbnail'] : null,
    route: rawRoute || (isShort ? `/shorts?id=${videoId}` : `/watch/${videoId}`),
    isRead: rec['isRead'] === true,
    notice: null,
  };
}

export function formatRelativeTime(publishedAt: string | Date, nowMs = Date.now()): string {
  const ts = typeof publishedAt === 'string' ? Date.parse(publishedAt) : publishedAt.getTime();
  if (Number.isNaN(ts)) return '';
  const diffMinutes = Math.floor((nowMs - ts) / 60_000);
  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return `${Math.floor(diffDays / 7)}w ago`;
}
