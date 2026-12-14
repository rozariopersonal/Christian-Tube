export const ANALYTICS_PLATFORMS = [
  'android',
  'ios',
  'web',
  'desktop',
  'backend',
  'unknown',
] as const;

export type AnalyticsPlatform = (typeof ANALYTICS_PLATFORMS)[number];

export const ANALYTICS_EVENT_TYPES = [
  'screen_view',
  'feature_action',
  'setting_change',
  'nudge_shown',
  'nudge_clicked',
  'nudge_dismissed',
  'vector_search',
  'llm_call',
] as const;

export type AnalyticsEventType = (typeof ANALYTICS_EVENT_TYPES)[number];

export interface FeatureCatalogEntry {
  key: string;
  label: string;
  mobileRoute: string;
  webRoute: string | null;
  platforms: AnalyticsPlatform[];
  iconName: string;
  defaultTitle: string;
  defaultSubtitle: string;
  defaultCta: string;
}

const ALL_PLATFORMS: AnalyticsPlatform[] = ['android', 'ios', 'web', 'desktop'];
const MOBILE_ONLY_PLATFORMS: AnalyticsPlatform[] = ['android', 'ios'];

export const FEATURE_CATALOG: FeatureCatalogEntry[] = [
  {
    key: 'video_feed',
    label: 'Video Feed',
    mobileRoute: '/feed',
    webRoute: '/feed',
    platforms: ALL_PLATFORMS,
    iconName: 'play_circle_outline',
    defaultTitle: 'Watch Curated Sermons',
    defaultSubtitle: 'Browse trusted Christian teachings and uplifting video messages.',
    defaultCta: 'Explore Feed',
  },
  {
    key: 'video_player',
    label: 'Video Player',
    mobileRoute: '/feed',
    webRoute: '/feed',
    platforms: ALL_PLATFORMS,
    iconName: 'smart_display',
    defaultTitle: 'Deepen Your Listening',
    defaultSubtitle: 'Watch sermons with chapters, transcripts, and seamless playback.',
    defaultCta: 'Watch Now',
  },
  {
    key: 'shorts',
    label: 'Shorts',
    mobileRoute: '/shorts',
    webRoute: '/shorts',
    platforms: ALL_PLATFORMS,
    iconName: 'bolt',
    defaultTitle: 'Short Daily Encouragement',
    defaultSubtitle: 'Quick, Christ-centered clips when you only have a few minutes.',
    defaultCta: 'Watch Shorts',
  },
  {
    key: 'bible_reader',
    label: 'Bible Reader',
    mobileRoute: '/bible',
    webRoute: '/bible',
    platforms: ALL_PLATFORMS,
    iconName: 'menu_book',
    defaultTitle: 'Read Scripture Today',
    defaultSubtitle: 'Open the distraction-free Bible reader with multiple translations.',
    defaultCta: 'Open Bible',
  },
  {
    key: 'bible_search',
    label: 'Bible Search',
    mobileRoute: '/bible/search',
    webRoute: '/bible/search',
    platforms: ALL_PLATFORMS,
    iconName: 'search',
    defaultTitle: 'Search Any Verse',
    defaultSubtitle: 'Find passages, keywords, and topics across your Bible translations.',
    defaultCta: 'Search Bible',
  },
  {
    key: 'bible_study',
    label: 'Bible Study',
    mobileRoute: '/bible',
    webRoute: '/bible',
    platforms: ALL_PLATFORMS,
    iconName: 'auto_stories',
    defaultTitle: 'Verse-by-Verse Study',
    defaultSubtitle: 'Explore cross-references, word concepts, and verse notes as you read.',
    defaultCta: 'Start Studying',
  },
  {
    key: 'books',
    label: 'Books',
    mobileRoute: '/books',
    webRoute: '/books',
    platforms: ALL_PLATFORMS,
    iconName: 'library_books',
    defaultTitle: 'Read Christian Classics',
    defaultSubtitle: 'Dive into timeless discipleship books in a clean reading experience.',
    defaultCta: 'Browse Books',
  },
  {
    key: 'articles',
    label: 'Articles',
    mobileRoute: '/articles',
    webRoute: '/articles',
    platforms: ALL_PLATFORMS,
    iconName: 'article',
    defaultTitle: 'Read Short Articles',
    defaultSubtitle: 'Practical biblical reflections and teaching articles for daily life.',
    defaultCta: 'Read Articles',
  },
  {
    key: 'audio_sermons',
    label: 'Audio Sermons',
    mobileRoute: '/audio',
    webRoute: '/audio',
    platforms: ALL_PLATFORMS,
    iconName: 'headphones',
    defaultTitle: 'Listen On the Go',
    defaultSubtitle: 'Stream audio sermon series even when your screen is off.',
    defaultCta: 'Listen Now',
  },
  {
    key: 'songs',
    label: 'Worship Songs',
    mobileRoute: '/songs',
    webRoute: '/songs',
    platforms: ALL_PLATFORMS,
    iconName: 'music_note',
    defaultTitle: 'Worship & Hymns',
    defaultSubtitle: 'Sing along with lyrics and curated worship songbooks.',
    defaultCta: 'Open Songs',
  },
  {
    key: 'words_feed',
    label: 'Daily Words',
    mobileRoute: '/words',
    webRoute: '/words',
    platforms: ALL_PLATFORMS,
    iconName: 'format_quote',
    defaultTitle: 'Daily Word Cards',
    defaultSubtitle: 'Swipe through bite-sized devotional words and Scripture prompts.',
    defaultCta: 'View Words',
  },
  {
    key: 'sermon_rag',
    label: 'Ask Sermons AI',
    mobileRoute: '/sermon-chat',
    webRoute: null,
    platforms: MOBILE_ONLY_PLATFORMS,
    iconName: 'auto_awesome',
    defaultTitle: 'Ask Questions Across Sermons',
    defaultSubtitle: 'Search sermon moments and ask Bible-grounded questions directly.',
    defaultCta: 'Try Sermon AI',
  },
  {
    key: 'video_search',
    label: 'Video Search',
    mobileRoute: '/search',
    webRoute: '/search',
    platforms: ALL_PLATFORMS,
    iconName: 'manage_search',
    defaultTitle: 'Find Any Teaching',
    defaultSubtitle: 'Search sermons by topic, speaker, or Scripture reference.',
    defaultCta: 'Search Videos',
  },
  {
    key: 'watch_plans',
    label: 'Watch Plans',
    mobileRoute: '/watch-plans',
    webRoute: null,
    platforms: MOBILE_ONLY_PLATFORMS,
    iconName: 'event_note',
    defaultTitle: 'Follow a Watch Plan',
    defaultSubtitle: 'Stay consistent with structured multi-day sermon study plans.',
    defaultCta: 'View Plans',
  },
  {
    key: 'playlists',
    label: 'Playlists',
    mobileRoute: '/playlists',
    webRoute: '/playlists',
    platforms: ALL_PLATFORMS,
    iconName: 'playlist_play',
    defaultTitle: 'Organize Your Playlists',
    defaultSubtitle: 'Group favorite sermons into personal study and listening lists.',
    defaultCta: 'Open Playlists',
  },
  {
    key: 'channels',
    label: 'Channels',
    mobileRoute: '/channels',
    webRoute: '/channels',
    platforms: ALL_PLATFORMS,
    iconName: 'subscriptions',
    defaultTitle: 'Discover Trusted Channels',
    defaultSubtitle: 'Follow ministries and teachers aligned with sound doctrine.',
    defaultCta: 'Browse Channels',
  },
  {
    key: 'downloads',
    label: 'Offline Downloads',
    mobileRoute: '/downloads',
    webRoute: null,
    platforms: MOBILE_ONLY_PLATFORMS,
    iconName: 'download_for_offline',
    defaultTitle: 'Save for Offline Listening',
    defaultSubtitle: 'Download sermons and Bibles so you can study anywhere.',
    defaultCta: 'Manage Downloads',
  },
  {
    key: 'saved_scriptures',
    label: 'Saved Scriptures',
    mobileRoute: '/saved-scriptures',
    webRoute: null,
    platforms: MOBILE_ONLY_PLATFORMS,
    iconName: 'bookmark',
    defaultTitle: 'Revisit Saved Verses',
    defaultSubtitle: 'Keep your highlighted and bookmarked Scriptures in one place.',
    defaultCta: 'View Saved',
  },
  {
    key: 'history',
    label: 'Watch History',
    mobileRoute: '/history',
    webRoute: '/history',
    platforms: ALL_PLATFORMS,
    iconName: 'history',
    defaultTitle: 'Pick Up Where You Left Off',
    defaultSubtitle: 'Return quickly to sermons and studies you started earlier.',
    defaultCta: 'View History',
  },
  {
    key: 'settings',
    label: 'Settings',
    mobileRoute: '/settings',
    webRoute: '/settings',
    platforms: ALL_PLATFORMS,
    iconName: 'tune',
    defaultTitle: 'Personalize Your Experience',
    defaultSubtitle: 'Customize reading fonts, theme, reminders, and Bible versions.',
    defaultCta: 'Open Settings',
  },
];

