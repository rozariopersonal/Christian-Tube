import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:just_audio/just_audio.dart';
import 'package:mobile/core/services/audio_video_focus_registry.dart';
import 'package:mobile/core/services/user_preference_service.dart';
import 'package:mobile/core/services/user_sync_service.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/audio/controllers/audio_player_controller.dart';
import 'package:mobile/features/audio/models/audio_scripture_ref.dart';
import 'package:mobile/features/audio/models/audio_track.dart';
import 'package:mobile/features/audio/models/playback_state.dart';
import 'package:mobile/features/audio/services/audio_download_service.dart';
import 'package:mobile/features/audio/services/audio_local_store.dart';
import 'package:mobile/features/audio/services/audio_playback_service.dart';
import 'package:mobile/features/audio/services/audio_storage_service.dart';
import 'package:mobile/features/audio/services/audio_sync_service.dart';
import 'package:mobile/features/audio/widgets/audio_queue_panel.dart';
import 'package:mobile/features/audio/widgets/audio_related_panel.dart';
import 'package:mobile/features/audio/widgets/audio_scripture_picker_panel.dart';
import 'package:mobile/features/audio/widgets/audio_sleep_timer_panel.dart';
import 'package:mobile/features/audio/widgets/audio_speed_panel.dart';
import 'package:mobile/features/audio/widgets/full_audio_player_sheet.dart';
import 'package:mobile/features/audio/widgets/mini_audio_player.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _NoopPlaybackService implements AudioPlaybackService {
  final _pos = StreamController<Duration>.broadcast();
  final _dur = StreamController<Duration?>.broadcast();
  final _buf = StreamController<Duration>.broadcast();
  final _ps = StreamController<PlayerState>.broadcast();
  final _spd = StreamController<double>.broadcast();
  final _err = StreamController<PlayerException>.broadcast();

  @override
  VoidCallback? onBecomingNoisy;
  @override
  SystemInterruptionCallback? onSystemInterruption;

  @override
  Stream<Duration> get positionStream => _pos.stream;
  @override
  Stream<Duration?> get durationStream => _dur.stream;
  @override
  Stream<Duration> get bufferedPositionStream => _buf.stream;
  @override
  Stream<PlayerState> get playerStateStream => _ps.stream;
  @override
  Stream<double> get speedStream => _spd.stream;
  @override
  Stream<PlayerException> get errorStream => _err.stream;

  @override
  Duration get position => Duration.zero;
  @override
  Duration get duration => Duration.zero;
  @override
  Duration get bufferedPosition => Duration.zero;
  @override
  bool get isPlaying => false;
  @override
  PlayerState get playerState => PlayerState(false, ProcessingState.idle);
  @override
  ProcessingState get processingState => ProcessingState.idle;

  @override
  Future<Duration?> loadTrack(AudioTrack track, {int? initialPositionSec}) async =>
      Duration(seconds: track.durationSeconds);

  @override
  Future<void> play() async {}
  @override
  Future<void> pause() async {}
  @override
  Future<void> stop() async {}
  @override
  Future<void> seek(Duration position) async {}
  @override
  Future<void> setSpeed(double speed) async {}
  @override
  Future<void> setVolume(double volume) async {}

  @override
  Future<void> dispose() async {
    await _pos.close();
    await _dur.close();
    await _buf.close();
    await _ps.close();
    await _spd.close();
    await _err.close();
  }
}

class _SpyAudioPlayerController extends AudioPlayerController {
  int skipNextCalls = 0;
  int skipPreviousCalls = 0;
  int stopAndDismissCalls = 0;
  int togglePlayPauseCalls = 0;
  int pauseCalls = 0;
  double? lastSelectedSpeed;
  int? lastSleepMinutes;
  bool lastStopAtEndOfTrack = false;

  _SpyAudioPlayerController({
    required UserSyncService userSync,
  }) : super(
          playbackService: _NoopPlaybackService(),
          storageService: AudioStorageService(),
          syncService: AudioSyncService.instance,
          localStore: AudioLocalStore.forTesting(),
          userSyncService: userSync,
          preferenceService: UserPreferenceService.forTesting(),
          focusRegistry: AudioVideoFocusRegistry.forTesting(),
          autoRestore: false,
        );

  @override
  Future<void> skipNext({bool fromLockScreen = false}) async {
    skipNextCalls++;
  }

  @override
  Future<void> skipPrevious({bool fromLockScreen = false}) async {
    skipPreviousCalls++;
  }

  @override
  Future<void> stopAndDismiss() async {
    stopAndDismissCalls++;
    setStateForTesting(
      state.copyWith(
        status: AudioPlaybackStatus.idle,
        isMiniPlayerVisible: false,
        isSessionDismissed: true,
      ),
    );
  }

