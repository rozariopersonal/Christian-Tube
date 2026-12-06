import 'package:flutter/foundation.dart';
import '../../books/models/book.dart';
import '../../dictionary/services/dictionary_download_manager.dart';
import '../../engines/scripture/models/bible_version_meta.dart';
import '../../engines/scripture/models/scripture_theme_state.dart';
import '../../engines/scripture/services/bible_download_manager.dart';
import 'download_category.dart';
import 'storage_breakdown.dart';

/// Summary of an audio series currently present on disk.
@immutable
class AudioDownloadedSeriesItem {
  final String seriesId;
  final String title;
  final int trackCount;
  final int totalBytes;

  const AudioDownloadedSeriesItem({
    required this.seriesId,
    required this.title,
    required this.trackCount,
    required this.totalBytes,
  });

  String get sizeFormatted => StorageBreakdown.formatBytes(totalBytes);
}

/// Metadata for an offline topical articles language pack.
@immutable
class ArticleLanguagePack {
  final String code;
  final String languageName;
  final String nativeName;
  final int articleCount;
  final String sizeDisplay;

  const ArticleLanguagePack({
    required this.code,
    required this.languageName,
    required this.nativeName,
    required this.articleCount,
    required this.sizeDisplay,
  });
}

/// Normalized descriptor for a downloadable reader font.
@immutable
class DownloadFontItem {
  final ScriptureFontOption option;
  final String languageCode;
  final String canonicalLang;
  final String fontFamily;
  final bool isReadingStyle;

  const DownloadFontItem({
    required this.option,
    required this.languageCode,
    required this.canonicalLang,
    required this.fontFamily,
    required this.isReadingStyle,
  });
}

/// Immutable snapshot representing the entire state of the downloads feature.
@immutable
class DownloadsState {
  final StorageBreakdown storage;
  final bool isLoading;

  // Catalog data
  final List<BibleVersionMeta> bibles;
  final List<DictionaryMeta> dictionaries;
  final List<Book> books;
  final Set<String> installedBookIds;
  final List<AudioDownloadedSeriesItem> audioSeries;

  // Global bundle & study state
  final bool booksBundleInstalled;
  final bool isBooksBundleDownloading;
  final double booksBundleProgress;

  final Set<String> installedArticleLanguages;
  final Set<String> downloadingArticleLanguages;

  final bool songsInstalled;
  final bool isSongsDownloading;
  final double songsProgress;

  final bool studyDbInstalled;
  final bool isStudyDbDownloading;
  final double studyDbProgress;

  final bool isCoreBundleDownloading;
  final double coreBundleProgress;

  // Unified search & scoped category filter state
  final String globalSearch;
  final Map<DownloadCategory, String> categoryLanguageFilters;
  final Map<DownloadCategory, bool> categorySavedOnly;
  final Set<String> downloadingFontFamilies;
  final Set<String> downloadingBookIds;

  // Legacy search & toggle fields kept for backward compatibility
  final String bibleSearch;
  final String dictSearch;
  final String bookSearch;
  final bool onlyInstalled;
  final String? errorMessage;

  const DownloadsState({
    this.storage = const StorageBreakdown(),
    this.isLoading = false,
    this.bibles = BibleDownloadManager.catalog,
    this.dictionaries = DictionaryDownloadManager.catalog,
    this.books = const [],
    this.installedBookIds = const {},
    this.audioSeries = const [],
    this.booksBundleInstalled = false,
    this.isBooksBundleDownloading = false,
    this.booksBundleProgress = 0.0,
    this.installedArticleLanguages = const {},
    this.downloadingArticleLanguages = const {},
    this.songsInstalled = false,
    this.isSongsDownloading = false,
    this.songsProgress = 0.0,
    this.studyDbInstalled = false,
    this.isStudyDbDownloading = false,
    this.studyDbProgress = 0.0,
    this.isCoreBundleDownloading = false,
    this.coreBundleProgress = 0.0,
    this.globalSearch = '',
    this.categoryLanguageFilters = const {},
    this.categorySavedOnly = const {},
    this.downloadingFontFamilies = const {},
    this.downloadingBookIds = const {},
    this.bibleSearch = '',
    this.dictSearch = '',
    this.bookSearch = '',
    this.onlyInstalled = false,
    this.errorMessage,
  });

  String get bibleLanguageFilter =>
      categoryLanguageFilters[DownloadCategory.bibles] ?? 'All';

