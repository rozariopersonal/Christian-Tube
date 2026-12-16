import 'dart:async';
import 'package:flutter/foundation.dart';

import '../../articles/services/articles_download_manager.dart';
import '../../audio/services/audio_download_service.dart';
import '../../audio/services/audio_local_library.dart';
import '../../bible/services/study/bible_study_updater.dart';
import '../../books/models/book.dart';
import '../../books/services/book_service.dart';
import '../../dictionary/services/dictionary_download_manager.dart';
import '../../engines/scripture/models/bible_version_meta.dart';
import '../../engines/scripture/services/bible_download_manager.dart';
import '../../songs/services/songs_download_manager.dart';
import '../../../shared/services/reader_fonts_service.dart';
import '../models/download_category.dart';
import '../models/downloads_state.dart';
import '../services/download_catalog_and_tracker_helper.dart';
import '../services/download_filter_helper.dart';
import '../services/storage_calculator_service.dart';

/// Central controller managing the state, operations, and disk accounting
/// across all offline download resources in ChristianApp.
class DownloadsController extends ChangeNotifier {
  final BibleDownloadManager _bibleManager;
  final DictionaryDownloadManager _dictManager;
  final BookService _bookService;
  final SongsDownloadManager _songsManager;
  final ArticlesDownloadManager _articlesManager;
  final AudioLocalLibrary _audioLibrary;
  final AudioDownloadService _audioDownloadService;
  final StorageCalculatorService _storageService;
  final ReaderFontsService _fontsService;

  DownloadsState _state = const DownloadsState(isLoading: true);
  DownloadsState get state => _state;

  bool _isDisposed = false;
  Timer? _storageDebounce;
  final Set<String> _activeBatchKeys = <String>{};

  static const List<ArticleLanguagePack> articlePackages =
      DownloadCatalogAndTrackerHelper.articlePackages;

  static const List<LanguagePackDef> languagePacks =
      DownloadCatalogAndTrackerHelper.languagePacks;

  DownloadsController({
    BibleDownloadManager? bibleManager,
    DictionaryDownloadManager? dictManager,
    BookService? bookService,
    SongsDownloadManager? songsManager,
    ArticlesDownloadManager? articlesManager,
    AudioLocalLibrary? audioLibrary,
    AudioDownloadService? audioDownloadService,
    StorageCalculatorService? storageService,
    ReaderFontsService? fontsService,
  })  : _bibleManager = bibleManager ?? BibleDownloadManager(),
        _dictManager = dictManager ?? DictionaryDownloadManager(),
        _bookService = bookService ?? BookService.instance,
        _songsManager = songsManager ?? SongsDownloadManager(),
        _articlesManager = articlesManager ?? ArticlesDownloadManager(),
        _audioLibrary = audioLibrary ?? AudioLocalLibrary(),
        _audioDownloadService =
            audioDownloadService ?? AudioDownloadService.instance,
        _storageService = storageService ?? StorageCalculatorService.instance,
        _fontsService = fontsService ?? ReaderFontsService.instance {
    _init();
  }

  void _init() {
    _bibleManager.addListener(_onServiceNotification);
    _dictManager.addListener(_onServiceNotification);
    _bookService.addListener(_onServiceNotification);
    _songsManager.addListener(_onServiceNotification);
    _articlesManager.addListener(_onServiceNotification);
    _audioDownloadService.addListener(_onServiceNotification);
    _fontsService.addListener(_onServiceNotification);
    unawaited(refreshAll());
  }

  @override
  void dispose() {
    _isDisposed = true;
    _bibleManager.removeListener(_onServiceNotification);
    _dictManager.removeListener(_onServiceNotification);
    _bookService.removeListener(_onServiceNotification);
    _songsManager.removeListener(_onServiceNotification);
    _articlesManager.removeListener(_onServiceNotification);
    _audioDownloadService.removeListener(_onServiceNotification);
    _fontsService.removeListener(_onServiceNotification);
    _storageDebounce?.cancel();
    super.dispose();
  }

  void _onServiceNotification() {
    if (_isDisposed) return;
    _syncServiceProgress();
    notifyListeners();
    _storageDebounce?.cancel();
    _storageDebounce = Timer(const Duration(milliseconds: 600), () {
      if (!_isDisposed) unawaited(_refreshStorageOnly());
    });
  }

  Future<void> _refreshStorageOnly() async {
    try {
      final storage = await _storageService.calculateBreakdown(
        bibleManager: _bibleManager,
        dictManager: _dictManager,
        bookService: _bookService,
        songsManager: _songsManager,
        articlesManager: _articlesManager,
      );
      final audioSeries = await _storageService.scanDownloadedAudioSeries();
      if (!_isDisposed) {
        _state = _state.copyWith(storage: storage, audioSeries: audioSeries);
        notifyListeners();
      }
    } catch (_) {}
  }

