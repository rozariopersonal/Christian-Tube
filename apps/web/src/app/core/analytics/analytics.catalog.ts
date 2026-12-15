export type AnalyticsEventType =
  | 'screen_view'
  | 'feature_action'
  | 'setting_change'
  | 'nudge_shown'
  | 'nudge_clicked'
  | 'nudge_dismissed';

export type NudgeEventType =
  | 'nudge_shown'
  | 'nudge_clicked'
  | 'nudge_dismissed';

export interface QueuedAnalyticsEvent {
  eventType: AnalyticsEventType;
  featureKey: string;
  actionName?: string;
  screenName?: string;
  route?: string;
  settingKey?: string;
  settingValue?: string;
  previousValue?: string;
  isDefaultValue?: boolean;
  durationMs?: number;
  sessionId?: string;
  metadata?: Record<string, unknown>;
  clientTimestamp: string;
}

export interface AnalyticsBatchPayload {
  deviceId: string;
  platform: 'web';
  appVersion: string;
  events: QueuedAnalyticsEvent[];
}

export const SETTING_DEFAULTS: Record<string, string> = {
  themeMode: 'system',
  isAmoled: 'false',
  accentColor: 'blue',
  appFont: 'Inter',
  defaultPage: 'feed',
  primaryBibleVersionId: 'NLT',
  languages: '["en"]',
  dailyReminderEnabled: 'false',
  lockScreenWordFeedEnabled: 'false',
  lockScreenRefreshIntervalMinutes: '60',
  videoBackgroundAudioHandoff: 'true',
  readerFontSize: '17',
  readerFontFamily: 'Playfair',
  readerLineHeight: '1.65',
  readerUseSerif: 'true',
  autoplayEnabled: 'true',
};

export function featureKeyForRoute(url: string): string {
  const path = (url ?? '').split('?')[0].split('#')[0];
  if (!path) return 'other';

  if (path === '/feed' || path.startsWith('/feed/')) return 'video_feed';
  if (path === '/watch' || path.startsWith('/watch/')) return 'video_player';
  if (path === '/shorts' || path.startsWith('/shorts/')) return 'shorts';
  if (path === '/bible/search' || path.startsWith('/bible/search/')) {
    return 'bible_search';
  }
  if (path === '/bible' || path.startsWith('/bible/')) return 'bible_reader';
  if (path === '/books' || path.startsWith('/books/')) return 'books';
  if (
    path === '/articles' ||
    path.startsWith('/articles/') ||
    path === '/article' ||
    path.startsWith('/article/')
  ) {
    return 'articles';
  }
  if (path === '/audio' || path.startsWith('/audio/')) return 'audio_sermons';
  if (
    path === '/songs' ||
    path.startsWith('/songs/') ||
    path === '/song' ||
    path.startsWith('/song/')
  ) {
    return 'songs';
  }
  if (path === '/words' || path.startsWith('/words/')) return 'words_feed';
  if (path === '/search' || path.startsWith('/search/')) return 'video_search';
  if (
    path === '/playlists' ||
    path.startsWith('/playlists/') ||
    path === '/watch-later' ||
    path.startsWith('/watch-later/')
  ) {
    return 'playlists';
  }
  if (
    path === '/channels' ||
    path.startsWith('/channels/') ||
    path === '/subscriptions' ||
    path.startsWith('/subscriptions/')
  ) {
    return 'channels';
  }
  if (path === '/history' || path.startsWith('/history/')) return 'history';
  if (path === '/settings' || path.startsWith('/settings/')) return 'settings';
  return 'other';
}