  @override
  Future<void> togglePlayPause() async {
    togglePlayPauseCalls++;
  }

  @override
  Future<void> pause({bool fromLockScreen = false}) async {
    pauseCalls++;
  }

  @override
  Future<void> setPlaybackSpeed(double speed) async {
    lastSelectedSpeed = speed;
    setStateForTesting(state.copyWith(speed: speed));
  }

  @override
  void setSleepTimer(int? minutes, {bool stopAtEndOfTrack = false}) {
    lastSleepMinutes = minutes;
    lastStopAtEndOfTrack = stopAtEndOfTrack;
    setStateForTesting(
      state.copyWith(
        clearSleepTimer: minutes == null && !stopAtEndOfTrack,
        sleepTimerRemainingSeconds:
            minutes != null ? minutes * 60 : null,
        stopAtEndOfTrack: stopAtEndOfTrack,
      ),
    );
  }
}

ThemeData _buildTheme({
  required Brightness brightness,
  bool amoled = false,
}) {
  final baseTokens = brightness == Brightness.dark
      ? (amoled
          ? AppTokens.dark.copyWith(
              background: AppTokens.dark.scrim,
              surface: AppTokens.dark.scrim,
            )
          : AppTokens.dark)
      : AppTokens.light;
  return ThemeData(
    useMaterial3: true,
    brightness: brightness,
    colorScheme: ColorScheme.fromSeed(
      seedColor: baseTokens.accent,
      brightness: brightness,
    ),
    extensions: [baseTokens],
  );
}

