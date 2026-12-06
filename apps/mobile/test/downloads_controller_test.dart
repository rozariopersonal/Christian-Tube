import 'dart:io';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/downloads/controllers/downloads_controller.dart';
import 'package:mobile/features/downloads/models/download_category.dart';
import 'package:mobile/features/downloads/models/downloads_state.dart';
import 'package:mobile/features/downloads/models/storage_breakdown.dart';
import 'package:mobile/features/downloads/services/download_catalog_and_tracker_helper.dart';
import 'package:mobile/features/downloads/services/download_language_resolver.dart';
import 'package:mobile/features/downloads/services/storage_calculator_service.dart';
import 'package:mobile/features/engines/scripture/services/bible_download_manager.dart';
import 'package:mocktail/mocktail.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

class _MockStorageCalculatorService extends Mock
    implements StorageCalculatorService {}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() {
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
}
