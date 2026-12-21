export interface AudioTrack {
  id: string;
  title: string;
  seriesId: string;
  seriesTitle: string;
  speaker: string;
  durationSeconds: number;
  audioUrl: string;
  streamUrl?: string;
  coverUrl?: string;
  thumbnailUrl?: string;
  language?: string;
  youtubeVideoId?: string;
  publishedAt?: string;
  scriptureBook?: string;
  scriptureChapter?: number;
  scriptureVerse?: number;
  fallbackUrl?: string;
}

export interface AudioSeries {
  id: string;
  title: string;
  description: string;
  speaker: string;
  coverUrl?: string;
  channelId?: string;
  channelName?: string;
  channelThumbnail?: string;
  groupId?: string;
  groupName?: string;
  groupIconName?: string;
  groupIconColor?: string;
  trackCount: number;
  totalTracks?: number;
  hasMore?: boolean;
  category: string;
  language: string;
  latestPublishedAt?: string;
  tracks: AudioTrack[];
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
