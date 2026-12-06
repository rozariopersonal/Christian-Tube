import 'dart:io';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/articles/services/articles_download_manager.dart';
import 'package:mobile/features/audio/models/audio_track.dart';
import 'package:mobile/features/audio/services/audio_download_service.dart';
import 'package:mobile/features/audio/services/audio_local_library.dart';
import 'package:mobile/features/books/models/book.dart';
import 'package:mobile/features/books/services/book_service.dart';
import 'package:mobile/features/dictionary/services/dictionary_download_manager.dart';
import 'package:mobile/features/downloads/controllers/downloads_controller.dart';
import 'package:mobile/features/downloads/models/download_category.dart';
import 'package:mobile/features/downloads/models/downloads_state.dart';
import 'package:mobile/features/downloads/models/storage_breakdown.dart';
import 'package:mobile/features/downloads/services/download_catalog_and_tracker_helper.dart';
import 'package:mobile/features/downloads/services/download_language_resolver.dart';
import 'package:mobile/features/downloads/services/storage_calculator_service.dart';
import 'package:mobile/features/engines/scripture/models/bible_version_meta.dart';
import 'package:mobile/features/engines/scripture/services/bible_download_manager.dart';
import 'package:mobile/features/songs/services/songs_download_manager.dart';
import 'package:mobile/shared/models/font_catalog.dart';
import 'package:mobile/shared/services/reader_fonts_service.dart';
import 'package:mocktail/mocktail.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

class _MockStorageCalculatorService extends Mock
    implements StorageCalculatorService {}

class _MockBibleDownloadManager extends Mock implements BibleDownloadManager {}

class _MockDictionaryDownloadManager extends Mock
    implements DictionaryDownloadManager {}

class _MockBookService extends Mock implements BookService {}

class _MockSongsDownloadManager extends Mock implements SongsDownloadManager {}

class _MockArticlesDownloadManager extends Mock
    implements ArticlesDownloadManager {}

class _MockAudioLocalLibrary extends Mock implements AudioLocalLibrary {}

class _MockAudioDownloadService extends Mock implements AudioDownloadService {}

class _MockReaderFontsService extends Mock implements ReaderFontsService {}

