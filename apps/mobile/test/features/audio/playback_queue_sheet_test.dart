import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/audio/controllers/audio_player_controller.dart';
import 'package:mobile/features/audio/models/audio_track.dart';
import 'package:mobile/features/audio/models/playback_state.dart';
import 'package:mobile/features/audio/widgets/audio_track_list_tile.dart';
import 'package:mobile/features/audio/widgets/mini_audio_player.dart';
import 'package:mobile/features/audio/widgets/playback_queue_sheet.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _TestAudioPlayerController extends AudioPlayerController {
  final List<AudioTrack> playNowCalls = [];
  final List<AudioTrack> playNextCalls = [];
  final List<AudioTrack> addToQueueCalls = [];
  final List<int> removeCalls = [];
  final List<(int, int)> reorderCalls = [];
  int clearCalls = 0;

  @override
  Future<void> playNow(AudioTrack track) async {
    playNowCalls.add(track);
    final exists = state.queue.any((t) => t.id == track.id);
    final nextQueue = exists ? state.queue : [track, ...state.queue];
    final idx = nextQueue.indexWhere((t) => t.id == track.id);
    setStateForTesting(state.copyWith(
      status: AudioPlaybackStatus.playing,
      currentTrack: track,
      queue: nextQueue,
      queueIndex: idx,
    ));
  }

  @override
  Future<void> playNext(AudioTrack track) async {
    playNextCalls.add(track);
    if (state.queue.isEmpty || state.currentTrack == null) {
      setStateForTesting(state.copyWith(
        status: AudioPlaybackStatus.playing,
        currentTrack: track,
        queue: [track],
        queueIndex: 0,
      ));
      return;
    }
    final updated = List<AudioTrack>.from(state.queue)
      ..removeWhere((t) => t.id == track.id);
    final curIdx = updated.indexWhere((t) => t.id == state.currentTrack!.id);
    final insertIdx = (curIdx + 1).clamp(0, updated.length);
    updated.insert(insertIdx, track);
    setStateForTesting(state.copyWith(queue: updated, queueIndex: curIdx));
  }

  @override
  Future<void> addToQueue(AudioTrack track) async {
    addToQueueCalls.add(track);
    final updated = List<AudioTrack>.from(state.queue)
      ..removeWhere((t) => t.id == track.id)
      ..add(track);
    setStateForTesting(state.copyWith(queue: updated));
  }

  @override
  Future<void> removeFromQueue(int index) async {
    removeCalls.add(index);
    if (index < 0 || index >= state.queue.length) return;
    final updated = List<AudioTrack>.from(state.queue)..removeAt(index);
    if (updated.isEmpty) {
      await clearQueue();
      return;
    }
    setStateForTesting(state.copyWith(
      queue: updated,
      currentTrack: updated.first,
      queueIndex: 0,
    ));
  }

  @override
  Future<void> reorderQueue(int oldIndex, int newIndex) async {
    reorderCalls.add((oldIndex, newIndex));
    var target = newIndex;
    if (target > oldIndex) target -= 1;
    if (target == oldIndex) return;
    final updated = List<AudioTrack>.from(state.queue);
    final moved = updated.removeAt(oldIndex);
    updated.insert(target, moved);
    final curIdx = state.currentTrack == null
        ? -1
        : updated.indexWhere((t) => t.id == state.currentTrack!.id);
    setStateForTesting(state.copyWith(queue: updated, queueIndex: curIdx));
  }

  @override
  Future<void> clearQueue({bool keepCurrent = false}) async {
    clearCalls++;
    setStateForTesting(state.copyWith(
      status: AudioPlaybackStatus.idle,
      clearCurrentTrack: true,
      queue: const [],
      queueIndex: -1,
    ));
  }
}

void _setSurfaceSize(WidgetTester tester, double width, double height) {
  tester.view.physicalSize = Size(width, height);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
}

