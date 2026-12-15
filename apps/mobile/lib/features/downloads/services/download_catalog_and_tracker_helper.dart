import '../../articles/services/articles_download_manager.dart';
import '../../audio/services/audio_download_service.dart';
import '../../books/services/book_service.dart';
import '../../dictionary/services/dictionary_download_manager.dart';
import '../../engines/scripture/services/bible_download_manager.dart';
import '../../songs/services/songs_download_manager.dart';
import '../models/download_category.dart';
import '../models/downloads_state.dart';

typedef LanguagePackDef = ({
  String code,
  String name,
  String nativeName,
  String bibleId,
  String? dictId,
  String? artLang,
  bool includeSongs,
  String sizeDisplay
});

/// Static catalog definitions and active-download / storage aggregation helpers
/// for [DownloadsController].
class DownloadCatalogAndTrackerHelper {
  const DownloadCatalogAndTrackerHelper._();

  static const List<ArticleLanguagePack> articlePackages = [
    ArticleLanguagePack(code: 'en', languageName: 'English', nativeName: 'English', articleCount: 1329, sizeDisplay: '~5.5 MB'),
    ArticleLanguagePack(code: 'ta', languageName: 'Tamil', nativeName: 'தமிழ்', articleCount: 661, sizeDisplay: '~4.1 MB'),
    ArticleLanguagePack(code: 'hi', languageName: 'Hindi', nativeName: 'हिन्दी', articleCount: 424, sizeDisplay: '~2.1 MB'),
    ArticleLanguagePack(code: 'te', languageName: 'Telugu', nativeName: 'తెలుగు', articleCount: 820, sizeDisplay: '~4.0 MB'),
    ArticleLanguagePack(code: 'kn', languageName: 'Kannada', nativeName: 'ಕನ್ನಡ', articleCount: 748, sizeDisplay: '~4.1 MB'),
    ArticleLanguagePack(code: 'ml', languageName: 'Malayalam', nativeName: 'മലയാളം', articleCount: 685, sizeDisplay: '~4.1 MB'),
    ArticleLanguagePack(code: 'de', languageName: 'German', nativeName: 'Deutsch', articleCount: 1043, sizeDisplay: '~4.8 MB'),
    ArticleLanguagePack(code: 'ro', languageName: 'Romanian', nativeName: 'Română', articleCount: 729, sizeDisplay: '~3.1 MB'),
    ArticleLanguagePack(code: 'fr', languageName: 'French', nativeName: 'Français', articleCount: 365, sizeDisplay: '~1.6 MB'),
  ];

  static const List<LanguagePackDef> languagePacks = [
    (code: 'ta', name: 'Tamil Pack', nativeName: 'தமிழ் பேக்', bibleId: 'TAOBVSI', dictId: 'ta_glossary', artLang: 'ta', includeSongs: true, sizeDisplay: '~43 MB'),
    (code: 'hi', name: 'Hindi Pack', nativeName: 'हिन्दी पैक', bibleId: 'HIN_IRV', dictId: 'hi', artLang: 'hi', includeSongs: false, sizeDisplay: '~14 MB'),
    (code: 'en', name: 'English Study Pack', nativeName: 'English Pack', bibleId: 'KJV', dictId: 'eastons', artLang: 'en', includeSongs: true, sizeDisplay: '~24 MB'),
    (code: 'te', name: 'Telugu Pack', nativeName: 'తెలుగు ప్యాక్', bibleId: 'TEL_IRV', dictId: 'te', artLang: 'te', includeSongs: false, sizeDisplay: '~16 MB'),
    (code: 'ml', name: 'Malayalam Pack', nativeName: 'മലയാളം പായ്ക്ക്', bibleId: 'MAL_IRV', dictId: 'ml', artLang: 'ml', includeSongs: true, sizeDisplay: '~17 MB'),
    (code: 'de', name: 'German Pack', nativeName: 'Deutsch-Paket', bibleId: 'ELBERFELDER', dictId: 'de', artLang: 'de', includeSongs: false, sizeDisplay: '~13 MB'),
  ];

