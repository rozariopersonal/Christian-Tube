export type AudioRepeatMode = 'off' | 'all' | 'one';

export type AudioSleepTimerMode = 'off' | '15m' | '30m' | '45m' | '60m' | 'endOfTrack';

export type AudioDrawerTab = 'upnext' | 'scripture' | 'related' | null;

export type UnifiedMediaType = 'audio' | 'video';

export interface AudioScriptureRef {
  book: string;
  chapter?: number;
  verseStart?: number;
  verseEnd?: number;
  label?: string;
}

export interface AudioTrack {
  id: string;
  title: string;
  seriesId: string;
  seriesTitle: string;
  durationSeconds: number;
  audioUrl: string;
  streamUrl?: string;
  coverUrl?: string;
  thumbnailUrl?: string;
  language?: string;
  category?: string;
  channelId?: string;
  channelName?: string;
  channelAvatarUrl?: string;
  youtubeId?: string;
  description?: string;
  trackNumber?: number;
  publishedAt?: string;
  scriptureRefs?: AudioScriptureRef[];
  isPlayed?: boolean;
  queueEntryId?: string;
}

export interface AudioQueueEntry extends AudioTrack {
  queueEntryId: string;
}

export interface AudioSeries {
  id: string;
  title: string;
  description: string;
  coverUrl?: string;
  trackCount: number;
  totalDurationSeconds?: number;
  category: string;
  language: string;
  channelId?: string;
  channelName?: string;
  channelAvatarUrl?: string;
  featured?: boolean;
  updatedAt?: string;
  tracks: AudioTrack[];
}

export interface AudioEditorialCollection {
  id: string;
  slug?: string;
  title: string;
  subtitle?: string;
  description?: string;
  coverUrl?: string;
  language?: string;
  seriesIds?: string[];
  trackIds?: string[];
  series?: AudioSeries[];
  tracks?: AudioTrack[];
  itemCount?: number;
}

export interface AudioCatalog {
  series: AudioSeries[];
  featured?: AudioSeries[];
  collections?: AudioEditorialCollection[];
  categories?: string[];
  languages?: string[];
  totalSeries?: number;
  totalTracks?: number;
}

export interface AudioBrowseParams {
  language?: string;
  category?: string;
  channelId?: string;
  sort?: 'featured' | 'recent' | 'az' | 'duration';
  cursor?: string;
  limit?: number;
}

export interface AudioBrowseResponse {
  series: AudioSeries[];
  tracks?: AudioTrack[];
  nextCursor?: string | null;
  total?: number;
}

export interface AudioSearchParams {
  q: string;
  language?: string;
  category?: string;
  channelId?: string;
  limit?: number;
  offset?: number;
}

export interface AudioSearchResponse {
  query: string;
  series: AudioSeries[];
  tracks: AudioTrack[];
  collections?: AudioEditorialCollection[];
  total?: number;
}

export interface AudioStreamResolution {
  trackId: string;
  streamUrl: string;
  fallbackUrls?: string[];
  expiresAt?: number;
  mimeType?: string;
  source?: string;
}

export interface UnifiedPlaylistItem {
  id: string;
  mediaType: UnifiedMediaType;
  itemId: string;
  position: number;
  addedAt?: number;
  title?: string;
  subtitle?: string;
  thumbnailUrl?: string;
  durationSeconds?: number;
  track?: AudioTrack;
  video?: Record<string, unknown>;
}

export interface UnifiedPlaylist {
  id: string;
  title: string;
  description?: string | null;
  coverUrl?: string | null;
  itemCount: number;
  items: UnifiedPlaylistItem[];
  createdAt?: number;
  updatedAt: number;
}