AudioTrack _makeTrack(String id, String title,
    {String speaker = 'Zac Poonen'}) {
  return AudioTrack(
    id: id,
    title: title,
    seriesId: 'series_1',
    seriesTitle: 'Deepening Fellowship',
    speaker: speaker,
    publishedAt: '2025-01-12T10:00:00Z',
    youtubeVideoId: 'yt_$id',
    durationSeconds: 1850,
    audioUrl: 'https://example.com/$id.mp3',
  );
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  final track1 = _makeTrack('t1', '01 - Walking in the Light');
  final track2 = _makeTrack('t2', '02 - Humility and Grace');
  final track3 = _makeTrack(
    't3',
    '03 - A Very Long Sermon Title That Should Ellipsize Cleanly Even On Narrow 320px Screens Without Any Overflow',
  );

  group('AudioTrackListTile queue menu', () {
    testWidgets('triggers Play Now, Play Next, and Add to Queue with snackbars',
        (tester) async {
      _setSurfaceSize(tester, 400, 800);
      final controller = _TestAudioPlayerController();
      controller.setStateForTesting(AudioPlayerState(
        status: AudioPlaybackStatus.playing,
        currentTrack: track1,
        queue: [track1],
        queueIndex: 0,
      ));

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark().copyWith(extensions: [AppTokens.dark]),
          home: Scaffold(
            body: ListView(
              children: [
                AudioTrackListTile(
                  track: track2,
                  index: 1,
                  savedPositionSeconds: 0,
                  queue: [track1, track2],
                  controller: controller,
                ),
              ],
            ),
          ),
        ),
      );

      // Play Now
      expect(find.byTooltip('Play Now'), findsOneWidget);
      expect(find.byTooltip('Play Next'), findsOneWidget);
      expect(find.byTooltip('Add to Queue'), findsOneWidget);

      await tester.tap(find.byTooltip('Play Now'));
      await tester.pumpAndSettle();
      expect(controller.playNowCalls, [track2]);

      // Play Next
      await tester.tap(find.byTooltip('Play Next'));
      await tester.pumpAndSettle();
      expect(controller.playNextCalls, [track2]);
      expect(find.text('Added to Play Next'), findsOneWidget);

      // Add to Queue
      await tester.tap(find.byTooltip('Add to Queue'));
      await tester.pumpAndSettle();
      expect(controller.addToQueueCalls, [track2]);
      expect(find.text('Added to Play Now queue'), findsOneWidget);
      controller.dispose();
    });

    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets('renders without overflow at ${width.toInt()}px',
          (tester) async {
        _setSurfaceSize(tester, width, 800);
        final controller = _TestAudioPlayerController();

        await tester.pumpWidget(
          MaterialApp(
            theme: ThemeData.light().copyWith(extensions: [AppTokens.light]),
            home: Scaffold(
              body: ListView(
                children: [
                  AudioTrackListTile(
                    track: track3,
                    index: 0,
                    savedPositionSeconds: 120,
                    queue: [track3],
                    controller: controller,
                  ),
                ],
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.byTooltip('Play Now'), findsOneWidget);
        expect(find.byTooltip('Play Next'), findsOneWidget);
        expect(find.byTooltip('Add to Queue'), findsOneWidget);
        expect(tester.takeException(), isNull);
        controller.dispose();
      });
    }
  });

  group('PlaybackQueueSheet', () {
    Future<void> openSheet(
      WidgetTester tester,
      _TestAudioPlayerController controller,
    ) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark().copyWith(extensions: [AppTokens.dark]),
          home: Scaffold(
            body: Builder(
              builder: (context) => Center(
                child: ElevatedButton(
                  onPressed: () => showPlaybackQueueSheet(
                    context,
                    controller.state,
                    controller: controller,
                  ),
                  child: const Text('Open Queue'),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Open Queue'));
      await tester.pumpAndSettle();
    }

    testWidgets('updates live in-place, removes, reorders, and clears',
        (tester) async {
      _setSurfaceSize(tester, 400, 800);
      final controller = _TestAudioPlayerController();
      controller.setStateForTesting(AudioPlayerState(
        status: AudioPlaybackStatus.playing,
        currentTrack: track1,
        queue: [track1, track2],
        queueIndex: 0,
      ));

      await openSheet(tester, controller);

      expect(find.text('Playback Queue (2 Tracks)'), findsOneWidget);
      expect(find.text(track1.title), findsOneWidget);
      expect(find.text(track2.title), findsOneWidget);

      // Live mutation while sheet is open
      await controller.addToQueue(track3);
      await tester.pumpAndSettle();
      expect(find.text('Playback Queue (3 Tracks)'), findsOneWidget);
      expect(find.text(track3.title), findsOneWidget);

      // Drag/reorder first item down
      final firstDragHandle = find.byIcon(Icons.drag_handle_rounded).first;
      await tester.drag(firstDragHandle, const Offset(0, 120));
      await tester.pumpAndSettle();
      expect(controller.reorderCalls, isNotEmpty);

      // Remove an item in-place without closing
      final removeButton = find.byTooltip('Remove from queue').first;
      final removeRect = tester.getRect(removeButton);
      expect(removeRect.size, const Size(48, 48));
      // The outer part of the target works, not just the close glyph.
      await tester.tapAt(removeRect.centerLeft + const Offset(4, 0));
      await tester.pumpAndSettle();
      expect(controller.removeCalls, [0]);
      expect(find.text('Playback Queue (2 Tracks)'), findsOneWidget);

      // Clear queue -> shows empty state in-place without closing
      await tester.tap(find.text('Clear'));
      await tester.pumpAndSettle();
      expect(controller.clearCalls, 1);
      expect(find.text('Playback Queue (0 Tracks)'), findsOneWidget);
      expect(find.text('Your Play Now queue is empty'), findsOneWidget);
      controller.dispose();
    });

    testWidgets('renders empty state gracefully when opened with empty queue',
        (tester) async {
      _setSurfaceSize(tester, 360, 700);
      final controller = _TestAudioPlayerController();
      controller.setStateForTesting(const AudioPlayerState());

      await openSheet(tester, controller);

      expect(find.text('Playback Queue (0 Tracks)'), findsOneWidget);
      expect(find.text('Your Play Now queue is empty'), findsOneWidget);
      expect(tester.takeException(), isNull);
      controller.dispose();
    });

    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets('renders without overflow at ${width.toInt()}px',
          (tester) async {
        _setSurfaceSize(tester, width, 800);
        final controller = _TestAudioPlayerController();
        controller.setStateForTesting(AudioPlayerState(
          status: AudioPlaybackStatus.playing,
          currentTrack: track1,
          queue: [track1, track2, track3],
          queueIndex: 0,
        ));

        await openSheet(tester, controller);

        expect(find.text('Playback Queue (3 Tracks)'), findsOneWidget);
        expect(find.text('Clear'), findsOneWidget);
        // BottomSheet can occupy the whole route; measure the painted surface.
        final surface = tester
            .element(find.text('Playback Queue (3 Tracks)'))
            .findAncestorWidgetOfExactType<Material>()!;
        final surfaceBounds = tester.getRect(find.byWidget(surface));
        expect(surfaceBounds.width, width <= 640 ? width : 640);
        expect(surfaceBounds.center.dx, closeTo(width / 2, 0.5));
        expect(tester.takeException(), isNull);
        controller.dispose();
      });
    }

    testWidgets('respects bottom safe area and hides 0:00 for unknown duration',
        (tester) async {
      _setSurfaceSize(tester, 400, 700);
      tester.view.padding = const FakeViewPadding(bottom: 34);
      const zeroTrack = AudioTrack(
        id: 't_zero',
        title: 'Archive Zero Duration Track',
        seriesId: 's1',
        seriesTitle: 'Archive',
        speaker: 'Zac Poonen',
        durationSeconds: 0,
        audioUrl: 'https://example.com/zero.mp3',
      );
      final controller = _TestAudioPlayerController();
      controller.setStateForTesting(const AudioPlayerState(
        status: AudioPlaybackStatus.playing,
        currentTrack: zeroTrack,
        queue: [zeroTrack],
        queueIndex: 0,
      ));

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.light().copyWith(extensions: [AppTokens.light]),
          home: Scaffold(
            body: Builder(
              builder: (ctx) => Center(
                child: ElevatedButton(
                  onPressed: () => showPlaybackQueueSheet(
                    ctx,
                    controller.state,
                    controller: controller,
                  ),
                  child: const Text('Open Queue'),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Open Queue'));
      await tester.pumpAndSettle();

      expect(find.text('Zac Poonen'), findsOneWidget);
      expect(find.textContaining('0:00'), findsNothing);
      final listRect = tester.getRect(find.byType(ReorderableListView));
      expect(listRect.bottom, lessThanOrEqualTo(700 - 34));
      expect(tester.takeException(), isNull);
      controller.dispose();
    });
  });

  group('MiniAudioPlayer Queue Entry Point', () {
    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets(
          'renders Queue button with count badge without overflow at ${width.toInt()}px',
          (tester) async {
        _setSurfaceSize(tester, width, 800);
        final state = AudioPlayerState(
          status: AudioPlaybackStatus.playing,
          currentTrack: track1,
          queue: [track1, track2, track3],
          queueIndex: 0,
          isMiniPlayerVisible: true,
        );

        await tester.pumpWidget(
          MaterialApp(
            theme: ThemeData.light().copyWith(
              extensions: const [AppTokens.light],
            ),
            home: Scaffold(
              body: Align(
                alignment: Alignment.bottomCenter,
                child: MiniAudioPlayer(state: state),
              ),
            ),
          ),
        );
        await tester.pump();

        for (final label in ['Playback Queue', 'Pause', 'Close player']) {
          expect(tester.getSize(find.byTooltip(label)), const Size(48, 48));
        }
        expect(find.text('3'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets(
        'tapping Queue button on MiniAudioPlayer opens full-width PlaybackQueueSheet',
        (tester) async {
      _setSurfaceSize(tester, 840, 800);
      final state = AudioPlayerState(
        status: AudioPlaybackStatus.playing,
        currentTrack: track1,
        queue: [track1, track2],
        queueIndex: 0,
        isMiniPlayerVisible: true,
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.light().copyWith(
            extensions: const [AppTokens.light],
          ),
          home: Scaffold(
            body: Align(
              alignment: Alignment.bottomCenter,
              child: MiniAudioPlayer(state: state),
            ),
          ),
        ),
      );
      await tester.pump();

      await tester.tap(find.byTooltip('Playback Queue'));
      await tester.pumpAndSettle();

      expect(find.text('Playback Queue (2 Tracks)'), findsOneWidget);
      expect(tester.getSize(find.byType(BottomSheet)).width, 840);
      expect(tester.takeException(), isNull);
    });
  });
}