  void _syncServiceProgress() {
    _state = _state.copyWith(
      isBooksBundleDownloading: _bookService.isDownloading,
      booksBundleProgress: _bookService.downloadProgress,
      installedArticleLanguages: _articlesManager.installedLanguages,
      downloadingArticleLanguages: _articlesManager.downloadingLanguages,
      songsInstalled: _songsManager.isInstalled,
      isSongsDownloading: _songsManager.isDownloading,
      songsProgress: _songsManager.downloadProgress,
    );
  }

  /// Full refresh of installed states, disk accounting, and catalogs.
  Future<void> refreshAll() async {
    if (_isDisposed) return;
    _state = _state.copyWith(isLoading: true);
    notifyListeners();

    unawaited(_fontsService.loadCatalog());
    await _fontsService.scanInstalledFonts();

    _bibleManager.refreshInstalledList();
    await _dictManager.initialize();
    await _bookService.initialize();
    await _songsManager.initialize();
    await _articlesManager.initialize();

    final books = await _bookService.isInstalled();
    final studyDb = await BibleStudyUpdater.isDownloaded();
    final installedBookIds = await _bookService.getInstalledBookIds();
    final catalog = await _bookService.getCatalogFromAsset();

    final storage = await _storageService.calculateBreakdown(
      bibleManager: _bibleManager,
      dictManager: _dictManager,
      bookService: _bookService,
      songsManager: _songsManager,
      articlesManager: _articlesManager,
    );
    final audioSeries = await _storageService.scanDownloadedAudioSeries();

    if (_isDisposed) return;
    _state = _state.copyWith(
      isLoading: false,
      storage: storage,
      bibles: BibleDownloadManager.availableVersions(
        installedIds: _bibleManager.installedIds,
      ).toList(),
      dictionaries: DictionaryDownloadManager.catalog,
      books: catalog,
      installedBookIds: installedBookIds,
      audioSeries: audioSeries,
      booksBundleInstalled: books,
      isBooksBundleDownloading: _bookService.isDownloading,
      booksBundleProgress: _bookService.downloadProgress,
      installedArticleLanguages: _articlesManager.installedLanguages,
      downloadingArticleLanguages: _articlesManager.downloadingLanguages,
      songsInstalled: _songsManager.isInstalled,
      isSongsDownloading: _songsManager.isDownloading,
      songsProgress: _songsManager.downloadProgress,
      studyDbInstalled: studyDb,
    );
    notifyListeners();
  }

  // --- Filtering & Search ---

  String languageFilterFor(DownloadCategory category) =>
      _state.categoryLanguageFilters[category] ?? 'All';

  void setCategoryLanguageFilter(DownloadCategory category, String lang) {
    final next =
        Map<DownloadCategory, String>.from(_state.categoryLanguageFilters)
          ..[category] = lang;
    _state = _state.copyWith(categoryLanguageFilters: next);
    notifyListeners();
  }

  bool isSavedOnlyFor(DownloadCategory category) =>
      _state.categorySavedOnly[category] ?? _state.onlyInstalled;

  void setCategorySavedOnly(DownloadCategory category, bool savedOnly) {
    if (isSavedOnlyFor(category) == savedOnly) return;
    final next = Map<DownloadCategory, bool>.from(_state.categorySavedOnly)
      ..[category] = savedOnly;
    _state = _state.copyWith(categorySavedOnly: next);
    notifyListeners();
  }

  void toggleCategorySavedOnly(DownloadCategory category) {
    setCategorySavedOnly(category, !isSavedOnlyFor(category));
  }

  void resetCategoryFilters(DownloadCategory category) {
    final nextLang =
        Map<DownloadCategory, String>.from(_state.categoryLanguageFilters)
          ..remove(category);
    final nextSaved = Map<DownloadCategory, bool>.from(_state.categorySavedOnly)
      ..remove(category);
    _state = _state.copyWith(
      categoryLanguageFilters: nextLang,
      categorySavedOnly: nextSaved,
      globalSearch: '',
      onlyInstalled: false,
    );
    notifyListeners();
  }

  void setGlobalSearch(String q) {
    _state = _state.copyWith(globalSearch: q);
    notifyListeners();
  }

  /// Clears [DownloadsState.globalSearch] without notifying listeners.
  /// Safe to call from `didUpdateWidget` during a build pass.
  void clearGlobalSearchSilently() {
    if (_state.globalSearch.isEmpty) return;
    _state = _state.copyWith(globalSearch: '');
  }

  void setBibleSearch(String q) {
    _state = _state.copyWith(bibleSearch: q);
    notifyListeners();
  }

