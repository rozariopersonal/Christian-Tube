import 'help_strings.dart';

/// English localization for the Help Hub, guided tours, and contextual tips.
class HelpStringsEn extends HelpStrings {
  const HelpStringsEn();

  @override
  String get languageCode => 'en';

  @override
  String get helpTitle => 'Help & Guides';

  @override
  String get helpSubtitle =>
      'Quick tours and step-by-step guides to help you get the most out of the app.';

  @override
  String get searchPlaceholder => 'Search guides and tips...';

  @override
  String get noSearchResults =>
      'No guides match your search. Try a different keyword.';

  @override
  String get toursHeading => 'Interactive Tours';

  @override
  String get guidesHeading => 'Feature Guides';

  @override
  String get overviewTourName => 'App Overview';

  @override
  String get overviewTourMeta => '4 quick steps · ~30 sec';

  @override
  String get bibleTourName => 'Bible Study Tools';

  @override
  String get bibleTourMeta => '3 quick steps · ~20 sec';

  @override
  String get stillNeedHelpTitle => 'Still need help?';

  @override
  String get stillNeedHelpSubtitle =>
      'Share feedback, report an issue, or suggest a new feature.';

  @override
  String get feedbackButtonLabel => 'Send Feedback';

  @override
  String get skipLabel => 'Skip';

  @override
  String get backLabel => 'Back';

  @override
  String get nextLabel => 'Next';

  @override
  String get doneLabel => 'Done';

  @override
  String get gotItLabel => 'Got it';

  @override
  String get bibleMoreMenuTourLabel => 'Bible Study Tour';

  @override
  String get replayTourTitle => 'Replay Guided Tour';

  @override
  String get replayTourSubtitle =>
      'Reset completed tours and contextual tips';

  @override
  String get resetDialogTitle => 'Replay tours & tips?';

  @override
  String get resetDialogBody =>
      'This will reset your tour progress and contextual tips so you can walk through them again.';

  @override
  String get cancelLabel => 'Cancel';

  @override
  String get resetDialogConfirmLabel => 'Reset & Start';

  @override
  String get tourCompletedSnackBar =>
      'Tour completed! You can replay it anytime from Help & Guides.';

  @override
  List<TourStepCopy> get appOverviewSteps => const [
        TourStepCopy(
          title: 'Everything in One Place',
          description:
              'Switch between Videos, Shorts, Bible, Library, Words, and Audio. On tablets, this adapts to a side rail.',
        ),
        TourStepCopy(
          title: 'Search Across the App',
          description:
              'Find sermons, sermon moments, Bible verses, books, or channels instantly in your chosen languages.',
        ),
        TourStepCopy(
          title: 'Profile, Offline & Sync',
          description:
              'Tap your avatar for offline downloads, Watch Plans, AMOLED themes, and Google account sync across devices.',
        ),
        TourStepCopy(
          title: 'Help Anytime in 6 Languages',
          description:
              'Replay guided tours, browse step-by-step guides in 6 languages, or send voice feedback whenever you need help.',
        ),
      ];

  @override
  List<TourStepCopy> get bibleStudySteps => const [
        TourStepCopy(
          title: 'Switch Books & Translations',
          description:
              'Tap the book or translation selector to jump to any chapter or switch between Bible versions.',
        ),
        TourStepCopy(
          title: 'Tap Any Verse to Study',
          description:
              'Select a verse to highlight, bookmark, copy, share, or open cross-references and study concepts.',
        ),
        TourStepCopy(
          title: 'Customize Your Reading View',
          description:
              'Open the toolbar menu to adjust font size, reading layout, parallel versions, and offline downloads.',
        ),
      ];

  @override
  TipCopy get bibleTip => const TipCopy(
        title: 'Study deeper as you read',
        body:
            'Tap any verse for highlights, cross-references, and study notes, or take a quick tour of all Bible tools.',
        ctaLabel: 'Take 3-Step Bible Tour',
      );

  @override
  TipCopy get bookReaderTip => const TipCopy(
        title: 'Your place stays synced',
        body:
            'Reading progress, bookmarks, and typography settings are saved automatically so you can pick up right where you left off.',
      );

  @override
  TipCopy get downloadsTip => const TipCopy(
        title: 'Access content offline',
        body:
            'Downloaded Bibles, books, and audio stay available even without an internet connection. Manage storage here anytime.',
      );

  @override
  GuideCopy get bibleStudyGuide => const GuideCopy(
        category: 'Bible',
        title: 'Bible Study, Dictionary & Search',
        summary:
            'Switch translations, explore verse studies, look up words, and search scripture.',
        steps: [
          'Open the Bible tab and tap the book or translation selector to switch versions or jump to any chapter.',
          'Tap any verse to add highlights, notes, bookmarks, or open Cross-References and Study Concepts.',
          'Double-tap any word to look up its meaning in the built-in dictionary.',
          'Use Bible Search to find verses, review Saved Scriptures, or tap fullscreen for distraction-free reading.',
        ],
        ctaLabel: 'Open Bible',
      );