AudioTrack _makeTrack({
  String id = 'track_1',
  String title = 'Walking in the Light of Romans 8',
  String seriesId = 'series_romans',
  String seriesTitle = 'Through Romans',
  String? channelName = 'Christian Fellowship',
  String? youtubeVideoId,
  int? alignmentOffsetSeconds,
  List<AudioScriptureRef> scriptureReferences = const [
    AudioScriptureRef(book: 'Romans', chapter: 8, verseStart: 1, verseEnd: 11),
  ],
}) {
  return AudioTrack(
    id: id,
    title: title,
    seriesId: seriesId,
    seriesTitle: seriesTitle,
    channelName: channelName,
    youtubeVideoId: youtubeVideoId,
    alignmentOffsetSeconds: alignmentOffsetSeconds,
    scriptureReferences: scriptureReferences,
    durationSeconds: 1800,
    audioUrl: 'https://example.com/audio/$id.mp3',
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('MiniAudioPlayer gestures and responsive layout', () {
    testWidgets('supports tap expand, swipe left/right skip, swipe down & X dismiss',
        (tester) async {
      final userSync = UserSyncService.forTesting(canSyncCheck: () => false);
      final controller = _SpyAudioPlayerController(userSync: userSync);
      addTearDown(controller.dispose);

      final track1 = _makeTrack(id: 't1', title: 'Track One');
      final track2 = _makeTrack(id: 't2', title: 'Track Two');
      controller.setStateForTesting(
        AudioPlayerState(
          status: AudioPlaybackStatus.playing,
          currentTrack: track1,
          queue: [track1, track2],
          queueEntryIds: const ['e1', 'e2'],
          queueIndex: 0,
          position: const Duration(seconds: 300),
          duration: const Duration(seconds: 1800),
          isMiniPlayerVisible: true,
        ),
      );

      var expandedCount = 0;

      await tester.pumpWidget(
        MaterialApp(
          theme: _buildTheme(brightness: Brightness.light),
          home: Scaffold(
            body: Align(
              alignment: Alignment.bottomCenter,
              child: MiniAudioPlayer(
                state: controller.state,
                controller: controller,
                onExpand: () => expandedCount++,
              ),
            ),
          ),
        ),
      );

      // Tap body expands Now Playing
      await tester.tap(find.text('Track One'));
      await tester.pump();
      expect(expandedCount, 1);

      // Swipe left -> skipNext
      await tester.fling(
        find.byType(MiniAudioPlayer),
        const Offset(-200, 0),
        1000,
      );
      await tester.pump();
      expect(controller.skipNextCalls, 1);

      // Swipe right -> skipPrevious
      await tester.fling(
        find.byType(MiniAudioPlayer),
        const Offset(200, 0),
        1000,
      );
      await tester.pump();
      expect(controller.skipPreviousCalls, 1);

      // Swipe down -> stopAndDismiss
      await tester.fling(
        find.byType(MiniAudioPlayer),
        const Offset(0, 150),
        900,
      );
      await tester.pump();
      expect(controller.stopAndDismissCalls, 1);

      // Tap X button -> stopAndDismiss
      await tester.tap(find.byTooltip('Dismiss player'));
      await tester.pump();
      expect(controller.stopAndDismissCalls, 2);
    });

    testWidgets(
      'renders with zero overflow at 320, 600, 840, 1400dp across Light, Dark, AMOLED',
      (tester) async {
        final userSync = UserSyncService.forTesting(canSyncCheck: () => false);
        final controller = _SpyAudioPlayerController(userSync: userSync);
        addTearDown(controller.dispose);

        final track = _makeTrack(
          title:
              'A Very Long Teaching Title That Must Ellipsize Cleanly Without Overflowing Narrow Screens',
          seriesTitle: 'Long Series Name For Testing Overflow Safety',
          channelName: 'Long Ministry Channel Name',
        );
        controller.setStateForTesting(
          AudioPlayerState(
            status: AudioPlaybackStatus.playing,
            currentTrack: track,
            queue: [track],
            queueEntryIds: const ['e1'],
            queueIndex: 0,
            position: const Duration(seconds: 600),
            duration: const Duration(seconds: 1800),
            isMiniPlayerVisible: true,
          ),
        );

        final themes = [
          _buildTheme(brightness: Brightness.light),
          _buildTheme(brightness: Brightness.dark),
          _buildTheme(brightness: Brightness.dark, amoled: true),
        ];

        for (final width in [320.0, 600.0, 840.0, 1400.0]) {
          for (final theme in themes) {
            tester.view.physicalSize = Size(width, 800);
            tester.view.devicePixelRatio = 1.0;
            addTearDown(tester.view.reset);

            await tester.pumpWidget(
              MaterialApp(
                theme: theme,
                home: Scaffold(
                  body: Align(
                    alignment: Alignment.bottomCenter,
                    child: MiniAudioPlayer(
                      state: controller.state,
                      controller: controller,
                    ),
                  ),
                ),
              ),
            );
            await tester.pump();

            expect(
              tester.takeException(),
              isNull,
              reason: 'Overflow or error at width=$width',
            );
          }
        }
      },
    );
  });

  group('FullAudioPlayerSheet YouTube Music UX & in-place panels', () {
    testWidgets(
      'shows Audio | Video toggle for YouTube-backed track and navigates with aligned timestamp',
      (tester) async {
        final userSync = UserSyncService.forTesting(canSyncCheck: () => false);
        final controller = _SpyAudioPlayerController(userSync: userSync);
        final downloads = AudioDownloadService(isSupportedOverride: false);
        addTearDown(() {
          controller.dispose();
          downloads.dispose();
        });

        final ytTrack = _makeTrack(
          id: 'yt_track',
          youtubeVideoId: 'abc123XYZ',
          alignmentOffsetSeconds: 10,
        );
        controller.setStateForTesting(
          AudioPlayerState(
            status: AudioPlaybackStatus.playing,
            currentTrack: ytTrack,
            queue: [ytTrack],
            queueEntryIds: const ['e1'],
            queueIndex: 0,
            position: const Duration(seconds: 130),
            duration: const Duration(seconds: 1800),
            isMiniPlayerVisible: true,
          ),
        );

        String? navigatedRoute;

        tester.view.physicalSize = const Size(400, 840);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        await tester.pumpWidget(
          MaterialApp(
            theme: _buildTheme(brightness: Brightness.dark),
            home: Scaffold(
              body: FullAudioPlayerSheet(
                controller: controller,
                userSyncService: userSync,
                downloadService: downloads,
                initialRelatedTracks: const [],
                onNavigateToRoute: (r) => navigatedRoute = r,
              ),
            ),
          ),
        );
        await tester.pump();

        expect(find.text('Audio'), findsOneWidget);
        expect(find.text('Video'), findsOneWidget);

        await tester.tap(find.text('Video'));
        await tester.pump();

        expect(controller.pauseCalls, 1);
        expect(navigatedRoute, '/watch/abc123XYZ?start=120');
      },
    );

    testWidgets(
      'hides Audio | Video toggle for standalone audio and switches in-place across UP NEXT, SCRIPTURE, RELATED, Speed, Sleep',
      (tester) async {
        final userSync = UserSyncService.forTesting(canSyncCheck: () => false);
        final controller = _SpyAudioPlayerController(userSync: userSync);
        final downloads = AudioDownloadService(isSupportedOverride: false);
        addTearDown(() {
          controller.dispose();
          downloads.dispose();
        });

        final track1 = _makeTrack(
          id: 'standalone_1',
          title: 'Grace and Truth',
          seriesTitle: 'Gospel of John',
          youtubeVideoId: null,
          scriptureReferences: const [
            AudioScriptureRef(
              book: 'John',
              chapter: 1,
              verseStart: 14,
              verseEnd: 17,
            ),
          ],
        );
        final track2 = _makeTrack(
          id: 'standalone_2',
          title: 'The Lamb of God',
          seriesTitle: 'Gospel of John',
          youtubeVideoId: null,
        );

        controller.setStateForTesting(
          AudioPlayerState(
            status: AudioPlaybackStatus.playing,
            currentTrack: track1,
            queue: [track1, track2],
            queueEntryIds: const ['e1', 'e2'],
            queueIndex: 0,
            position: const Duration(seconds: 90),
            duration: const Duration(seconds: 1200),
            speed: 1.0,
            isMiniPlayerVisible: true,
          ),
        );

        tester.view.physicalSize = const Size(400, 840);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        await tester.pumpWidget(
          MaterialApp(
            theme: _buildTheme(brightness: Brightness.dark, amoled: true),
            home: Scaffold(
              body: FullAudioPlayerSheet(
                controller: controller,
                userSyncService: userSync,
                downloadService: downloads,
                initialRelatedTracks: [track2],
              ),
            ),
          ),
        );
        await tester.pump();

        // Standalone track hides Audio | Video toggle and shows series label
        expect(find.text('Video'), findsNothing);
        expect(find.text('Gospel of John'), findsWidgets);

        // Action pill strip present
        expect(find.text('Like'), findsOneWidget);
        expect(find.text('Playlist'), findsOneWidget);
        expect(find.text('Watch Later'), findsOneWidget);
        expect(find.text('1×'), findsOneWidget);
        expect(find.text('Sleep'), findsOneWidget);

        // Switch to Speed panel in-place
        await tester.ensureVisible(find.text('1×'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('1×'));
        await tester.pump();
        expect(find.byType(AudioSpeedPanel), findsOneWidget);
        await tester.tap(find.text('1.25×'));
        await tester.pump();
        expect(controller.lastSelectedSpeed, 1.25);

        // Close speed panel back to main view
        await tester.tap(find.byTooltip('Close speed panel'));
        await tester.pump();
        expect(find.byType(AudioSpeedPanel), findsNothing);

        // Switch to Sleep panel in-place
        await tester.ensureVisible(find.text('Sleep'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Sleep'));
        await tester.pump();
        expect(find.byType(AudioSleepTimerPanel), findsOneWidget);
        await tester.tap(find.text('30 minutes'));
        await tester.pump();
        expect(controller.lastSleepMinutes, 30);

        // Switch to UP NEXT tab in-place
        await tester.tap(find.text('UP NEXT'));
        await tester.pump();
        expect(find.byType(AudioQueuePanel), findsOneWidget);
        expect(find.text('The Lamb of God'), findsOneWidget);

        // Switch to SCRIPTURE tab in-place
        await tester.tap(find.text('SCRIPTURE'));
        await tester.pump();
        expect(find.byType(AudioScripturePickerPanel), findsOneWidget);
        expect(find.text('John 1:14-17'), findsOneWidget);
        expect(find.text('Open in Bible Reader'), findsOneWidget);

        // Switch to RELATED tab in-place
        await tester.tap(find.text('RELATED'));
        await tester.pump();
        expect(find.byType(AudioRelatedPanel), findsOneWidget);
        expect(find.text('The Lamb of God'), findsOneWidget);

        expect(tester.takeException(), isNull);
      },
    );

    testWidgets(
      'FullAudioPlayerSheet renders without overflow at 320, 600, 840, 1400dp',
      (tester) async {
        final userSync = UserSyncService.forTesting(canSyncCheck: () => false);
        final controller = _SpyAudioPlayerController(userSync: userSync);
        final downloads = AudioDownloadService(isSupportedOverride: false);
        addTearDown(() {
          controller.dispose();
          downloads.dispose();
        });

        final track = _makeTrack(
          youtubeVideoId: 'vid_999',
          alignmentOffsetSeconds: 0,
        );
        controller.setStateForTesting(
          AudioPlayerState(
            status: AudioPlaybackStatus.playing,
            currentTrack: track,
            queue: [track],
            queueEntryIds: const ['e1'],
            queueIndex: 0,
            position: const Duration(seconds: 120),
            duration: const Duration(seconds: 1800),
            isMiniPlayerVisible: true,
          ),
        );

        for (final width in [320.0, 600.0, 840.0, 1400.0]) {
          tester.view.physicalSize = Size(width, 800);
          tester.view.devicePixelRatio = 1.0;
          addTearDown(tester.view.reset);

          await tester.pumpWidget(
            MaterialApp(
              theme: _buildTheme(brightness: Brightness.light),
              home: Scaffold(
                body: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 640),
                    child: FullAudioPlayerSheet(
                      controller: controller,
                      userSyncService: userSync,
                      downloadService: downloads,
                      initialRelatedTracks: const [],
                    ),
                  ),
                ),
              ),
            ),
          );
          await tester.pump();

          expect(
            tester.takeException(),
            isNull,
            reason: 'Overflow or error at width=$width',
          );
        }
      },
    );
  });
}