  void setBibleLanguageFilter(String lang) =>
      setCategoryLanguageFilter(DownloadCategory.bibles, lang);

  void setDictSearch(String q) {
    _state = _state.copyWith(dictSearch: q);
    notifyListeners();
  }

  void setDictFilter(String f) =>
      setCategoryLanguageFilter(DownloadCategory.dictionaries, f);

  void setBookSearch(String q) {
    _state = _state.copyWith(bookSearch: q);
    notifyListeners();
  }

  void setBookLanguageFilter(String lang) =>
      setCategoryLanguageFilter(DownloadCategory.books, lang);

  void toggleOnlyInstalled() {
    _state = _state.copyWith(onlyInstalled: !_state.onlyInstalled);
    notifyListeners();
  }

  void clearError() {
    _state = _state.copyWith(clearError: true);
    notifyListeners();
  }

  String _effectiveQuery(String legacyQuery) =>
      _state.globalSearch.trim().isNotEmpty ? _state.globalSearch : legacyQuery;

  List<BibleVersionMeta> get filteredBibles =>
      DownloadFilterHelper.filterBibles(
        items: _state.bibles,
        query: _effectiveQuery(_state.bibleSearch),
        languageFilter: languageFilterFor(DownloadCategory.bibles),
        savedOnly: isSavedOnlyFor(DownloadCategory.bibles),
        isInstalled: isBibleInstalled,
      );

  List<Book> get filteredBooks => DownloadFilterHelper.filterBooks(
        items: _state.books,
        query: _effectiveQuery(_state.bookSearch),
        languageFilter: languageFilterFor(DownloadCategory.books),
        savedOnly: isSavedOnlyFor(DownloadCategory.books),
        isInstalled: isBookInstalled,
      );

  List<ArticleLanguagePack> get filteredArticles =>
      DownloadFilterHelper.filterArticles(
        items: articlePackages,
        query: _state.globalSearch,
        languageFilter: languageFilterFor(DownloadCategory.articles),
        savedOnly: isSavedOnlyFor(DownloadCategory.articles),
        isInstalled: isArticleLanguageInstalled,
      );

  List<DictionaryMeta> get filteredDictionaries =>
      DownloadFilterHelper.filterDictionaries(
        items: _state.dictionaries,
        query: _effectiveQuery(_state.dictSearch),
        languageFilter: languageFilterFor(DownloadCategory.dictionaries),
        savedOnly: isSavedOnlyFor(DownloadCategory.dictionaries),
        isInstalled: isDictInstalled,
      );

  static final List<DownloadFontItem> _cachedAllFonts =
      DownloadFilterHelper.buildFontCatalog();

  List<DownloadFontItem> get allFonts => _cachedAllFonts;

  List<DownloadFontItem> get filteredFonts => DownloadFilterHelper.filterFonts(
        items: allFonts,
        query: _state.globalSearch,
        languageFilter: languageFilterFor(DownloadCategory.fonts),
        savedOnly: isSavedOnlyFor(DownloadCategory.fonts),
        isInstalled: isFontInstalled,
      );

  /// Unfiltered Global Search accessors so per-category language/saved chips
  /// never silently hide matches in [DownloadsSearchResults].
  List<BibleVersionMeta> get globalSearchBibles =>
      DownloadFilterHelper.filterBibles(
        items: _state.bibles,
        query: _state.globalSearch,
        languageFilter: 'All',
        savedOnly: false,
        isInstalled: isBibleInstalled,
      );

  List<Book> get globalSearchBooks => DownloadFilterHelper.filterBooks(
        items: _state.books,
        query: _state.globalSearch,
        languageFilter: 'All',
        savedOnly: false,
        isInstalled: isBookInstalled,
      );

  List<ArticleLanguagePack> get globalSearchArticles =>
      DownloadFilterHelper.filterArticles(
        items: articlePackages,
        query: _state.globalSearch,
        languageFilter: 'All',
        savedOnly: false,
        isInstalled: isArticleLanguageInstalled,
      );

  List<DictionaryMeta> get globalSearchDictionaries =>
      DownloadFilterHelper.filterDictionaries(
        items: _state.dictionaries,
        query: _state.globalSearch,
        languageFilter: 'All',
        savedOnly: false,
        isInstalled: isDictInstalled,
      );

  List<DownloadFontItem> get globalSearchFonts =>
      DownloadFilterHelper.filterFonts(
        items: allFonts,
        query: _state.globalSearch,
        languageFilter: 'All',
        savedOnly: false,
        isInstalled: isFontInstalled,
      );

  List<AudioDownloadedSeriesItem> get filteredAudio =>
      DownloadFilterHelper.filterAudio(
        items: _state.audioSeries,
        query: _state.globalSearch,
      );

  // --- Bible Operations ---