export function normalizeAudioTrack(raw: Record<string, unknown>): AudioTrack {
  const track: AudioTrack = {
    id: String(raw['id'] ?? ''),
    title: String(raw['title'] ?? ''),
    seriesId: String(raw['seriesId'] ?? raw['series_id'] ?? ''),
    seriesTitle: String(raw['seriesTitle'] ?? raw['series_title'] ?? ''),
    durationSeconds: Number(raw['durationSeconds'] ?? raw['duration_seconds'] ?? 0) || 0,
    audioUrl: String(raw['audioUrl'] ?? raw['audio_url'] ?? ''),
  };

  if (typeof raw['streamUrl'] === 'string' && raw['streamUrl']) {
    track.streamUrl = raw['streamUrl'];
  } else if (typeof raw['stream_url'] === 'string' && raw['stream_url']) {
    track.streamUrl = raw['stream_url'];
  }
  if (typeof raw['coverUrl'] === 'string' && raw['coverUrl']) {
    track.coverUrl = raw['coverUrl'];
  } else if (typeof raw['cover_url'] === 'string' && raw['cover_url']) {
    track.coverUrl = raw['cover_url'];
  }
  if (typeof raw['thumbnailUrl'] === 'string' && raw['thumbnailUrl']) {
    track.thumbnailUrl = raw['thumbnailUrl'];
  } else if (typeof raw['thumbnail_url'] === 'string' && raw['thumbnail_url']) {
    track.thumbnailUrl = raw['thumbnail_url'];
  }
  if (typeof raw['language'] === 'string' && raw['language']) {
    track.language = raw['language'];
  }
  if (typeof raw['category'] === 'string' && raw['category']) {
    track.category = raw['category'];
  }
  if (typeof raw['channelId'] === 'string' && raw['channelId']) {
    track.channelId = raw['channelId'];
  } else if (typeof raw['channel_id'] === 'string' && raw['channel_id']) {
    track.channelId = raw['channel_id'];
  }
  if (typeof raw['channelName'] === 'string' && raw['channelName']) {
    track.channelName = raw['channelName'];
  } else if (typeof raw['channel_name'] === 'string' && raw['channel_name']) {
    track.channelName = raw['channel_name'];
  }
  if (typeof raw['channelAvatarUrl'] === 'string' && raw['channelAvatarUrl']) {
    track.channelAvatarUrl = raw['channelAvatarUrl'];
  }
  if (typeof raw['youtubeId'] === 'string' && raw['youtubeId']) {
    track.youtubeId = raw['youtubeId'];
  } else if (typeof raw['youtube_id'] === 'string' && raw['youtube_id']) {
    track.youtubeId = raw['youtube_id'];
  }
  if (typeof raw['description'] === 'string' && raw['description']) {
    track.description = raw['description'];
  }
  if (typeof raw['trackNumber'] === 'number') {
    track.trackNumber = raw['trackNumber'];
  } else if (typeof raw['track_number'] === 'number') {
    track.trackNumber = raw['track_number'];
  }
  if (typeof raw['publishedAt'] === 'string' && raw['publishedAt']) {
    track.publishedAt = raw['publishedAt'];
  }
  if (Array.isArray(raw['scriptureRefs'])) {
    track.scriptureRefs = raw['scriptureRefs'] as AudioScriptureRef[];
  }
  if (typeof raw['isPlayed'] === 'boolean') {
    track.isPlayed = raw['isPlayed'];
  }
  if (typeof raw['queueEntryId'] === 'string' && raw['queueEntryId']) {
    track.queueEntryId = raw['queueEntryId'];
  }

  return track;
}

export function normalizeAudioSeries(raw: Record<string, unknown>): AudioSeries {
  const rawTracks = Array.isArray(raw['tracks']) ? raw['tracks'] : [];
  const tracks = rawTracks
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
    .map((t) => normalizeAudioTrack(t));

  const series: AudioSeries = {
    id: String(raw['id'] ?? ''),
    title: String(raw['title'] ?? ''),
    description: String(raw['description'] ?? ''),
    trackCount: Number(raw['trackCount'] ?? raw['track_count'] ?? tracks.length) || 0,
    category: String(raw['category'] ?? ''),
    language: String(raw['language'] ?? 'en'),
    tracks,
  };

  if (typeof raw['coverUrl'] === 'string' && raw['coverUrl']) {
    series.coverUrl = raw['coverUrl'];
  } else if (typeof raw['cover_url'] === 'string' && raw['cover_url']) {
    series.coverUrl = raw['cover_url'];
  }
  if (typeof raw['totalDurationSeconds'] === 'number') {
    series.totalDurationSeconds = raw['totalDurationSeconds'];
  }
  if (typeof raw['channelId'] === 'string' && raw['channelId']) {
    series.channelId = raw['channelId'];
  } else if (typeof raw['channel_id'] === 'string' && raw['channel_id']) {
    series.channelId = raw['channel_id'];
  }
  if (typeof raw['channelName'] === 'string' && raw['channelName']) {
    series.channelName = raw['channelName'];
  } else if (typeof raw['channel_name'] === 'string' && raw['channel_name']) {
    series.channelName = raw['channel_name'];
  }
  if (typeof raw['channelAvatarUrl'] === 'string' && raw['channelAvatarUrl']) {
    series.channelAvatarUrl = raw['channelAvatarUrl'];
  }
  if (typeof raw['featured'] === 'boolean') {
    series.featured = raw['featured'];
  }
  if (typeof raw['updatedAt'] === 'string' && raw['updatedAt']) {
    series.updatedAt = raw['updatedAt'];
  }

  return series;
}

export function formatDuration(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}
