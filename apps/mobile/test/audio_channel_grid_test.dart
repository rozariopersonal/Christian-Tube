import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/layout/content_width.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/audio/controllers/audio_library_controller.dart';
import 'package:mobile/features/audio/models/audio_series.dart';
import 'package:mobile/features/audio/widgets/audio_home_shelves.dart';

void setSurfaceSize(WidgetTester tester, double width, double height) {
  tester.view.physicalSize = Size(width, height);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
}

AudioSeries _channelSeries(
  String id,
  String title,
  int trackCount, {
  String? channelId,
  DateTime? latestPublishedAt,
}) {
  return AudioSeries(
    id: id,
    title: title,
    description: '',
    coverUrl: null,
    trackCount: trackCount,
    category: 'YouTube',
    language: 'en',
    channelId: channelId ?? id,
    channelName: title,
    latestPublishedAt: latestPublishedAt,
    tracks: const [],
  );
}

void main() {
  final series = [
    _channelSeries('c1', 'Alpha Channel', 50,
        latestPublishedAt: DateTime.utc(2025, 6, 1)),
    _channelSeries('c2', 'Beta Channel', 3,
        latestPublishedAt: DateTime.utc(2026, 9, 20)),
    _channelSeries('c3', 'Gamma Channel', 10),
  ];

  test('followedChannelSeries filters strictly to subscribed channels', () {
    final state = AudioLibraryViewState(
      isLoading: false,
      allSeries: series,
      subscribedChannelIds: const {'c1'},
      subscribedChannelNames: const {'Alpha Channel'},
    );

    expect(state.followedChannelSeries.map((s) => s.id), ['c1']);

    final noneSubscribed = state.copyWith(
      subscribedChannelIds: const {},
      subscribedChannelNames: const {},
    );
    expect(noneSubscribed.followedChannelSeries, isEmpty);
  });

  test('recentlyAddedSeries sorts newest published first then A-Z', () {
    final state = AudioLibraryViewState(
      isLoading: false,
      allSeries: series,
    );

    expect(
      state.recentlyAddedSeries.map((s) => s.id),
      ['c2', 'c1', 'c3'],
    );
  });

  testWidgets(
      'AudioSeriesHorizontalShelf renders channel series across breakpoints (320, 600, 840, 1400) without overflow',
      (tester) async {
    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      setSurfaceSize(tester, width, 900);
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.light(useMaterial3: true).copyWith(
            extensions: [AppTokens.light],
          ),
          home: Scaffold(
            body: MaxWidthBox(
              child: SingleChildScrollView(
                child: AudioSeriesShelf(
                  title: 'From channels you follow',
                  seriesList: series,
                  onOpenSeries: (_) {},
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pump();

      expect(find.text('From channels you follow'), findsOneWidget);
      expect(find.text('Alpha Channel'), findsOneWidget);
      expect(tester.takeException(), isNull, reason: 'Failed at width $width');
    }
  });
}