  bool isBibleInstalled(String id) => _bibleManager.isInstalled(id);
  bool isBibleDownloading(String id) => _bibleManager.isDownloading(id);
  double getBibleProgress(String id) => _bibleManager.getProgress(id);
  bool isBibleIndeterminate(String id) => _bibleManager.isIndeterminate(id);

  Future<void> downloadBible(BibleVersionMeta bible) async {
    if (_isDisposed) return;
    try {
      if (!await _bibleManager.downloadVersion(bible)) {
        _setError('Could not install ${bible.name}. Please try again.');
      }
    } catch (e) {
      _setError('Failed to download ${bible.name}: $e');
    } finally {
      await refreshAll();
    }
  }

  /// Removes an installed Bible without affecting other translations.
  Future<bool> deleteBible(String id) async {
    if (_isDisposed) return false;
    try {
      await _bibleManager.removeVersion(id);
      return true;
    } catch (e) {
      _setError('Failed to remove Bible: $e');
      return false;
    } finally {
      await refreshAll();
    }
  }

  Future<void> downloadBiblesForLanguage(String langLabel) =>
      _runGuardedBatch('bibles:$langLabel', () async {
        final targets = _state.bibles
            .where((b) =>
                !b.isOnlineOnly &&
                !_bibleManager.isInstalled(b.id) &&
                (DownloadFilterHelper.matchesLanguageFilter(
                        b.languageCode, langLabel) ||
                    DownloadFilterHelper.matchesLanguageFilter(
                        b.language, langLabel)))
            .toList();
        for (final b in targets) {
          if (_isDisposed) return;
          await _bibleManager.downloadVersion(b);
        }
      });

  Future<void> removeBiblesForLanguage(String langLabel) =>
      _runGuardedBatch('rm_bibles:$langLabel', () async {
        final targets = _state.bibles
            .where((b) =>
                _bibleManager.isInstalled(b.id) &&
                (DownloadFilterHelper.matchesLanguageFilter(
                        b.languageCode, langLabel) ||
                    DownloadFilterHelper.matchesLanguageFilter(
                        b.language, langLabel)))
            .toList();
        for (final b in targets) {
          if (_isDisposed) return;
          await _bibleManager.removeVersion(b.id);
        }
      });

  // --- Dictionary Operations ---

  bool isDictInstalled(String id) => _dictManager.isInstalled(id);
  bool isDictDownloading(String id) => _dictManager.isDownloading(id);
  double getDictProgress(String id) => _dictManager.getProgress(id);

  Future<void> downloadDictionary(String id) async {
    if (_isDisposed) return;
    try {
      await _dictManager.downloadDictionary(id);
    } catch (e) {
      _setError('Failed to download dictionary: $e');
    } finally {
      await refreshAll();
    }
  }

  Future<void> deleteDictionary(String id) async {
    if (_isDisposed) return;
    try {
      await _dictManager.deleteDictionary(id);
    } catch (e) {
      _setError('Failed to remove dictionary: $e');
    } finally {
      await refreshAll();
    }
  }

  Future<void> downloadDictionariesForLanguage(String langLabel) =>
      _runGuardedBatch('dicts:$langLabel', () async {
        final targets = _state.dictionaries
            .where((d) =>
                !_dictManager.isInstalled(d.id) &&
                DownloadFilterHelper.matchesLanguageFilter(
                    d.languageCode, langLabel,
                    isBiblical: d.isBiblical))
            .toList();
        for (final d in targets) {
          if (_isDisposed) return;
          await _dictManager.downloadDictionary(d.id);
        }
      });

  Future<void> removeDictionariesForLanguage(String langLabel) =>
      _runGuardedBatch('rm_dicts:$langLabel', () async {
        final targets = _state.dictionaries
            .where((d) =>
                _dictManager.isInstalled(d.id) &&
                DownloadFilterHelper.matchesLanguageFilter(
                    d.languageCode, langLabel,
                    isBiblical: d.isBiblical))
            .toList();
        for (final d in targets) {
          if (_isDisposed) return;
          await _dictManager.deleteDictionary(d.id);
        }
      });

  // --- Book Operations ---

  bool isBookInstalled(String id) => _state.installedBookIds.contains(id);
  bool isBookDownloading(String id) =>
      _state.downloadingBookIds.contains(id) ||
      _bookService.isBookDownloading(id);

  Future<void> downloadBooksBundle() async {
    if (_isDisposed) return;
    try {
      await _bookService.downloadAndInstall();
    } catch (e) {
      _setError('Failed to download books library: $e');
    } finally {
      await refreshAll();
    }
  }

  Future<void> deleteBooksBundle() async {
    if (_isDisposed) return;
    try {
      await _bookService.removeAllBooks();
    } catch (e) {
      _setError('Failed to remove books library: $e');
    } finally {
      await refreshAll();
    }
  }