const FEATURE_KEYS = new Set<string>(FEATURE_CATALOG.map((entry) => entry.key));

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

export interface SettingNudgeEntry {
  featureKey: string;
  settingKey: string;
  mobileRoute: string;
  webRoute: string;
  iconName: string;
  defaultTitle: string;
  defaultSubtitle: string;
  defaultCta: string;
}

export const SETTING_NUDGE_CATALOG: readonly SettingNudgeEntry[] = [
  {
    featureKey: 'setting:defaultPage',
    settingKey: 'defaultPage',
    mobileRoute: '/settings?tab=app',
    webRoute: '/settings',
    iconName: 'home',
    defaultTitle: 'Set Your Default Landing Page',
    defaultSubtitle: 'Jump straight to your favorite section every time you open the app.',
    defaultCta: 'Set Default Page',
  },
  {
    featureKey: 'setting:isAmoled',
    settingKey: 'isAmoled',
    mobileRoute: '/settings?tab=appearance',
    webRoute: '/settings',
    iconName: 'dark_mode',
    defaultTitle: 'Try Pure OLED Black Mode',
    defaultSubtitle:
      'Save battery and reduce eye strain during long Bible & book reading sessions.',
    defaultCta: 'Try AMOLED',
  },
  {
    featureKey: 'setting:readerFontSize',
    settingKey: 'readerFontSize',
    mobileRoute: '/settings?tab=appearance',
    webRoute: '/settings',
    iconName: 'text_fields',
    defaultTitle: 'Customize Your Reading Typography',
    defaultSubtitle:
      'Adjust font size, line spacing, and serif fonts for comfortable daily reading.',
    defaultCta: 'Customize Reader',
  },
];

