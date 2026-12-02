import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/audio/controllers/audio_library_controller.dart';
import 'package:mobile/features/audio/models/audio_catalog_models.dart';
import 'package:mobile/features/audio/models/audio_series.dart';
import 'package:mobile/features/audio/models/audio_track.dart';
import 'package:mobile/features/audio/screens/audio_library_screen.dart';
import 'package:mobile/features/audio/services/audio_catalog_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

void setSurfaceSize(WidgetTester tester, double width, double height) {
  tester.view.physicalSize = Size(width, height);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
}

class _FakeCatalogService extends AudioCatalogService {
  final List<AudioSeries> series;
  _FakeCatalogService(this.series);

  @override
  Future<AudioCatalog> getCatalog({bool forceRefresh = false}) async =>
      AudioCatalog(
        series: series,
        featuredSeries: series,
      );
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  final sampleSeries = [
    const AudioSeries(
      id: 'cfc_india',
      title: 'Romans Exposition',
      description: 'Verse by verse study',
      trackCount: 2,
      category: 'Bible Teaching',
      language: 'en',
      contentKinds: ['bibleTeaching'],
      tracks: [
        AudioTrack(
          id: 't1',
          title: 'Romans 1 - The Gospel',
          seriesId: 'cfc_india',
          seriesTitle: 'Romans Exposition',
          durationSeconds: 1800,
          audioUrl: 'https://example.com/1.mp3',
        ),
      ],
    ),
    const AudioSeries(
      id: 'chennai_cfc',
      title: 'Sunday Sermons',
      description: 'Weekly church messages',
      trackCount: 84,
      category: 'Sermons',
      language: 'ta',
      contentKinds: ['sermon'],
    ),
  ];

  Widget buildAudioLibraryTestHarness(AudioLibraryController controller) {
    return MaterialApp(
      theme: ThemeData.dark().copyWith(
        extensions: [AppTokens.dark],
      ),
      home: AudioLibraryScreen(controller: controller),
    );
  }

  group('AudioLibraryScreen Widget Tests', () {
    testWidgets('renders single horizontal scope pill row and Library pill',
        (tester) async {
      setSurfaceSize(tester, 600, 900);
      final controller = AudioLibraryController(
        catalogService: _FakeCatalogService(sampleSeries),
        autoLoad: false,
        initialState: AudioLibraryViewState(
          isLoading: false,
          allSeries: sampleSeries,
          featuredSeries: sampleSeries,
          availableLanguages: const ['en', 'ta'],
          availableTopics: const ['Bible Teaching', 'Sermons'],
        ),
      );
      addTearDown(controller.dispose);

      await tester.pumpWidget(buildAudioLibraryTestHarness(controller));
      await tester.pump();

      expect(find.text('Audio'), findsOneWidget);
      expect(find.text('All'), findsOneWidget);
      expect(find.text('Following'), findsOneWidget);
      expect(find.text('Sermons'), findsOneWidget);
      expect(find.text('Teaching'), findsOneWidget);
      expect(find.text('Songs'), findsOneWidget);
      expect(find.text('Library'), findsOneWidget);
      // Zero speaker classification chrome
      expect(find.text('Speakers'), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('switching scope pills and Library view updates UI cleanly',
        (tester) async {
      setSurfaceSize(tester, 600, 900);
      final controller = AudioLibraryController(
        catalogService: _FakeCatalogService(sampleSeries),
        autoLoad: false,
        initialState: AudioLibraryViewState(
          isLoading: false,
          allSeries: sampleSeries,
          featuredSeries: sampleSeries,
          availableLanguages: const ['en', 'ta'],
        ),
      );
      addTearDown(controller.dispose);

      await tester.pumpWidget(buildAudioLibraryTestHarness(controller));
      await tester.pump();

      await tester.tap(find.text('Sermons'));
      await tester.pump();
      expect(controller.state.scope, AudioHomeScope.sermon);

      await tester.ensureVisible(find.text('Library'));
      await tester.tap(find.text('Library'));
      await tester.pump();
      expect(controller.state.view, AudioHomeView.library);
      expect(tester.takeException(), isNull);
    });

    testWidgets(
        'renders across viewport breakpoints (320, 600, 840, 1400) without overflow',
        (tester) async {
      final controller = AudioLibraryController(
        catalogService: _FakeCatalogService(sampleSeries),
        autoLoad: false,
        initialState: AudioLibraryViewState(
          isLoading: false,
          allSeries: sampleSeries,
          featuredSeries: sampleSeries,
          availableLanguages: const ['en', 'ta'],
          availableTopics: const ['Bible Teaching', 'Sermons'],
        ),
      );
      addTearDown(controller.dispose);

      for (final width in [320.0, 600.0, 840.0, 1400.0]) {
        setSurfaceSize(tester, width, 900);
        await tester.pumpWidget(buildAudioLibraryTestHarness(controller));
        await tester.pump();

        expect(tester.takeException(), isNull,
            reason: 'Failed at width $width');
      }
    });
  });
}
