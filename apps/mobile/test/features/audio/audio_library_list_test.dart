import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/layout/content_width.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/audio/controllers/audio_library_controller.dart';
import 'package:mobile/features/audio/models/audio_series.dart';
import 'package:mobile/features/audio/widgets/audio_channel_grid.dart';
import 'package:mobile/features/audio/widgets/audio_series_grid.dart';
import 'package:mobile/features/audio/widgets/audio_series_list_section.dart';
import 'package:mobile/features/audio/widgets/audio_series_list_tile.dart';

AudioSeries _series({
  required String id,
  required String title,
  int trackCount = 10,
  String category = 'Bible Survey',
  String language = 'en',
  String? channelId,
}) {
  return AudioSeries(
    id: id,
    title: title,
    description: '',
    speaker: 'Zac Poonen',
    trackCount: trackCount,
    category: category,
    language: language,
    channelId: channelId,
  );
}

Widget _wrapWithTheme(
  Widget child, {
  Brightness brightness = Brightness.light,
  double textScale = 1.0,
}) {
  final tokens =
      brightness == Brightness.dark ? AppTokens.dark : AppTokens.light;
  return MaterialApp(
    theme: ThemeData(
      brightness: brightness,
      extensions: [tokens],
    ),
    home: MediaQuery(
      data: MediaQueryData(textScaler: TextScaler.linear(textScale)),
      child: Scaffold(
        body: SingleChildScrollView(
          child: MaxWidthBox(child: child),
        ),
      ),
    ),
  );
}

void main() {
  group('AudioSeriesListTile', () {
    testWidgets('formats singular and plural track counts and handles tap',
        (tester) async {
      AudioSeries? tapped;
      final single = _series(
        id: 's1',
        title: 'River of Life Christian Fellowship',
        trackCount: 1,
        language: 'en',
      );
      final multi = _series(
        id: 's2',
        title: 'Enduring In Love Until The End (Matthew 24)',
        trackCount: 16,
        language: 'ta',
      );

      await tester.pumpWidget(
        _wrapWithTheme(
          Column(
            children: [
              AudioSeriesListTile(
                series: single,
                onTap: () => tapped = single,
              ),
              AudioSeriesListTile(
                series: multi,
                isActive: true,
                onTap: () => tapped = multi,
              ),
            ],
          ),
        ),
      );

      expect(find.text('1 track · English'), findsOneWidget);
      expect(find.text('16 tracks · Tamil'), findsOneWidget);
      expect(find.byIcon(Icons.graphic_eq_rounded), findsOneWidget);

      await tester.tap(find.text('River of Life Christian Fellowship'));
      await tester.pump();
      expect(tapped?.id, 's1');
    });

    testWidgets('uses subtitleOverride when provided', (tester) async {
      final item = _series(
        id: 's3',
        title: 'Through The Bible',
        trackCount: 70,
        category: 'Bible Survey',
      );

      await tester.pumpWidget(
        _wrapWithTheme(
          AudioSeriesListTile(
            series: item,
            subtitleOverride: '70 tracks · Bible Survey · en',
            onTap: () {},
          ),
        ),
      );

      expect(find.text('70 tracks · Bible Survey · en'), findsOneWidget);
    });
  });

  group('AudioSeriesListSection', () {
    testWidgets('caps visible items with maxItems and triggers See All',
        (tester) async {
      var seeAllTapped = false;
      final items = List.generate(
        7,
        (i) => _series(id: 'vbv_$i', title: 'Verse By Verse: Book $i'),
      );

      await tester.pumpWidget(
        _wrapWithTheme(
          AudioSeriesListSection(
            title: 'Verse By Verse (7)',
            seriesList: items,
            maxItems: 5,
            onSeeAll: () => seeAllTapped = true,
            onOpenSeries: (_) {},
          ),
        ),
      );

      expect(find.byType(AudioSeriesListTile), findsNWidgets(5));
      expect(find.text('See All'), findsOneWidget);

      await tester.tap(find.text('See All'));
      await tester.pump();
      expect(seeAllTapped, isTrue);
    });

    testWidgets('shows emptyMessage when seriesList is empty', (tester) async {
      await tester.pumpWidget(
        _wrapWithTheme(
          AudioSeriesListSection(
            title: 'Archive (0)',
            seriesList: const [],
            emptyMessage: 'No series found for the selected filter.',
            onOpenSeries: (_) {},
          ),
        ),
      );

      expect(
        find.text('No series found for the selected filter.'),
        findsOneWidget,
      );
    });
  });

  group('AudioSeriesGrid & AudioChannelGrid', () {
    testWidgets('Songs header uses clean middle dot without mojibake',
        (tester) async {
      final songs = [
        _series(
          id: 'song1',
          title: 'CFC Songs & Hymns',
          trackCount: 828,
          category: 'Songs',
          language: 'en',
        ),
        _series(
          id: 'song2',
          title: 'Maasilla Valibam',
          trackCount: 159,
          category: 'Songs',
          language: 'ta',
        ),
      ];

      final state = AudioLibraryViewState(
        selectedFormat: AudioFormat.songs,
        selectedLanguages: {'en', 'ta'},
        seriesList: songs,
      );

      await tester.pumpWidget(
        _wrapWithTheme(
          AudioSeriesGrid(
            state: state,
            onReset: () {},
            onOpenSeries: (_) {},
          ),
        ),
      );

      expect(find.text('Song Collections (2 · 2 Languages)'), findsOneWidget);
      expect(find.textContaining('ΓÇó'), findsNothing);
      expect(find.text('Reset filters'), findsOneWidget);
      expect(find.text('CFC Songs & Hymns'), findsOneWidget);
      expect(find.text('Maasilla Valibam'), findsOneWidget);
    });

    testWidgets(
        'renders without overflow at 320, 600, 840, and 1400 px with 1.3x text scale',
        (tester) async {
      final items = [
        _series(
          id: 'ch1',
          title: 'A Very Long Sermon Series Title That Should Ellipsize Cleanly',
          trackCount: 1651,
          language: 'ta',
          channelId: 'c1',
        ),
        _series(
          id: 'ch2',
          title: 'CFC India - Zac Poonen',
          trackCount: 1509,
          language: 'en',
          channelId: 'c2',
        ),
      ];

      final state = AudioLibraryViewState(
        selectedFormat: AudioFormat.youtube,
        seriesList: items,
      );

      for (final width in [320.0, 600.0, 840.0, 1400.0]) {
        await tester.binding.setSurfaceSize(Size(width, 800));
        await tester.pumpWidget(
          _wrapWithTheme(
            Column(
              children: [
                AudioChannelGrid(
                  state: state,
                  onReset: () {},
                  onSubscribe: () {},
                  onOpenSeries: (_) {},
                ),
                const SizedBox(height: 16),
                AudioSeriesListSection(
                  title: 'A Very Long Category Title For Overflow Testing (35)',
                  seriesList: items,
                  onSeeAll: () {},
                  onOpenSeries: (_) {},
                ),
              ],
            ),
            textScale: 1.3,
          ),
        );
        await tester.pump();
        expect(tester.takeException(), isNull,
            reason: 'Unexpected exception at width $width');
      }

      addTearDown(() => tester.binding.setSurfaceSize(null));
    });
  });
}
