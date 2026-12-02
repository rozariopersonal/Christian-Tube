export const AUDIO_CAPABILITIES = {
  supportsPlaylists: true,
  supportedPreferenceFields: [
    'audioNavigationPlayback',
    'audioPlaybackSpeed',
    'audioHistoryClearBefore',
    'videoBackgroundAudioHandoff',
  ] as const,
  supportedUserItemTypes: [
    'audio_playback',
    'audio_history',
    'audio_playhead',
    'audio_like',
    'video_like',
    'audio_listen_later',
    'audio_saved_series',
    'watch_later',
    'video_history',
    'video_playhead',
  ] as const,
};

export const AUDIO_SCOPES = [
  'all',
  'following',
  'sermon',
  'bibleTeaching',
  'song',
  'channel',
] as const;

export type AudioScope = (typeof AUDIO_SCOPES)[number];

export const VALID_CONTENT_KINDS = [
  'sermon',
  'bibleTeaching',
  'song',
  'other',
] as const;

export type AudioContentKind = (typeof VALID_CONTENT_KINDS)[number];

export const VALID_COLLECTION_TYPES = ['series', 'album', 'archive'] as const;
export type AudioCollectionType = (typeof VALID_COLLECTION_TYPES)[number];

export interface ScriptureReference {
  bookId: number;
  bookCode: string;
  bookName: string;
  startChapter?: number | null;
  startVerse?: number | null;
  endChapter?: number | null;
  endVerse?: number | null;
  label: string;
}

export interface ParsedScriptureQuery {
  bookId: number;
  bookCode: string;
  bookName: string;
  chapter?: number;
  verse?: number;
  matchTokens: string[];
}

export interface AudioTrackDto {
  id: string;
  seriesId: string;
  seriesTitle: string;
  title: string;
  sequence: number;
  durationSeconds: number;
  audioUrl: string;
  streamUrl: string | null;
  fallbackUrl: string | null;
  coverUrl: string | null;
  ifCoverUrl: string | null;
  thumbnailUrl: string | null;
  youtubeVideoId: string | null;
  publishedAt: string | null;
  contentKind: string;
  teachingSubtype: string | null;
  languages: string[];
  topics: string[];
  scriptureBook: string | null;
  scriptureChapter: number | null;
  scriptureVerse: number | null;
  scriptureReferences: ScriptureReference[];
  downloadAllowed: boolean;
  seekable: boolean;
  alignmentOffsetSeconds: number | null;
  channelId: string | null;
  channelName: string | null;
  channelThumbnail: string | null;
}

export interface AudioSeriesDto {
  id: string;
  title: string;
  description: string | null;
  coverUrl: string | null;
  trackCount: number;
  category: string | null;
  language: string | null;
  collectionType: string;
  contentKinds: string[];
  languages: string[];
  topics: string[];
  latestPublishedAt: string | null;
  channelId: string | null;
  channelName: string | null;
  channelThumbnail: string | null;
}

export interface AudioSeriesDetailDto extends AudioSeriesDto {
  tracks: AudioTrackDto[];
}

export interface AudioChannelSummaryDto {
  id: string;
  name: string;
  description: string | null;
  thumbnail: string | null;
  category: string | null;
  language: string | null;
  seriesCount: number;
  trackCount: number;
}

export interface AudioFacetCount {
  id: string;
  label: string;
  count: number;
}

export interface AudioBookFacetCount {
  bookId: number;
  code: string;
  name: string;
  testament: 'OT' | 'NT';
  count: number;
}

export interface AudioShelfDto {
  id: string;
  title: string;
  description: string | null;
  artwork: string | null;
  memberEntityType: string;
  scopes: string[];
  languages: string[];
  rank: number;
  revision: string;
  totalItems: number;
  items: Array<AudioSeriesDto | AudioTrackDto>;
}

export interface AudioCatalog {
  capabilities: typeof AUDIO_CAPABILITIES;
  revision: string;
  scopes: AudioFacetCount[];
  topics: AudioFacetCount[];
  books: AudioBookFacetCount[];
  shelves: AudioShelfDto[];
  quickPicks: AudioTrackDto[];
  recentSeries: AudioSeriesDto[];
  series: AudioSeriesDto[];
}

export interface AudioBrowseParams {
  scope?: string;
  entityType?: 'series' | 'track';
  languages?: string[];
  topics?: string[];
  bookId?: string;
  channelIds?: string[];
  sort?: string;
  limit?: number;
  cursor?: string;
}

export interface AudioPaginatedResponse<T> {
  revision: string;
  items: T[];
  total: number;
  nextCursor: string | null;
  isComplete: boolean;
}

export interface AudioSearchParams {
  q: string;
  type?: 'all' | 'series' | 'track' | 'channel';
  scope?: string;
  languages?: string[];
  topics?: string[];
  bookId?: string;
  limit?: number;
  cursor?: string;
}

export interface AudioSearchAllResponse {
  revision: string;
  type: 'all';
  query: string;
  parsedScripture: ParsedScriptureQuery | null;
  series: AudioSeriesDto[];
  seriesTotal: number;
  tracks: AudioTrackDto[];
  tracksTotal: number;
  channels: AudioChannelSummaryDto[];
  channelsTotal: number;
  nextCursor: null;
  isComplete: true;
}

export interface AudioSearchTypedResponse<T> extends AudioPaginatedResponse<T> {
  type: 'series' | 'track' | 'channel';
  query: string;
  parsedScripture: ParsedScriptureQuery | null;
}

export interface StreamResolutionDto {
  trackId: string;
  streamUrl: string;
  expiresAt: string;
  seekable: boolean;
  fallbackUrls: string[];
  alignmentOffsetSeconds: number | null;
  youtubeVideoId: string | null;
}