  static List<AudioDownloadEntry> activeAudioEntries(
    AudioDownloadService audioDownloadService,
  ) {
    return audioDownloadService.entries.values
        .where((e) =>
            e.status == AudioDownloadStatus.downloading ||
            e.status == AudioDownloadStatus.queued)
        .toList();
  }

  static bool isAnyDownloading({
    required DownloadsState state,
    required BibleDownloadManager bibleManager,
    required DictionaryDownloadManager dictManager,
    required BookService bookService,
    required SongsDownloadManager songsManager,
    required ArticlesDownloadManager articlesManager,
    required AudioDownloadService audioDownloadService,
  }) {
    return state.isCoreBundleDownloading ||
        state.isStudyDbDownloading ||
        bibleManager.downloadingIds.isNotEmpty ||
        dictManager.downloadingIds.isNotEmpty ||
        bookService.isDownloading ||
        state.downloadingBookIds.isNotEmpty ||
        songsManager.isDownloading ||
        articlesManager.downloadingLanguages.isNotEmpty ||
        state.downloadingFontFamilies.isNotEmpty ||
        activeAudioEntries(audioDownloadService).isNotEmpty;
  }

  static int activeDownloadsCount({
    required DownloadsState state,
    required BibleDownloadManager bibleManager,
    required DictionaryDownloadManager dictManager,
    required BookService bookService,
    required SongsDownloadManager songsManager,
    required ArticlesDownloadManager articlesManager,
    required AudioDownloadService audioDownloadService,
  }) {
    var count = 0;
    if (state.isCoreBundleDownloading) count++;
    if (state.isStudyDbDownloading) count++;
    count += bibleManager.downloadingIds.length;
    count += dictManager.downloadingIds.length;
    if (bookService.isDownloading) count++;
    count += state.downloadingBookIds.length;
    if (songsManager.isDownloading) count++;
    count += articlesManager.downloadingLanguages.length;
    count += state.downloadingFontFamilies.length;
    count += activeAudioEntries(audioDownloadService).length;
    return count;
  }

  static double overallDownloadProgress({
    required DownloadsState state,
    required BibleDownloadManager bibleManager,
    required DictionaryDownloadManager dictManager,
    required BookService bookService,
    required SongsDownloadManager songsManager,
    required ArticlesDownloadManager articlesManager,
    required AudioDownloadService audioDownloadService,
  }) {
    var totalProgress = 0.0;
    var determinateCount = 0;

    if (state.isCoreBundleDownloading) {
      totalProgress += state.coreBundleProgress;
      determinateCount++;
    }
    if (state.isStudyDbDownloading) {
      totalProgress += state.studyDbProgress;
      determinateCount++;
    }
    for (final v in bibleManager.downloadingIds) {
      if (!bibleManager.isIndeterminate(v)) {
        totalProgress += bibleManager.getProgress(v);
        determinateCount++;
      }
    }
    for (final d in dictManager.downloadingIds) {
      totalProgress += dictManager.getProgress(d);
      determinateCount++;
    }
    if (bookService.isDownloading) {
      totalProgress += bookService.downloadProgress;
      determinateCount++;
    }
    if (songsManager.isDownloading) {
      totalProgress += songsManager.downloadProgress;
      determinateCount++;
    }
    for (final a in articlesManager.downloadingLanguages) {
      totalProgress += articlesManager.getProgress(a);
      determinateCount++;
    }
    for (final audio in activeAudioEntries(audioDownloadService)) {
      totalProgress += audio.progress;
      determinateCount++;
    }

    if (determinateCount == 0) return 0.0;
    return (totalProgress / determinateCount).clamp(0.0, 1.0);
  }