  @override
  GuideCopy get offlineDownloadsGuide => const GuideCopy(
        category: 'Offline',
        title: 'Offline Downloads & Storage',
        summary:
            'Everything streams live by default—download Bibles, books, dictionaries, and fonts optionally for airplane mode.',
        steps: [
          'All content streams live by default, so downloads are completely optional for offline or airplane mode use.',
          'Open Profile → Downloads or the Bible Manager to save Bible versions, books, dictionaries, or reader fonts.',
          'Downloads run in the background while you keep reading, listening, or watching.',
          'Return to Downloads anytime to check storage usage or remove files you no longer need.',
        ],
        ctaLabel: 'Open Downloads',
      );

  @override
  GuideCopy get lockScreenWordsGuide => const GuideCopy(
        category: 'Daily Habit',
        title: 'Words Feed & Lock-Screen Cards',
        summary:
            'Swipe daily scripture in Words and see uplifting verses right on your lock screen.',
        steps: [
          'Open the Words tab to swipe through daily scriptures and topic-based verse cards.',
          'Go to Settings → App and turn on Lock-Screen Scripture Cards to display verses when you wake your phone.',
          'Grant the overlay permission once when prompted so scripture cards can appear cleanly on the lock screen.',
          'Tap Next Word, Read Chapter, or Bookmark right from the lock screen without unlocking.',
        ],
        ctaLabel: 'Open Preferences',
      );

  @override
  GuideCopy get bookReaderSyncGuide => const GuideCopy(
        category: 'Library',
        title: 'Library: Books, Articles & Worship Songs',
        summary:
            'Read books, articles, and worship songs with custom typography and synced progress.',
        steps: [
          'Open the Library tab to browse Christian books, articles, and worship songs in your preferred languages.',
          'Tap the center of a page to adjust font family, text size, spacing, or enter fullscreen reading mode.',
          'Double-tap any word while reading to look up definitions in the built-in dictionary.',
          'Your reading position and bookmarks save and sync automatically across devices when signed in.',
        ],
        ctaLabel: 'Open Library',
      );

  @override
  GuideCopy get watchPlansQueueGuide => const GuideCopy(
        category: 'Watch',
        title: 'Playlists, Watch Later, Watch Plans & History',
        summary:
            'Queue sermons, build playlists, follow watch plans, and pick up from History.',
        steps: [
          'Tap the menu on any video to add it to your playback Queue, Watch Later, or a custom Playlist.',
          'Open Watch Plans from Profile to organize sermon series and track completed messages.',
          'Mark videos as watched to follow your study progress steadily over time.',
          'Open History anytime to resume partially watched sermons right where you left off.',
        ],
        ctaLabel: 'Open Watch Plans',
      );

  @override
  GuideCopy get audioSermonsGuide => const GuideCopy(
        category: 'Audio',
        title: 'Audio Sermons, Archive & Mini-Player',
        summary:
            'Listen to sermon series, archive teachings, and worship songs with background playback.',
        steps: [
          'Open the Audio tab to browse sermon series, archive recordings, and audio worship songs.',
          'Tap any track to start streaming immediately with full background playback even when your screen is off.',
          'Use the persistent mini-player at the bottom to pause, seek, or jump back into the full player from any tab.',
          'Sign in to sync your audio playback position and listening progress across devices.',
        ],
        ctaLabel: 'Open Audio',
      );

  @override
  GuideCopy get videosShortsSearchGuide => const GuideCopy(
        category: 'Videos',
        title: 'Videos, Shorts, Search & Channels',
        summary:
            'Discover sermons with AI Search, follow channels, and browse short teachings.',
        steps: [
          'Use AI Search to find full sermons, exact sermon moments, Bible verses, books, or channels in your languages.',
          'Browse curated collections and follow your favorite Christian channels to personalize your feed.',
          'Submit or request Christian videos you would like to see added to the catalog.',
          'While watching Shorts, tap the Shorts tab again anytime to collapse back to the Shorts grid.',
        ],
        ctaLabel: 'Open Search',
      );

  @override
  GuideCopy get themesAndSyncGuide => const GuideCopy(
        category: 'Settings',
        title: 'Themes, Default Start Page & Sync',
        summary:
            'Personalize appearance, choose your launch tab, sync with Google, and share the app.',
        steps: [
          'Switch between Light, Dark, and true-black AMOLED themes paired with 7 selectable accent colors.',
          'Pick a custom Default Start Page in Settings so the app opens directly to your favorite tab.',
          'Sign in with Google to sync bookmarks, highlights, reading positions, watch plans, and history across devices.',
          'Use the Share App QR code in Profile to quickly share the app with friends and church members.',
        ],
        ctaLabel: 'Open Settings',
      );
}