  Future<void> downloadSingleBook(String id, {String? language}) async {
    if (_isDisposed || _state.downloadingBookIds.contains(id)) return;
    _setBookDownloading(id, true);
    try {
      await _bookService.downloadSingleBook(id, language: language);
      _setBookInstalled(id, true);
    } catch (e) {
      _setError('Failed to download book: $e');
    } finally {
      _setBookDownloading(id, false);
    }
    await refreshAll();
  }

  Future<void> deleteBook(String id) async {
    if (_isDisposed) return;
    try {
      await _bookService.removeBookDownload(id);
      _setBookInstalled(id, false);
    } catch (e) {
      _setError('Failed to remove book: $e');
    } finally {
      await refreshAll();
    }
  }

  Future<void> downloadBooksForLanguage(String langLabel) =>
      _runGuardedBatch('books:$langLabel', () async {
        final targets = _state.books
            .where((b) =>
                !_state.installedBookIds.contains(b.id) &&
                DownloadFilterHelper.matchesLanguageFilter(
                    b.language, langLabel))
            .toList();
        for (final b in targets) {
          if (_isDisposed) return;
          _setBookDownloading(b.id, true);
          try {
            await _bookService.downloadSingleBook(b.id, language: b.language);
            _setBookInstalled(b.id, true);
          } finally {
            _setBookDownloading(b.id, false);
          }
        }
      });

  Future<void> removeBooksForLanguage(String langLabel) =>
      _runGuardedBatch('rm_books:$langLabel', () async {
        final targets = _state.books
            .where((b) =>
                _state.installedBookIds.contains(b.id) &&
                DownloadFilterHelper.matchesLanguageFilter(
                    b.language, langLabel))
            .toList();
        for (final b in targets) {
          if (_isDisposed) return;
          await _bookService.removeBookDownload(b.id);
          _setBookInstalled(b.id, false);
        }
      });

  // --- Songs, Articles, Fonts, Study DB, Audio ---

  Future<void> downloadSongs({String? language}) async {
    if (_isDisposed) return;
    try {
      await _songsManager.download(language: language);
    } catch (e) {
      _setError('Failed to download songbook: $e');
    } finally {
      await refreshAll();
    }
  }

  Future<void> deleteSongs() async {
    if (_isDisposed) return;
    try {
      await _songsManager.delete();
    } catch (e) {
      _setError('Failed to remove songbook: $e');
    } finally {
      await refreshAll();
    }
  }

  bool isArticleLanguageInstalled(String lang) =>
      _articlesManager.isInstalled(lang);
  bool isArticleLanguageDownloading(String lang) =>
      _articlesManager.isDownloading(lang);
  double getArticleLanguageProgress(String lang) =>
      _articlesManager.getProgress(lang);

  Future<void> downloadArticlesLanguage(String lang) async {
    if (_isDisposed) return;
    _syncServiceProgress();
    notifyListeners();
    try {
      await _articlesManager.downloadLanguage(lang);
    } catch (e) {
      _setError('Failed to download articles: $e');
    } finally {
      await refreshAll();
    }
  }

  Future<void> deleteArticlesLanguage(String lang) async {
    if (_isDisposed) return;
    try {
      await _articlesManager.deleteLanguage(lang);
    } catch (e) {
      _setError('Failed to remove articles: $e');
    } finally {
      await refreshAll();
    }
  }

  Future<void> downloadAllArticles() =>
      _runGuardedBatch('articles:all', () async {
        for (final pkg in articlePackages) {
          if (_isDisposed) return;
          if (!_articlesManager.isInstalled(pkg.code)) {
            await _articlesManager.downloadLanguage(pkg.code);
          }
        }
      });

  Future<void> removeAllArticles() =>
      _runGuardedBatch('rm_articles:all', () async {
        for (final lang in _articlesManager.installedLanguages.toList()) {
          if (_isDisposed) return;
          await _articlesManager.deleteLanguage(lang);
        }
      });

  Future<void> downloadArticlesForLanguage(String langLabel) =>
      _runGuardedBatch('articles:$langLabel', () async {
        final targets = articlePackages
            .where((p) =>
                !_articlesManager.isInstalled(p.code) &&
                DownloadFilterHelper.matchesLanguageFilter(p.code, langLabel))
            .toList();
        for (final pack in targets) {
          if (_isDisposed) return;
          await _articlesManager.downloadLanguage(pack.code);
        }
      });

  Future<void> removeArticlesForLanguage(String langLabel) =>
      _runGuardedBatch('rm_articles:$langLabel', () async {
        final targets = articlePackages
            .where((p) =>
                _articlesManager.isInstalled(p.code) &&
                DownloadFilterHelper.matchesLanguageFilter(p.code, langLabel))
            .toList();
        for (final pack in targets) {
          if (_isDisposed) return;
          await _articlesManager.deleteLanguage(pack.code);
        }
      });

