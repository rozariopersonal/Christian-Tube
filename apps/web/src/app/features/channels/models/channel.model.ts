import { decodeHtmlEntities } from '../../../shared/utils/html-entities';

export interface Channel {
  id: string;
  title: string;
  description?: string;
  avatarUrl: string;
  bannerUrl?: string;
  subscriberCount: number;
  videoCount: number;
  isSubscribed: boolean;
  language?: string;
  languages?: string[];
  hasShorts: boolean;
  isActive: boolean;
}

export interface ChannelRequest {
  id: string;
  channelName: string;
  channelUrl: string;
  notes?: string;
  submittedBy: string;
  status: string;
  createdAt?: string;
}

export interface YouTubeChannelResult {
  id: string;
  name: string;
  handle?: string;
  description?: string;
  thumbnail?: string;
  subscriberCount?: number | null;
  videoCount?: number | null;
  isExisting: boolean;
  isSynthetic?: boolean;
}

export interface ChannelActionResult {
  ok: boolean;
  error?: string;
}

export function normalizeChannelRequest(
  raw: Record<string, unknown>,
): ChannelRequest {
  const channelUrl = String(raw['channelUrl'] ?? raw['channel_url'] ?? '');
  const notes = raw['notes'] ? String(raw['notes']) : undefined;
  const rawName = raw['channelName'] ?? raw['channel_name'];
  const channelName = decodeHtmlEntities(
    rawName
      ? String(rawName)
      : notes || channelUrl || 'Channel Request',
  );
  return {
    id: String(raw['id'] ?? raw['_id'] ?? ''),
    channelName,
    channelUrl,
    notes: notes ? decodeHtmlEntities(notes) : undefined,
    submittedBy: String(raw['submittedBy'] ?? raw['submitted_by'] ?? 'Anonymous'),
    status: String(raw['status'] ?? 'PENDING').toUpperCase(),
    createdAt: raw['createdAt'] ? String(raw['createdAt']) : undefined,
  };
}

export function normalizeYouTubeChannelResult(
  raw: Record<string, unknown>,
): YouTubeChannelResult {
  const rawSubs = raw['subscriberCount'];
  const parsedSubs =
    rawSubs === null || rawSubs === undefined || rawSubs === ''
      ? null
      : Number(rawSubs);
  const rawVids = raw['videoCount'];
  const parsedVids =
    rawVids === null || rawVids === undefined || rawVids === ''
      ? null
      : Number(rawVids);
  return {
    id: String(raw['id'] ?? ''),
    name: decodeHtmlEntities(String(raw['name'] ?? raw['title'] ?? 'YouTube Channel')),
    handle: raw['handle'] ? String(raw['handle']) : undefined,
    description: raw['description']
      ? decodeHtmlEntities(String(raw['description']))
      : undefined,
    thumbnail: raw['thumbnail'] ? String(raw['thumbnail']) : undefined,
    subscriberCount:
      parsedSubs !== null && Number.isFinite(parsedSubs) ? parsedSubs : null,
    videoCount:
      parsedVids !== null && Number.isFinite(parsedVids) ? parsedVids : null,
    isExisting: Boolean(raw['isExisting']),
    isSynthetic: Boolean(raw['isSynthetic']),
  };
}

function parseChannelLanguages(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' && typeof item !== 'number') continue;
    const trimmed = String(item).trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out.length > 0 ? out : undefined;
}

export function channelLanguageCodes(
  channel: Pick<Channel, 'language' | 'languages'>,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (raw?: string) => {
    const trimmed = raw?.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(trimmed);
  };
  if (channel.languages) {
    for (const lang of channel.languages) add(lang);
  }
  add(channel.language);
  return out;
}

export function normalizeChannel(raw: Record<string, unknown>): Channel {
  const rawHasShorts = raw['hasShorts'] ?? raw['has_shorts'];
  const languages = parseChannelLanguages(raw['languages']);
  const language = raw['language']
    ? String(raw['language']).trim() || undefined
    : languages?.[0];
  return {
    id: String(raw['id'] ?? raw['channelId'] ?? raw['_id'] ?? ''),
    title: decodeHtmlEntities(
      String(raw['title'] ?? raw['name'] ?? raw['channelTitle'] ?? 'Channel'),
    ),
    description: raw['description']
      ? decodeHtmlEntities(String(raw['description']))
      : undefined,
    avatarUrl: String(
      raw['avatarUrl'] ??
        raw['thumbnail'] ??
        raw['avatar_url'] ??
        raw['thumbnailUrl'] ??
        '',
    ),
    bannerUrl:
      raw['bannerUrl'] ?? raw['banner_url']
        ? String(raw['bannerUrl'] ?? raw['banner_url'])
        : undefined,
    subscriberCount:
      Number(raw['subscriberCount'] ?? raw['subscriber_count'] ?? 0) || 0,
    videoCount: Number(raw['videoCount'] ?? raw['video_count'] ?? 0) || 0,
    isSubscribed: Boolean(raw['isSubscribed'] ?? raw['is_subscribed'] ?? false),
    language,
    languages,
    hasShorts:
      rawHasShorts === true ||
      rawHasShorts === 1 ||
      rawHasShorts === 'true' ||
      rawHasShorts === '1' ||
      (Number(raw['shortsCount'] ?? 0) || 0) > 0,
    isActive: raw['isActive'] !== false && raw['is_active'] !== false,
  };
}