  /// Returns `true` when downloads are active but none report determinate
  /// percentage progress (e.g., individual books, reader fonts, or
  /// indeterminate Bible downloads).
  static bool isOverallProgressIndeterminate({
    required DownloadsState state,
    required BibleDownloadManager bibleManager,
    required DictionaryDownloadManager dictManager,
    required BookService bookService,
    required SongsDownloadManager songsManager,
    required ArticlesDownloadManager articlesManager,
    required AudioDownloadService audioDownloadService,
  }) {
    if (!isAnyDownloading(
      state: state,
      bibleManager: bibleManager,
      dictManager: dictManager,
      bookService: bookService,
      songsManager: songsManager,
      articlesManager: articlesManager,
      audioDownloadService: audioDownloadService,
    )) {
      return false;
    }

    final hasDeterminate = state.isCoreBundleDownloading ||
        state.isStudyDbDownloading ||
        bibleManager.downloadingIds.any((v) => !bibleManager.isIndeterminate(v)) ||
        dictManager.downloadingIds.isNotEmpty ||
        bookService.isDownloading ||
        songsManager.isDownloading ||
        articlesManager.downloadingLanguages.isNotEmpty ||
        activeAudioEntries(audioDownloadService).isNotEmpty;

    return !hasDeterminate;
  }

  static String activeDownloadsSummary({
    required DownloadsState state,
    required BibleDownloadManager bibleManager,
    required DictionaryDownloadManager dictManager,
    required BookService bookService,
    required SongsDownloadManager songsManager,
    required ArticlesDownloadManager articlesManager,
    required AudioDownloadService audioDownloadService,
  }) {
    final items = <String>[];
    if (state.isCoreBundleDownloading) items.add('Core Study Bundle');
    if (state.isStudyDbDownloading) items.add('Study DB');
    for (final v in bibleManager.downloadingIds) {
      items.add('$v Bible');
    }
    for (final d in dictManager.downloadingIds) {
      items.add('$d Dictionary');
    }
    if (bookService.isDownloading) items.add('Books Library');
    for (final b in state.downloadingBookIds) {
      String? title;
      for (final book in state.books) {
        if (book.id == b) {
          title = book.title;
          break;
        }
      }
      items.add(title ?? 'Book $b');
    }
    if (songsManager.isDownloading) items.add('Songbook');
    for (final a in articlesManager.downloadingLanguages) {
      items.add('$a Articles');
    }
    for (final f in state.downloadingFontFamilies) {
      items.add('$f Font');
    }
    for (final audio in activeAudioEntries(audioDownloadService)) {
      items.add(audio.track.title);
    }

    if (items.isEmpty) return 'No active downloads';
    if (items.length == 1) return 'Downloading ${items.first}';
    return 'Downloading ${items.first} + ${items.length - 1} more';
  }

  static DownloadCategory firstActiveCategory({
    required DownloadsState state,
    required BibleDownloadManager bibleManager,
    required DictionaryDownloadManager dictManager,
    required BookService bookService,
    required SongsDownloadManager songsManager,
    required ArticlesDownloadManager articlesManager,
    required AudioDownloadService audioDownloadService,
  }) {
    if (bibleManager.downloadingIds.isNotEmpty || state.isStudyDbDownloading) {
      return DownloadCategory.bibles;
    }
    if (dictManager.downloadingIds.isNotEmpty) {
      return DownloadCategory.dictionaries;
    }
    if (bookService.isDownloading || state.downloadingBookIds.isNotEmpty) {
      return DownloadCategory.books;
    }
    if (articlesManager.downloadingLanguages.isNotEmpty) {
      return DownloadCategory.articles;
    }
    if (state.downloadingFontFamilies.isNotEmpty) {
      return DownloadCategory.fonts;
    }
    if (activeAudioEntries(audioDownloadService).isNotEmpty) {
      return DownloadCategory.audio;
    }
    if (songsManager.isDownloading) {
      return DownloadCategory.songs;
    }
    return DownloadCategory.overview;
  }

  static int storageBytesForCategory(
    DownloadsState state,
    DownloadCategory category,
  ) {
    final s = state.storage;
    switch (category) {
      case DownloadCategory.overview:
        return s.totalBytes;
      case DownloadCategory.bibles:
        return s.biblesBytes + s.studyDbBytes;
      case DownloadCategory.books:
        return s.booksBytes;
      case DownloadCategory.articles:
        return s.articlesBytes;
      case DownloadCategory.dictionaries:
        return s.dictionariesBytes;
      case DownloadCategory.fonts:
        return s.fontsBytes;
      case DownloadCategory.audio:
        return s.audioBytes;
      case DownloadCategory.songs:
        return s.songsBytes;
    }
  }
}