  bool isFontInstalled(DownloadFontItem item) =>
      _fontsService.isFamilyInstalledSync(item.fontFamily);
  bool isFontDownloading(DownloadFontItem item) =>
      _state.downloadingFontFamilies.contains(item.fontFamily) ||
      _fontsService.isLoading(item.fontFamily);

  Future<void> downloadFont(DownloadFontItem item) async {
    if (_isDisposed ||
        _state.downloadingFontFamilies.contains(item.fontFamily)) {
      return;
    }
    _setFontDownloading(item.fontFamily, true);
    try {
      await _fontsService.ensureFamily(item.fontFamily);
    } catch (e) {
      _setError('Failed to download font ${item.option.name}: $e');
    } finally {
      _setFontDownloading(item.fontFamily, false);
    }
    await refreshAll();
  }

  Future<void> deleteFont(DownloadFontItem item) async {
    if (_isDisposed) return;
    try {
      await _fontsService.deleteFont(item.fontFamily);
    } catch (e) {
      _setError('Failed to delete font ${item.option.name}: $e');
    }
    await refreshAll();
  }

  Future<void> downloadFontsForLanguage(String langLabel) =>
      _runGuardedBatch('fonts:$langLabel', () async {
        final targets = allFonts
            .where((f) =>
                !isFontInstalled(f) &&
                DownloadFilterHelper.matchesLanguageFilter(
                    f.canonicalLang, langLabel))
            .toList();
        for (final f in targets) {
          if (_isDisposed) return;
          _setFontDownloading(f.fontFamily, true);
          try {
            await _fontsService.ensureFamily(f.fontFamily);
          } finally {
            _setFontDownloading(f.fontFamily, false);
          }
        }
      });

  Future<void> removeFontsForLanguage(String langLabel) =>
      _runGuardedBatch('rm_fonts:$langLabel', () async {
        final targets = allFonts
            .where((f) =>
                isFontInstalled(f) &&
                DownloadFilterHelper.matchesLanguageFilter(
                    f.canonicalLang, langLabel))
            .toList();
        for (final f in targets) {
          if (_isDisposed) return;
          await _fontsService.deleteFont(f.fontFamily);
        }
      });

  Future<void> downloadStudyDb({String versionId = 'taobvsi'}) async {
    if (_isDisposed || _state.isStudyDbDownloading) return;
    _state = _state.copyWith(isStudyDbDownloading: true, studyDbProgress: 0.0);
    notifyListeners();
    try {
      await BibleStudyUpdater.downloadUpdate((progress) {
        if (!_isDisposed) {
          _state = _state.copyWith(studyDbProgress: progress);
          notifyListeners();
        }
      }, versionId: versionId);
      if (_isDisposed) return;
      _state =
          _state.copyWith(isStudyDbDownloading: false, studyDbInstalled: true);
    } catch (e) {
      debugPrint('Study DB download error: $e');
      if (_isDisposed) return;
      _state = _state.copyWith(
        isStudyDbDownloading: false,
        errorMessage:
            'Failed to download study database. Please check your connection.',
      );
    }
    await refreshAll();
  }

  Future<void> deleteStudyDb({String versionId = 'taobvsi'}) async {
    if (_isDisposed) return;
    try {
      await BibleStudyUpdater.removeDownload(versionId);
    } catch (e) {
      _setError('Failed to remove study database: $e');
    } finally {
      await refreshAll();
    }
  }

  Future<void> deleteAudioSeries(String seriesId) async {
    if (_isDisposed) return;
    try {
      await _audioLibrary.removeSeries(seriesId);
    } catch (e) {
      _setError('Failed to remove audio series: $e');
    } finally {
      await refreshAll();
    }
  }

  Future<void> clearAllAudio() async {
    if (_isDisposed) return;
    try {
      await _audioLibrary.removeAll();
    } catch (e) {
      _setError('Failed to clear audio downloads: $e');
    } finally {
      await refreshAll();
    }
  }

  // --- Core Bundle, Active Tracking, Language Packs & Storage ---

