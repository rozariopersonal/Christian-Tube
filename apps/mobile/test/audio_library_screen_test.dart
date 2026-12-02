import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/audio/screens/audio_library_screen.dart';
import 'package:mobile/features/audio/widgets/audio_search_bar.dart';
import 'package:mobile/features/audio/widgets/audio_view_mode_segmented_bar.dart';
import 'package:mobile/features/audio/adapters/remote_audio_catalog_adapter.dart';
import 'package:mobile/features/audio/models/audio_series.dart';
import 'package:shared_preferences/shared_preferences.dart';

void setSurfaceSize(WidgetTester tester, double width, double height) {
  tester.view.physicalSize = Size(width, height);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    RemoteAudioCatalogAdapter.seedCacheForTesting();
  });

  Widget buildAudioLibraryTestHarness() {
    return MaterialApp(
      theme: ThemeData.dark().copyWith(
        extensions: [AppTokens.dark],
      ),
      home: const AudioLibraryScreen(),
    );
  }

  group('AudioLibraryScreen Widget Tests', () {
    testWidgets('renders inline search bar and segmented view mode selector',
        (tester) async {
      setSurfaceSize(tester, 600, 900);
      await tester.pumpWidget(buildAudioLibraryTestHarness());
      await tester.pump(const Duration(seconds: 4));

      // Verify Title
      expect(find.text('Audio Library'), findsOneWidget);

      // Verify Inline Search Bar
      expect(find.byType(AudioSearchBar), findsOneWidget);

      // Verify Format Tabs (YouTube first, Archive, Songs) and no Featured/Categories/Speakers tabs
      expect(find.text('YouTube'), findsOneWidget);
      expect(find.text('Archive'), findsOneWidget);
      expect(find.text('Songs'), findsOneWidget);
      expect(find.text('Featured'), findsNothing);
      expect(find.text('Categories'), findsNothing);
      expect(find.text('Speakers'), findsNothing);
    });

    testWidgets('typing in search bar instantly filters without error',
        (tester) async {
      setSurfaceSize(tester, 600, 900);
      await tester.pumpWidget(buildAudioLibraryTestHarness());
      await tester.pump(const Duration(seconds: 4));

      // Switch to Archive tab where 'Romans' seed series lives
      await tester.tap(find.text('Archive'));
      await tester.pump(const Duration(milliseconds: 300));

      final searchField = find.byType(TextField);
      expect(searchField, findsOneWidget);

      // Enter search query
      await tester.enterText(searchField, 'Romans');
      await tester.pump(const Duration(milliseconds: 300));

      // Expect search results section header
      expect(find.textContaining('Search Results'), findsOneWidget);
      expect(find.text('Clear Search'), findsOneWidget);

      // Tap clear search
      await tester.tap(find.text('Clear Search'));
      await tester.pump(const Duration(milliseconds: 300));

      // Expect back to format tabs
      expect(find.text('YouTube'), findsOneWidget);
      expect(find.text('Archive'), findsOneWidget);

      await tester.pump(const Duration(seconds: 4));
    });

    testWidgets('switching format tabs switches body content',
        (tester) async {
      setSurfaceSize(tester, 600, 900);
      await tester.pumpWidget(buildAudioLibraryTestHarness());
      await tester.pump(const Duration(seconds: 4));

      // Tap Archive
      final archiveBtn = find.text('Archive');
      await tester.ensureVisible(archiveBtn);
      await tester.tap(archiveBtn);
      await tester.pump(const Duration(milliseconds: 300));

      // Tap Songs
      final songsBtn = find.text('Songs');
      await tester.ensureVisible(songsBtn);
      await tester.tap(songsBtn);
      await tester.pump(const Duration(milliseconds: 300));

      // Tap YouTube
      final ytBtn = find.text('YouTube');
      await tester.ensureVisible(ytBtn);
      await tester.tap(ytBtn);
      await tester.pump(const Duration(milliseconds: 300));

      await tester.pump(const Duration(seconds: 4));
    });

    testWidgets('renders across viewport breakpoints (320, 600, 840, 1400) without overflow',
        (tester) async {
      for (final width in [320.0, 600.0, 840.0, 1400.0]) {
        setSurfaceSize(tester, width, 900);
        await tester.pumpWidget(buildAudioLibraryTestHarness());
        await tester.pump(const Duration(seconds: 4));

        expect(tester.takeException(), isNull,
            reason: 'Failed at width $width');
      }
    });

    testWidgets('renders the YouTube tab across breakpoints without overflow',
        (tester) async {
      RemoteAudioCatalogAdapter.seedCacheForTesting([
        const AudioSeries(
          id: 'cfc_india',
          title: 'CFC India - Zac Poonen',
          description: 'Weekly sermons',
          speaker: 'Zac Poonen',
          trackCount: 320,
          category: 'YouTube',
          language: 'English',
        ),
        const AudioSeries(
          id: 'chennai_cfc',
          title: 'Chennai CFC',
          description: 'Church messages',
          speaker: 'CFC Elders',
          trackCount: 84,
          category: 'YouTube',
          language: 'Tamil',
        ),
      ]);

      for (final width in [320.0, 600.0, 840.0, 1400.0]) {
        setSurfaceSize(tester, width, 1600);
        await tester.pumpWidget(buildAudioLibraryTestHarness());
        await tester.pump(const Duration(seconds: 4));

        await tester.tap(find.text('YouTube'));
        await tester.pump(const Duration(seconds: 2));

        expect(find.textContaining('YouTube Channels'), findsOneWidget,
            reason: 'YouTube tab header missing at width $width');
        // The test user has no channel subscriptions, so the tab shows the
        // subscribe call to action instead of the channel grid.
        expect(find.text('Not following any channels yet'), findsOneWidget,
            reason: 'Subscribe CTA missing at width $width');
        expect(find.text('Follow channels'), findsOneWidget,
            reason: 'Subscribe button missing at width $width');
        expect(tester.takeException(), isNull,
            reason: 'Failed at width $width');
      }
    });
  });
}