  String get dictFilter =>
      categoryLanguageFilters[DownloadCategory.dictionaries] ?? 'All';

  String get bookLanguageFilter =>
      categoryLanguageFilters[DownloadCategory.books] ?? 'All';

  DownloadsState copyWith({
    StorageBreakdown? storage,
    bool? isLoading,
    List<BibleVersionMeta>? bibles,
    List<DictionaryMeta>? dictionaries,
    List<Book>? books,
    Set<String>? installedBookIds,
    List<AudioDownloadedSeriesItem>? audioSeries,
    bool? booksBundleInstalled,
    bool? isBooksBundleDownloading,
    double? booksBundleProgress,
    Set<String>? installedArticleLanguages,
    Set<String>? downloadingArticleLanguages,
    bool? songsInstalled,
    bool? isSongsDownloading,
    double? songsProgress,
    bool? studyDbInstalled,
    bool? isStudyDbDownloading,
    double? studyDbProgress,
    bool? isCoreBundleDownloading,
    double? coreBundleProgress,
    String? globalSearch,
    Map<DownloadCategory, String>? categoryLanguageFilters,
    Map<DownloadCategory, bool>? categorySavedOnly,
    Set<String>? downloadingFontFamilies,
    Set<String>? downloadingBookIds,
    String? bibleSearch,
    String? bibleLanguageFilter,
    String? dictSearch,
    String? dictFilter,
    String? bookSearch,
    String? bookLanguageFilter,
    bool? onlyInstalled,
    String? errorMessage,
    bool clearError = false,
  }) {
    var nextLangFilters = categoryLanguageFilters ?? this.categoryLanguageFilters;
    if (bibleLanguageFilter != null ||
        dictFilter != null ||
        bookLanguageFilter != null) {
      nextLangFilters = Map<DownloadCategory, String>.from(nextLangFilters);
      if (bibleLanguageFilter != null) {
        nextLangFilters[DownloadCategory.bibles] = bibleLanguageFilter;
      }
      if (dictFilter != null) {
        nextLangFilters[DownloadCategory.dictionaries] = dictFilter;
      }
      if (bookLanguageFilter != null) {
        nextLangFilters[DownloadCategory.books] = bookLanguageFilter;
      }
    }

    return DownloadsState(
      storage: storage ?? this.storage,
      isLoading: isLoading ?? this.isLoading,
      bibles: bibles ?? this.bibles,
      dictionaries: dictionaries ?? this.dictionaries,
      books: books ?? this.books,
      installedBookIds: installedBookIds ?? this.installedBookIds,
      audioSeries: audioSeries ?? this.audioSeries,
      booksBundleInstalled: booksBundleInstalled ?? this.booksBundleInstalled,
      isBooksBundleDownloading:
          isBooksBundleDownloading ?? this.isBooksBundleDownloading,
      booksBundleProgress: booksBundleProgress ?? this.booksBundleProgress,
      installedArticleLanguages:
          installedArticleLanguages ?? this.installedArticleLanguages,
      downloadingArticleLanguages:
          downloadingArticleLanguages ?? this.downloadingArticleLanguages,
      songsInstalled: songsInstalled ?? this.songsInstalled,
      isSongsDownloading: isSongsDownloading ?? this.isSongsDownloading,
      songsProgress: songsProgress ?? this.songsProgress,
      studyDbInstalled: studyDbInstalled ?? this.studyDbInstalled,
      isStudyDbDownloading: isStudyDbDownloading ?? this.isStudyDbDownloading,
      studyDbProgress: studyDbProgress ?? this.studyDbProgress,
      isCoreBundleDownloading:
          isCoreBundleDownloading ?? this.isCoreBundleDownloading,
      coreBundleProgress: coreBundleProgress ?? this.coreBundleProgress,
      globalSearch: globalSearch ?? this.globalSearch,
      categoryLanguageFilters: nextLangFilters,
      categorySavedOnly: categorySavedOnly ?? this.categorySavedOnly,
      downloadingFontFamilies:
          downloadingFontFamilies ?? this.downloadingFontFamilies,
      downloadingBookIds: downloadingBookIds ?? this.downloadingBookIds,
      bibleSearch: bibleSearch ?? this.bibleSearch,
      dictSearch: dictSearch ?? this.dictSearch,
      bookSearch: bookSearch ?? this.bookSearch,
      onlyInstalled: onlyInstalled ?? this.onlyInstalled,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
    );
  }
}