  Future<void> downloadCoreBundle() async {
    if (_isDisposed || _state.isCoreBundleDownloading) return;
    _state =
        _state.copyWith(isCoreBundleDownloading: true, coreBundleProgress: 0.05);
    notifyListeners();
    try {
      if (_isDisposed) return;
      _state = _state.copyWith(coreBundleProgress: 0.35);
      notifyListeners();
      if (!_dictManager.isInstalled('eastons')) {
        await _dictManager.downloadDictionary('eastons');
      }
      if (_isDisposed) return;
      _state = _state.copyWith(coreBundleProgress: 0.55);
      notifyListeners();
      if (!_dictManager.isInstalled('strongs')) {
        await _dictManager.downloadDictionary('strongs');
      }
      if (_isDisposed) return;
      _state = _state.copyWith(coreBundleProgress: 0.75);
      notifyListeners();
      if (!_state.booksBundleInstalled) {
        await _bookService.downloadAndInstall();
      }
      if (_isDisposed) return;
      _state = _state.copyWith(
          coreBundleProgress: 1.0, isCoreBundleDownloading: false);
    } catch (e) {
      debugPrint('Core bundle download error: $e');
      if (_isDisposed) return;
      _state = _state.copyWith(
        isCoreBundleDownloading: false,
        errorMessage:
            'Failed to complete core bundle download. Please check your connection.',
      );
    }
    await refreshAll();
  }

  bool get isAnyDownloading => DownloadCatalogAndTrackerHelper.isAnyDownloading(
        state: _state,
        bibleManager: _bibleManager,
        dictManager: _dictManager,
        bookService: _bookService,
        songsManager: _songsManager,
        articlesManager: _articlesManager,
        audioDownloadService: _audioDownloadService,
      );

  int get activeDownloadsCount =>
      DownloadCatalogAndTrackerHelper.activeDownloadsCount(
        state: _state,
        bibleManager: _bibleManager,
        dictManager: _dictManager,
        bookService: _bookService,
        songsManager: _songsManager,
        articlesManager: _articlesManager,
        audioDownloadService: _audioDownloadService,
      );

  double get overallDownloadProgress =>
      DownloadCatalogAndTrackerHelper.overallDownloadProgress(
        state: _state,
        bibleManager: _bibleManager,
        dictManager: _dictManager,
        bookService: _bookService,
        songsManager: _songsManager,
        articlesManager: _articlesManager,
        audioDownloadService: _audioDownloadService,
      );

  bool get isOverallProgressIndeterminate =>
      DownloadCatalogAndTrackerHelper.isOverallProgressIndeterminate(
        state: _state,
        bibleManager: _bibleManager,
        dictManager: _dictManager,
        bookService: _bookService,
        songsManager: _songsManager,
        articlesManager: _articlesManager,
        audioDownloadService: _audioDownloadService,
      );

  String get activeDownloadsSummary =>
      DownloadCatalogAndTrackerHelper.activeDownloadsSummary(
        state: _state,
        bibleManager: _bibleManager,
        dictManager: _dictManager,
        bookService: _bookService,
        songsManager: _songsManager,
        articlesManager: _articlesManager,
        audioDownloadService: _audioDownloadService,
      );

  DownloadCategory get firstActiveCategory =>
      DownloadCatalogAndTrackerHelper.firstActiveCategory(
        state: _state,
        bibleManager: _bibleManager,
        dictManager: _dictManager,
        bookService: _bookService,
        songsManager: _songsManager,
        articlesManager: _articlesManager,
        audioDownloadService: _audioDownloadService,
      );

  int get firstActiveCategoryTabIndex {
    switch (firstActiveCategory) {
      case DownloadCategory.overview:
        return 0;
      case DownloadCategory.bibles:
        return 1;
      case DownloadCategory.dictionaries:
        return 2;
      case DownloadCategory.books:
      case DownloadCategory.articles:
        return 3;
      case DownloadCategory.audio:
        return 4;
      case DownloadCategory.songs:
        return 5;
      case DownloadCategory.fonts:
        return 6;
    }
  }

  LanguagePackDef? _findLanguagePack(String langCode) {
    for (final p in languagePacks) {
      if (p.code == langCode) return p;
    }
    return null;
  }

  bool isLanguagePackInstalled(String langCode) {
    final pack = _findLanguagePack(langCode);
    if (pack == null) return false;
    final canonicalBibleId = BibleDownloadManager.getMeta(pack.bibleId).id;
    return _bibleManager.isInstalled(canonicalBibleId) &&
        (pack.dictId == null || _dictManager.isInstalled(pack.dictId!)) &&
        (pack.artLang == null || _articlesManager.isInstalled(pack.artLang!));
  }

  bool isLanguagePackDownloading(String langCode) {
    final pack = _findLanguagePack(langCode);
    if (pack == null) return false;
    final canonicalBibleId = BibleDownloadManager.getMeta(pack.bibleId).id;
    return _bibleManager.isDownloading(canonicalBibleId) ||
        (pack.dictId != null && _dictManager.isDownloading(pack.dictId!)) ||
        (pack.artLang != null &&
            _articlesManager.isDownloading(pack.artLang!)) ||
        (pack.includeSongs && _songsManager.isDownloading);
  }