/** Normalizes any incoming feature key to a canonical catalog key or `'other'`. */
export function normalizeFeatureKey(raw: string): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return FEATURE_KEYS.has(trimmed) ? trimmed : 'other';
}

export type QueryType = 'verse_ref' | 'short_keyword' | 'question' | 'phrase';

const BIBLE_BOOKS_PATTERN = [
  'genesis', 'gen',
  'exodus', 'exod', 'exo', 'ex',
  'leviticus', 'lev',
  'numbers', 'num',
  'deuteronomy', 'deut', 'deu', 'dt',
  'joshua', 'josh', 'jos',
  'judges', 'judg', 'jdg',
  'ruth', 'rut',
  'samuel', 'sam', 'sa',
  'kings', 'kgs', 'ki',
  'chronicles', 'chron', 'chr', 'ch',
  'ezra', 'ezr',
  'nehemiah', 'neh',
  'esther', 'esth', 'est',
  'job',
  'psalms', 'psalm', 'pss', 'psa', 'ps',
  'proverbs', 'prov', 'pro', 'prv',
  'ecclesiastes', 'eccles', 'eccl', 'ecc',
  'song\\s+of\\s+solomon', 'song\\s+of\\s+songs', 'song', 'canticles', 'sos', 'sng',
  'isaiah', 'isa',
  'jeremiah', 'jer',
  'lamentations', 'lam',
  'ezekiel', 'ezek', 'ezk',
  'daniel', 'dan', 'dn',
  'hosea', 'hos',
  'joel', 'jol',
  'amos',
  'obadiah', 'obad', 'oba',
  'jonah', 'jon',
  'micah', 'mic',
  'nahum', 'nah', 'nam',
  'habakkuk', 'hab',
  'zephaniah', 'zeph', 'zep',
  'haggai', 'hag',
  'zechariah', 'zech', 'zec',
  'malachi', 'mal',
  'matthew', 'matt', 'mat', 'mt',
  'mark', 'mrk', 'mk',
  'luke', 'luk', 'lk',
  'john', 'jhn', 'jn',
  'acts', 'act',
  'romans', 'roman', 'rom',
  'corinthians', 'cor', 'co',
  'galatians', 'gal',
  'ephesians', 'eph',
  'philippians', 'phil', 'php',
  'colossians', 'col',
  'thessalonians', 'thess', 'thes', 'th',
  'timothy', 'tim', 'ti',
  'titus', 'tit',
  'philemon', 'phlm', 'phm',
  'hebrews', 'heb',
  'james', 'jas',
  'peter', 'pet', 'pe',
  'jude',
  'revelations', 'revelation', 'rev',
].join('|');

const VERSE_REF_REGEX = new RegExp(
  `^(?:[1-3]\\s*)?(?:${BIBLE_BOOKS_PATTERN})\\.?\\s+\\d+(?::\\d+(?:\\s*[-–,]\\s*\\d+)*)?$`,
  'i',
);

const QUESTION_START_REGEX = /^(?:who|what|where|when|why|how)\b/i;

/**
 * Classifies a search query into a coarse structural type without retaining any query text.
 */
export function classifyQueryType(query: string): QueryType {
  const trimmed = typeof query === 'string' ? query.trim() : '';
  if (!trimmed) return 'short_keyword';
  if (VERSE_REF_REGEX.test(trimmed)) return 'verse_ref';
  if (trimmed.endsWith('?') || QUESTION_START_REGEX.test(trimmed)) {
    return 'question';
  }
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  return wordCount <= 2 ? 'short_keyword' : 'phrase';
}