class _FakeBibleVersionMeta extends Fake implements BibleVersionMeta {}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() {
    registerFallbackValue(_FakeBibleVersionMeta());
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
    const channel = MethodChannel('plugins.flutter.io/path_provider');
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (MethodCall methodCall) async {
      return Directory.systemTemp.path;
    });
  });

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('StorageBreakdown formatting', () {
    test('formats zero bytes correctly', () {
      expect(StorageBreakdown.formatBytes(0), '0 B');
    });

    test('formats megabytes and gigabytes correctly', () {
      expect(StorageBreakdown.formatBytes(15 * 1024 * 1024), '15 MB');
      expect(StorageBreakdown.formatBytes(1500 * 1024 * 1024), '1.5 GB');
    });

    test('calculates percentage share correctly', () {
      const breakdown = StorageBreakdown(
        biblesBytes: 200,
        dictionariesBytes: 300,
        booksBytes: 500,
      );
      expect(breakdown.totalBytes, 1000);
      expect(breakdown.shareOf(200), 0.2);
      expect(breakdown.shareOf(500), 0.5);
    });
  });

  group('DownloadsController', () {
    late DownloadsController controller;

    setUp(() {
      controller = DownloadsController();
    });

    tearDown(() {
      controller.dispose();
    });

    test('initializes with catalog bibles and dictionaries', () {
      final state = controller.state;
      expect(state.bibles, isNotEmpty);
      expect(state.dictionaries, isNotEmpty);
      expect(state.bibleLanguageFilter, 'All');
      expect(state.dictFilter, 'All');
      expect(state.bookLanguageFilter, 'All');
      expect(state.onlyInstalled, isFalse);
    });

    test('updates search and filter parameters properly', () {
      controller.setBibleSearch('tamil');
      expect(controller.state.bibleSearch, 'tamil');

      controller.setBibleLanguageFilter('Indian');
      expect(controller.state.bibleLanguageFilter, 'Indian');

      controller.setDictSearch('greek');
      expect(controller.state.dictSearch, 'greek');

      controller.setDictFilter('Biblical');
      expect(controller.state.dictFilter, 'Biblical');

      controller.setBookSearch('grace');
      expect(controller.state.bookSearch, 'grace');

      controller.setBookLanguageFilter('English');
      expect(controller.state.bookLanguageFilter, 'English');

      controller.toggleOnlyInstalled();
      expect(controller.state.onlyInstalled, isTrue);
    });

    test('protects default base Bible translation from deletion', () async {
      final result = await controller.deleteBible(BibleDownloadManager.defaultVersionId);
      expect(result, isFalse, reason: 'Default version must be protected');
    });

    test('isBookInstalled strictly checks installedBookIds', () {
      expect(controller.isBookInstalled('unknown_book'), isFalse);
    });

    test('error state and clearError work as expected', () {
      expect(controller.state.errorMessage, isNull);
      controller.clearError();
      expect(controller.state.errorMessage, isNull);
    });

    test('scoped per-category filters do not leak across categories', () {
      controller.setCategoryLanguageFilter(DownloadCategory.bibles, 'Tamil');
      controller.toggleCategorySavedOnly(DownloadCategory.bibles);

      expect(controller.languageFilterFor(DownloadCategory.bibles), 'Tamil');
      expect(controller.isSavedOnlyFor(DownloadCategory.bibles), isTrue);

      expect(controller.languageFilterFor(DownloadCategory.dictionaries), 'All');
      expect(controller.isSavedOnlyFor(DownloadCategory.dictionaries), isFalse);

      expect(controller.languageFilterFor(DownloadCategory.books), 'All');
      expect(controller.isSavedOnlyFor(DownloadCategory.books), isFalse);

      controller.resetCategoryFilters(DownloadCategory.bibles);
      expect(controller.languageFilterFor(DownloadCategory.bibles), 'All');
      expect(controller.isSavedOnlyFor(DownloadCategory.bibles), isFalse);
    });

    test('setGlobalSearch filters user-facing fields without matching internal keys', () {
      controller.setGlobalSearch('Tamil');
      expect(controller.filteredBibles, isNotEmpty);
      expect(
        controller.filteredBibles.every((b) =>
            b.name.toLowerCase().contains('tamil') ||
            b.language.toLowerCase().contains('tamil') ||
            b.description.toLowerCase().contains('tamil') ||
            b.id.toLowerCase().contains('tamil')),
        isTrue,
      );
      expect(controller.filteredArticles.map((a) => a.code), contains('ta'));
      expect(controller.filteredFonts.every((f) => f.canonicalLang == 'ta'), isTrue);

      // Internal dictionary/font keys should not match user-facing fields
      controller.setGlobalSearch('ta_glossary');
      expect(controller.filteredDictionaries, isEmpty);
      expect(controller.filteredFonts, isEmpty);
      expect(controller.filteredArticles, isEmpty);

      controller.setGlobalSearch('noto_sans_tamil');
      expect(controller.filteredFonts, isEmpty);
    });

    test('storageBytesForCategory sums across all 7 browsing categories to totalBytes', () async {
      const mockBreakdown = StorageBreakdown(
        biblesBytes: 1000,
        studyDbBytes: 250,
        booksBytes: 400,
        articlesBytes: 300,
        dictionariesBytes: 500,
        fontsBytes: 150,
        audioBytes: 800,
        songsBytes: 200,
      );

      final mockStorage = _MockStorageCalculatorService();
      when(() => mockStorage.calculateBreakdown(
            bibleManager: any(named: 'bibleManager'),
            dictManager: any(named: 'dictManager'),
            bookService: any(named: 'bookService'),
            songsManager: any(named: 'songsManager'),
            articlesManager: any(named: 'articlesManager'),
          )).thenAnswer((_) async => mockBreakdown);
      when(() => mockStorage.scanDownloadedAudioSeries())
          .thenAnswer((_) async => const []);

      final seededController = DownloadsController(storageService: mockStorage);
      addTearDown(seededController.dispose);
      await seededController.refreshAll();

      expect(
        seededController.storageBytesForCategory(DownloadCategory.bibles),
        1250, // biblesBytes + studyDbBytes
      );
      expect(
        seededController.storageBytesForCategory(DownloadCategory.overview),
        mockBreakdown.totalBytes,
      );

      final sumOf7 = DownloadCategory.browsingCategories.fold<int>(
        0,
        (sum, cat) => sum + seededController.storageBytesForCategory(cat),
      );
      expect(sumOf7, mockBreakdown.totalBytes);
      expect(sumOf7, 3600);

      // Also verify static helper directly
      const state = DownloadsState(storage: mockBreakdown);
      final helperSum = DownloadCategory.browsingCategories.fold<int>(
        0,
        (sum, cat) =>
            sum + DownloadCatalogAndTrackerHelper.storageBytesForCategory(state, cat),
      );
      expect(helperSum, mockBreakdown.totalBytes);
    });
  });

  group('DownloadCategory routing & legacy mapping', () {
    test('fromQueryParam maps all canonical keys, legacy indices, and unknown', () {
      expect(DownloadCategory.fromQueryParam('overview'), DownloadCategory.overview);
      expect(DownloadCategory.fromQueryParam('bibles'), DownloadCategory.bibles);
      expect(DownloadCategory.fromQueryParam('books'), DownloadCategory.books);
      expect(DownloadCategory.fromQueryParam('articles'), DownloadCategory.articles);
      expect(DownloadCategory.fromQueryParam('dictionaries'), DownloadCategory.dictionaries);
      expect(DownloadCategory.fromQueryParam('fonts'), DownloadCategory.fonts);
      expect(DownloadCategory.fromQueryParam('audio'), DownloadCategory.audio);
      expect(DownloadCategory.fromQueryParam('songs'), DownloadCategory.songs);

      expect(DownloadCategory.fromQueryParam('0'), DownloadCategory.overview);
      expect(DownloadCategory.fromQueryParam('1'), DownloadCategory.bibles);
      expect(DownloadCategory.fromQueryParam('2'), DownloadCategory.dictionaries);
      expect(DownloadCategory.fromQueryParam('3'), DownloadCategory.books);
      expect(DownloadCategory.fromQueryParam('4'), DownloadCategory.audio);
      expect(DownloadCategory.fromQueryParam('5'), DownloadCategory.songs);
      expect(DownloadCategory.fromQueryParam('6'), DownloadCategory.fonts);

      expect(DownloadCategory.fromQueryParam(null), DownloadCategory.overview);
      expect(DownloadCategory.fromQueryParam(''), DownloadCategory.overview);
      expect(DownloadCategory.fromQueryParam('unknown_xyz'), DownloadCategory.overview);
    });

    test('fromLegacyTabIndex maps 0..6 and out-of-range safely', () {
      expect(DownloadCategory.fromLegacyTabIndex(0), DownloadCategory.overview);
      expect(DownloadCategory.fromLegacyTabIndex(1), DownloadCategory.bibles);
      expect(DownloadCategory.fromLegacyTabIndex(2), DownloadCategory.dictionaries);
      expect(DownloadCategory.fromLegacyTabIndex(3), DownloadCategory.books);
      expect(DownloadCategory.fromLegacyTabIndex(4), DownloadCategory.audio);
      expect(DownloadCategory.fromLegacyTabIndex(5), DownloadCategory.songs);
      expect(DownloadCategory.fromLegacyTabIndex(6), DownloadCategory.fonts);
      expect(DownloadCategory.fromLegacyTabIndex(99), DownloadCategory.overview);
      expect(DownloadCategory.fromLegacyTabIndex(-1), DownloadCategory.overview);
    });
  });

  group('DownloadLanguageResolver', () {
    test('normalizes canonical codes and display names including biblical and font 3-letter codes', () {
      expect(DownloadLanguageResolver.canonicalCode('biblical'), 'biblical');
      expect(DownloadLanguageResolver.canonicalCode('Biblical Languages'), 'biblical');
      expect(DownloadLanguageResolver.displayName('biblical'), 'Biblical');

      expect(DownloadLanguageResolver.canonicalCode('tam'), 'ta');
      expect(DownloadLanguageResolver.displayName('tam'), 'Tamil');

      expect(DownloadLanguageResolver.canonicalCode('mal'), 'ml');
      expect(DownloadLanguageResolver.displayName('mal'), 'Malayalam');

      expect(DownloadLanguageResolver.canonicalCode('tel'), 'te');
      expect(DownloadLanguageResolver.displayName('tel'), 'Telugu');

      expect(DownloadLanguageResolver.canonicalCode('hin'), 'hi');
      expect(DownloadLanguageResolver.displayName('hin'), 'Hindi');

      expect(DownloadLanguageResolver.canonicalCode('kan'), 'kn');
      expect(DownloadLanguageResolver.displayName('kan'), 'Kannada');

      expect(DownloadLanguageResolver.canonicalCode('All'), 'all');
      expect(DownloadLanguageResolver.displayName('All'), 'All');
    });
  });

  group('DownloadsController full operations & tracking with mocks', () {
    late _MockBibleDownloadManager mockBible;
    late _MockDictionaryDownloadManager mockDict;
    late _MockBookService mockBook;
    late _MockSongsDownloadManager mockSongs;
    late _MockArticlesDownloadManager mockArticles;
    late _MockAudioLocalLibrary mockAudioLib;
    late _MockAudioDownloadService mockAudioDl;
    late _MockStorageCalculatorService mockStorage;
    late _MockReaderFontsService mockFonts;

    late VoidCallback? bibleListener;

    DownloadsController buildMockedController({
      List<Book> books = const [],
      Set<String> installedBookIds = const {},
      StorageBreakdown storage = const StorageBreakdown(),
    }) {
      bibleListener = null;
      when(() => mockBible.addListener(any())).thenAnswer((inv) {
        bibleListener = inv.positionalArguments[0] as VoidCallback;
      });
      when(() => mockBible.removeListener(any())).thenReturn(null);
      when(() => mockBible.refreshInstalledList()).thenAnswer((_) async {});
      when(() => mockBible.installedIds).thenReturn({});
      when(() => mockBible.downloadingIds).thenReturn({});
      when(() => mockBible.isInstalled(any())).thenReturn(false);
      when(() => mockBible.isDownloading(any())).thenReturn(false);
      when(() => mockBible.getProgress(any())).thenReturn(0.0);
      when(() => mockBible.isIndeterminate(any())).thenReturn(false);
      when(() => mockBible.downloadVersion(any())).thenAnswer((_) async => true);
      when(() => mockBible.removeVersion(any())).thenAnswer((_) async {});

      when(() => mockDict.addListener(any())).thenReturn(null);
      when(() => mockDict.removeListener(any())).thenReturn(null);
      when(() => mockDict.initialize()).thenAnswer((_) async {});
      when(() => mockDict.installedIds).thenReturn({});
      when(() => mockDict.downloadingIds).thenReturn({});
      when(() => mockDict.isInstalled(any())).thenReturn(false);
      when(() => mockDict.isDownloading(any())).thenReturn(false);
      when(() => mockDict.getProgress(any())).thenReturn(0.0);
      when(() => mockDict.downloadDictionary(any()))
          .thenAnswer((_) async => true);
      when(() => mockDict.deleteDictionary(any()))
          .thenAnswer((_) async => true);

      when(() => mockBook.addListener(any())).thenReturn(null);
      when(() => mockBook.removeListener(any())).thenReturn(null);
      when(() => mockBook.initialize()).thenAnswer((_) async {});
      when(() => mockBook.isInstalled()).thenAnswer((_) async => false);
      when(() => mockBook.isDownloading).thenReturn(false);
      when(() => mockBook.downloadProgress).thenReturn(0.0);
      when(() => mockBook.isBookDownloading(any())).thenReturn(false);
      final dynamicInstalledBooks = Set<String>.from(installedBookIds);
      when(() => mockBook.getInstalledBookIds())
          .thenAnswer((_) async => Set<String>.from(dynamicInstalledBooks));
      when(() => mockBook.getCatalogFromAsset()).thenAnswer((_) async => books);
      when(() => mockBook.downloadAndInstall()).thenAnswer((_) async => true);
      when(() => mockBook.removeAllBooks()).thenAnswer((_) async {});
      when(() => mockBook.downloadSingleBook(any(),
              language: any(named: 'language')))
          .thenAnswer((inv) async {
        dynamicInstalledBooks.add(inv.positionalArguments[0] as String);
        return true;
      });
      when(() => mockBook.removeBookDownload(any())).thenAnswer((inv) async {
        dynamicInstalledBooks.remove(inv.positionalArguments[0] as String);
      });

      when(() => mockSongs.addListener(any())).thenReturn(null);
      when(() => mockSongs.removeListener(any())).thenReturn(null);
      when(() => mockSongs.initialize()).thenAnswer((_) async {});
      when(() => mockSongs.isInstalled).thenReturn(false);
      when(() => mockSongs.isDownloading).thenReturn(false);
      when(() => mockSongs.downloadProgress).thenReturn(0.0);
      when(() => mockSongs.download(language: any(named: 'language')))
          .thenAnswer((_) async => true);
      when(() => mockSongs.delete()).thenAnswer((_) async {});

      when(() => mockArticles.addListener(any())).thenReturn(null);
      when(() => mockArticles.removeListener(any())).thenReturn(null);
      when(() => mockArticles.initialize()).thenAnswer((_) async {});
      when(() => mockArticles.installedLanguages).thenReturn({});
      when(() => mockArticles.downloadingLanguages).thenReturn({});
      when(() => mockArticles.isInstalled(any())).thenReturn(false);
      when(() => mockArticles.isDownloading(any())).thenReturn(false);
      when(() => mockArticles.getProgress(any())).thenReturn(0.0);
      when(() => mockArticles.downloadLanguage(any()))
          .thenAnswer((_) async => true);
      when(() => mockArticles.deleteLanguage(any()))
          .thenAnswer((_) async => true);

      when(() => mockAudioLib.removeSeries(any())).thenAnswer((_) async {});
      when(() => mockAudioLib.removeAll()).thenAnswer((_) async {});

      when(() => mockAudioDl.addListener(any())).thenReturn(null);
      when(() => mockAudioDl.removeListener(any())).thenReturn(null);
      when(() => mockAudioDl.entries).thenReturn({});

      when(() => mockFonts.addListener(any())).thenReturn(null);
      when(() => mockFonts.removeListener(any())).thenReturn(null);
      when(() => mockFonts.loadCatalog())
          .thenAnswer((_) async => const FontCatalog());
      when(() => mockFonts.scanInstalledFonts()).thenAnswer((_) async {});
      when(() => mockFonts.isFamilyInstalledSync(any())).thenReturn(false);
      when(() => mockFonts.isLoading(any())).thenReturn(false);
      when(() => mockFonts.ensureFamily(any())).thenAnswer((_) async => true);
      when(() => mockFonts.deleteFont(any())).thenAnswer((_) async {});
      when(() => mockFonts.removeAllDownloadedFonts())
          .thenAnswer((_) async {});

      when(() => mockStorage.calculateBreakdown(
            bibleManager: any(named: 'bibleManager'),
            dictManager: any(named: 'dictManager'),
            bookService: any(named: 'bookService'),
            songsManager: any(named: 'songsManager'),
            articlesManager: any(named: 'articlesManager'),
          )).thenAnswer((_) async => storage);
      when(() => mockStorage.scanDownloadedAudioSeries())
          .thenAnswer((_) async => const []);

      return DownloadsController(
        bibleManager: mockBible,
        dictManager: mockDict,
        bookService: mockBook,
        songsManager: mockSongs,
        articlesManager: mockArticles,
        audioLibrary: mockAudioLib,
        audioDownloadService: mockAudioDl,
        storageService: mockStorage,
        fontsService: mockFonts,
      );
    }

    setUp(() {
      mockBible = _MockBibleDownloadManager();
      mockDict = _MockDictionaryDownloadManager();
      mockBook = _MockBookService();
      mockSongs = _MockSongsDownloadManager();
      mockArticles = _MockArticlesDownloadManager();
      mockAudioLib = _MockAudioLocalLibrary();
      mockAudioDl = _MockAudioDownloadService();
      mockStorage = _MockStorageCalculatorService();
      mockFonts = _MockReaderFontsService();
    });

    test('single-item download/delete operations & error handling', () async {
      final ctrl = buildMockedController();
      addTearDown(ctrl.dispose);
      await ctrl.refreshAll();

      final bible = BibleDownloadManager.catalog.first;
      await ctrl.downloadBible(bible);
      verify(() => mockBible.downloadVersion(bible)).called(1);

      expect(await ctrl.deleteBible('NON_DEFAULT_ID'), isTrue);
      verify(() => mockBible.removeVersion('NON_DEFAULT_ID')).called(1);

      await ctrl.downloadDictionary('eastons');
      verify(() => mockDict.downloadDictionary('eastons')).called(1);
      await ctrl.deleteDictionary('eastons');
      verify(() => mockDict.deleteDictionary('eastons')).called(1);

      await ctrl.downloadBooksBundle();
      verify(() => mockBook.downloadAndInstall()).called(1);
      await ctrl.deleteBooksBundle();
      verify(() => mockBook.removeAllBooks()).called(1);

      await ctrl.downloadSingleBook('b1', language: 'en');
      verify(() => mockBook.downloadSingleBook('b1', language: 'en')).called(1);
      await ctrl.deleteBook('b1');
      verify(() => mockBook.removeBookDownload('b1')).called(1);

      await ctrl.downloadSongs();
      verify(() => mockSongs.download(language: null)).called(1);
      await ctrl.deleteSongs();
      verify(() => mockSongs.delete()).called(1);

      await ctrl.downloadArticlesLanguage('ta');
      verify(() => mockArticles.downloadLanguage('ta')).called(1);
      await ctrl.deleteArticlesLanguage('ta');
      verify(() => mockArticles.deleteLanguage('ta')).called(1);

      final font = ctrl.allFonts.first;
      await ctrl.downloadFont(font);
      verify(() => mockFonts.ensureFamily(font.fontFamily)).called(1);
      await ctrl.deleteFont(font);
      verify(() => mockFonts.deleteFont(font.fontFamily)).called(1);

      await ctrl.deleteAudioSeries('s1');
      verify(() => mockAudioLib.removeSeries('s1')).called(1);
      await ctrl.clearAllAudio();
      verify(() => mockAudioLib.removeAll()).called(1);

      // Error path sets errorMessage
      when(() => mockDict.downloadDictionary('bad')).thenThrow(Exception('boom'));
      await ctrl.downloadDictionary('bad');
      expect(ctrl.state.errorMessage, contains('Failed to download dictionary'));
      ctrl.clearError();
      expect(ctrl.state.errorMessage, isNull);
    });

    test('batch operations for Bibles, Dictionaries, Books, Articles, Fonts & Core Bundle', () async {
      const sampleBook = Book(
        id: 'b_en_1',
        title: 'Living Hope',
        author: 'Author',
        description: 'A devotional book',
        coverFile: '',
        totalPages: 50,
        totalLines: 500,
        createdAt: '2026-01-01',
        language: 'en',
        subject: 'Devotional',
      );
      final ctrl = buildMockedController(books: [sampleBook]);
      addTearDown(ctrl.dispose);
      await ctrl.refreshAll();

      await ctrl.downloadBiblesForLanguage('Tamil');
      verify(() => mockBible.downloadVersion(any())).called(greaterThanOrEqualTo(1));

      when(() => mockBible.isInstalled(any())).thenReturn(true);
      await ctrl.removeBiblesForLanguage('Tamil');
      verify(() => mockBible.removeVersion(any())).called(greaterThanOrEqualTo(1));

      await ctrl.downloadDictionariesForLanguage('Biblical');
      verify(() => mockDict.downloadDictionary(any())).called(greaterThanOrEqualTo(1));
      when(() => mockDict.isInstalled(any())).thenReturn(true);
      await ctrl.removeDictionariesForLanguage('Biblical');
      verify(() => mockDict.deleteDictionary(any())).called(greaterThanOrEqualTo(1));

      await ctrl.downloadBooksForLanguage('English');
      verify(() => mockBook.downloadSingleBook('b_en_1', language: 'en')).called(1);
      expect(ctrl.isBookInstalled('b_en_1'), isTrue);
      await ctrl.removeBooksForLanguage('English');
      verify(() => mockBook.removeBookDownload('b_en_1')).called(1);

      await ctrl.downloadArticlesForLanguage('Tamil');
      verify(() => mockArticles.downloadLanguage('ta')).called(1);
      when(() => mockArticles.isInstalled('ta')).thenReturn(true);
      await ctrl.removeArticlesForLanguage('Tamil');
      verify(() => mockArticles.deleteLanguage('ta')).called(1);

      await ctrl.downloadAllArticles();
      await ctrl.removeAllArticles();

      await ctrl.downloadFontsForLanguage('English');
      verify(() => mockFonts.ensureFamily(any())).called(greaterThanOrEqualTo(1));
      when(() => mockFonts.isFamilyInstalledSync(any())).thenReturn(true);
      await ctrl.removeFontsForLanguage('English');
      verify(() => mockFonts.deleteFont(any())).called(greaterThanOrEqualTo(1));

      // Core bundle
      when(() => mockBible.isInstalled(any())).thenReturn(false);
      when(() => mockDict.isInstalled(any())).thenReturn(false);
      await ctrl.downloadCoreBundle();
      verify(() => mockBook.downloadAndInstall()).called(1);

      // Batch helpers
      await ctrl.batchDownloadBibles([BibleDownloadManager.catalog.first]);
      await ctrl.batchDeleteBibles(['KJV']);
      await ctrl.batchDownloadBooks([(id: 'b_en_1', language: 'en')]);
      await ctrl.batchDeleteBooks(['b_en_1']);

      // Language pack + smartClean + service notification
      await ctrl.downloadLanguagePack('ta');
      expect(ctrl.isLanguagePackDownloading('ta'), isFalse);

      when(() => mockArticles.installedLanguages).thenReturn({'ta'});
      await ctrl.smartClean(
        clearAudio: true,
        clearFonts: true,
        clearArticles: true,
        clearSongs: true,
        dictIdsToDelete: ['eastons'],
      );
      verify(() => mockAudioLib.removeAll()).called(1);
      verify(() => mockFonts.removeAllDownloadedFonts()).called(1);
      verify(() => mockArticles.deleteLanguage('ta')).called(1);
      verify(() => mockSongs.delete()).called(1);
      verify(() => mockDict.deleteDictionary('eastons')).called(1);

      bibleListener?.call();
      await Future<void>.delayed(const Duration(milliseconds: 700));
    });

    test('active downloads tracking, progress, summary, and tab mapping', () async {
      const sampleBook = Book(
        id: 'b1',
        title: 'Calvary Road',
        author: 'Roy Hession',
        description: 'Classic revival book',
        coverFile: '',
        totalPages: 80,
        totalLines: 800,
        createdAt: '2026-01-01',
        language: 'en',
        subject: 'Revival',
      );
      final ctrl = buildMockedController(books: [sampleBook]);
      addTearDown(ctrl.dispose);
      await ctrl.refreshAll();

      expect(ctrl.isAnyDownloading, isFalse);
      expect(ctrl.activeDownloadsCount, 0);
      expect(ctrl.overallDownloadProgress, 0.0);
      expect(ctrl.isOverallProgressIndeterminate, isFalse);
      expect(ctrl.activeDownloadsSummary, 'No active downloads');
      expect(ctrl.firstActiveCategory, DownloadCategory.overview);
      expect(ctrl.firstActiveCategoryTabIndex, 0);

      when(() => mockBible.downloadingIds).thenReturn({'KJV'});
      when(() => mockBible.getProgress('KJV')).thenReturn(0.5);
      when(() => mockDict.downloadingIds).thenReturn({'eastons'});
      when(() => mockDict.getProgress('eastons')).thenReturn(0.25);
      when(() => mockBook.isDownloading).thenReturn(true);
      when(() => mockBook.downloadProgress).thenReturn(0.75);
      when(() => mockSongs.isDownloading).thenReturn(true);
      when(() => mockSongs.downloadProgress).thenReturn(0.5);
      when(() => mockArticles.downloadingLanguages).thenReturn({'ta'});
      when(() => mockArticles.getProgress('ta')).thenReturn(0.5);
      when(() => mockAudioDl.entries).thenReturn({
        't1': const AudioDownloadEntry(
          track: AudioTrack(
            id: 't1',
            seriesId: 's1',
            seriesTitle: 'Grace Series',
            speaker: 'Speaker',
            title: 'Grace Track',
            audioUrl: 'https://example.com/a.mp3',
            durationSeconds: 120,
          ),
          status: AudioDownloadStatus.downloading,
          progress: 0.5,
        ),
      });

      expect(ctrl.isAnyDownloading, isTrue);
      expect(ctrl.activeDownloadsCount, 6);
      expect(ctrl.overallDownloadProgress, closeTo(0.5, 0.01));
      expect(ctrl.isOverallProgressIndeterminate, isFalse);
      expect(ctrl.activeDownloadsSummary, contains('+ 5 more'));
      expect(ctrl.firstActiveCategory, DownloadCategory.bibles);
      expect(ctrl.firstActiveCategoryTabIndex, 1);
    });
  });
}