  Future<void> downloadLanguagePack(String langCode) async {
    final pack = _findLanguagePack(langCode);
    if (pack == null || _isDisposed) return;
    final bibleMeta = BibleDownloadManager.getMeta(pack.bibleId);
    if (!bibleMeta.isOnlineOnly &&
        !_bibleManager.isInstalled(bibleMeta.id) &&
        !_bibleManager.isDownloading(bibleMeta.id)) {
      unawaited(_bibleManager.downloadVersion(bibleMeta));
    }
    if (pack.dictId != null &&
        !_dictManager.isInstalled(pack.dictId!) &&
        !_dictManager.isDownloading(pack.dictId!)) {
      unawaited(_dictManager.downloadDictionary(pack.dictId!));
    }
    if (pack.artLang != null &&
        !_articlesManager.isInstalled(pack.artLang!) &&
        !_articlesManager.isDownloading(pack.artLang!)) {
      unawaited(_articlesManager.downloadLanguage(pack.artLang!));
    }
    if (pack.includeSongs &&
        !_songsManager.isInstalled &&
        !_songsManager.isDownloading) {
      unawaited(_songsManager.download());
    }
    _syncServiceProgress();
    notifyListeners();
  }

  Future<void> batchDownloadBibles(List<BibleVersionMeta> bibles) async {
    for (final b in bibles) {
      if (_isDisposed) return;
      if (!b.isOnlineOnly && !_bibleManager.isInstalled(b.id)) {
        await _bibleManager.downloadVersion(b);
      }
    }
    await refreshAll();
  }

  Future<void> batchDeleteBibles(List<String> ids) async {
    for (final id in ids) {
      if (_isDisposed) return;
      await _bibleManager.removeVersion(id);
    }
    await refreshAll();
  }

  Future<void> batchDownloadBooks(
      List<({String id, String? language})> items) async {
    for (final item in items) {
      if (_isDisposed) return;
      if (!_state.installedBookIds.contains(item.id)) {
        await _bookService.downloadSingleBook(item.id,
            language: item.language);
        _setBookInstalled(item.id, true);
      }
    }
    await refreshAll();
  }

  Future<void> batchDeleteBooks(List<String> bookIds) async {
    for (final id in bookIds) {
      if (_isDisposed) return;
      await _bookService.removeBookDownload(id);
      _setBookInstalled(id, false);
    }
    await refreshAll();
  }

  int storageBytesForCategory(DownloadCategory category) =>
      DownloadCatalogAndTrackerHelper.storageBytesForCategory(_state, category);

  Future<void> smartClean({
    bool clearAudio = false,
    bool clearFonts = false,
    bool clearArticles = false,
    bool clearSongs = false,
    List<String>? dictIdsToDelete,
  }) async {
    try {
      if (clearAudio) await _audioLibrary.removeAll();
      if (clearFonts) await _fontsService.removeAllDownloadedFonts();
      if (clearArticles) {
        for (final lang in _articlesManager.installedLanguages.toList()) {
          if (_isDisposed) return;
          await _articlesManager.deleteLanguage(lang);
        }
      }
      if (clearSongs) await _songsManager.delete();
      if (dictIdsToDelete != null) {
        for (final id in dictIdsToDelete) {
          if (_isDisposed) return;
          await _dictManager.deleteDictionary(id);
        }
      }
    } catch (e) {
      _setError('Failed to clean storage: $e');
    } finally {
      await refreshAll();
    }
  }

  Future<void> _runGuardedBatch(
      String key, Future<void> Function() action) async {
    if (_isDisposed || _activeBatchKeys.contains(key)) return;
    _activeBatchKeys.add(key);
    try {
      await action();
    } catch (e) {
      _setError('Download operation failed: $e');
    } finally {
      _activeBatchKeys.remove(key);
    }
    await refreshAll();
  }

  void _setBookDownloading(String id, bool active) {
    if (_isDisposed) return;
    final next = Set<String>.from(_state.downloadingBookIds);
    active ? next.add(id) : next.remove(id);
    _state = _state.copyWith(downloadingBookIds: next);
    notifyListeners();
  }

  void _setBookInstalled(String id, bool installed) {
    if (_isDisposed) return;
    final next = Set<String>.from(_state.installedBookIds);
    installed ? next.add(id) : next.remove(id);
    _state = _state.copyWith(installedBookIds: next);
    notifyListeners();
  }

  void _setFontDownloading(String family, bool active) {
    if (_isDisposed) return;
    final next = Set<String>.from(_state.downloadingFontFamilies);
    active ? next.add(family) : next.remove(family);
    _state = _state.copyWith(downloadingFontFamilies: next);
    notifyListeners();
  }

  void _setError(String message) {
    if (_isDisposed) return;
    _state = _state.copyWith(errorMessage: message);
    notifyListeners();
  }
}
