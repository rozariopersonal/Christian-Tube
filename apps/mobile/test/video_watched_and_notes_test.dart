import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:mobile/core/models/video.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/history/history_screen.dart';
import 'package:mobile/features/playlists/screens/playlist_detail_screen.dart';
import 'package:mobile/features/playlists/screens/watch_later_screen.dart';
import 'package:mobile/features/playlists/services/playlist_service.dart';
import 'package:mobile/features/playlists/services/watch_later_service.dart';
import 'package:mobile/features/profile/user_service.dart';
import 'package:mobile/shared/adapters/note_data_adapter.dart';
import 'package:mobile/shared/annotations/user_item.dart';
import 'package:mobile/shared/models/note.dart';
import 'package:mobile/shared/services/note_service.dart';
import 'package:mobile/shared/ui/video_card.dart';
import 'package:mobile/shared/ui/video_thumbnail_overlays.dart';

class _InMemoryNoteAdapter implements NoteDataAdapter {
  final Map<String, Note> _store = {};

  @override
  Future<void> initialize() async {}

  @override
  Future<List<Note>> loadAllNotes() async => _store.values.toList();

  @override
  Future<Note?> getNoteForTarget(String feature, String targetId) async =>
      _store['$feature:$targetId'];

  @override
  Future<List<Note>> getNotesForFeature(String feature) async =>
      _store.values.where((n) => n.feature == feature).toList();

  @override
  Future<void> upsertNote(Note note) async {
    _store['${note.feature}:${note.targetId}'] = note;
  }

  @override
  Future<void> deleteNote(String feature, String targetId) async {
    _store.remove('$feature:$targetId');
  }

  @override
  Future<void> clearAll() async {
    _store.clear();
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('UserService watched completion and independent replay', () {
    test('parseDurationSeconds parses MM:SS and HH:MM:SS', () {
      expect(UserService.parseDurationSeconds('0:45'), 45);
      expect(UserService.parseDurationSeconds('12:34'), 754);
      expect(UserService.parseDurationSeconds('1:02:03'), 3723);
      expect(UserService.parseDurationSeconds(''), 0);
      expect(UserService.parseDurationSeconds(null), 0);
    });

    test('keeps completion while a replay has its own progress', () async {
      final svc = UserService();
      const id = 'vid_test_1';

      await svc.saveVideoPosition(id, 50, durationSeconds: 100);
      expect(svc.isWatched(id, durationSeconds: 100), isFalse);
      expect(svc.progressFraction(id, durationSeconds: 100), closeTo(0.5, 0.01));

      // Enter last 10 seconds -> Watched
      await svc.saveVideoPosition(id, 90, durationSeconds: 100);
      expect(svc.isWatched(id, durationSeconds: 100), isTrue);

      expect(svc.isVideoInProgress(id), isFalse);
      await svc.saveVideoPosition(id, 0, durationSeconds: 100);
      expect(svc.isWatched(id), isTrue);
      expect(svc.isVideoInProgress(id), isFalse);

      await svc.saveVideoPosition(id, 25, durationSeconds: 100);
      expect(svc.isWatched(id), isTrue);
      expect(svc.isVideoInProgress(id), isTrue);
      expect(await svc.getVideoPosition(id), 25);
      expect(svc.progressFraction(id, durationSeconds: 100), closeTo(0.25, 0.01));
    });
  });

  group('NoteService for video and short targets', () {
    test('saves, queries, and deletes private video and short notes', () async {
      final svc = NoteService.forTesting(adapter: _InMemoryNoteAdapter());
      await svc.initialize();

      final now = DateTime.utc(2026, 11, 23);
      await svc.saveNote(Note(
        id: 'n1',
        feature: UserItem.featureVideo,
        targetId: 'vid-1',
        text: 'Great point on grace',
        contextText: 'Channel A',
        createdAt: now,
        updatedAt: now,
      ));
      await svc.saveNote(Note(
        id: 'n2',
        feature: UserItem.featureShort,
        targetId: 'short-1',
        text: 'Share with small group',
        createdAt: now,
        updatedAt: now,
      ));

      final vNote = await svc.getNoteForTarget(UserItem.featureVideo, 'vid-1');
      final sNote = await svc.getNoteForTarget(UserItem.featureShort, 'short-1');
      expect(vNote?.text, 'Great point on grace');
      expect(sNote?.text, 'Share with small group');

      await svc.deleteNote(UserItem.featureShort, 'short-1');
      expect(
        await svc.getNoteForTarget(UserItem.featureShort, 'short-1'),
        isNull,
      );
      expect(
        await svc.getNoteForTarget(UserItem.featureVideo, 'vid-1'),
        isNotNull,
      );
    });
  });

  group('VideoCard & VideoWatchedOverlays responsive rendering', () {
    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets('renders without overflow at ${width.toInt()}px',
          (tester) async {
        await UserService().saveVideoPosition('v_card_1', 95, durationSeconds: 100);

        final video = Video(
          id: 'v_card_1',
          title: 'Walking in Faith - Sunday Sermon',
          thumbnailUrl: '',
          channelId: 'ch1',
          channelTitle: 'Grace Fellowship',
          publishedAt: DateTime(2026, 11, 20),
          duration: '1:40',
        );

        await tester.binding.setSurfaceSize(Size(width, 900));
        await tester.pumpWidget(
          MaterialApp(
            theme: ThemeData(
              useMaterial3: true,
              extensions: const [AppTokens.light],
            ),
            home: Scaffold(
              body: SingleChildScrollView(
                child: Column(
                  children: [
                    VideoCard(video: video, onTap: () {}),
                    const SizedBox(
                      width: 150,
                      height: 220,
                      child: Stack(
                        fit: StackFit.expand,
                        children: [
                          VideoWatchedOverlays(
                            videoId: 'v_card_1',
                            duration: '1:40',
                            compact: true,
                            badgeTopOffset: 34,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
        await tester.pump();
        expect(find.text('Watched'), findsNWidgets(2));
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets(
        'shows In progress percentage, Watch Later, and Playlist name badges',
        (tester) async {
      await UserService().saveVideoPosition(
        'v_prog_1',
        42,
        durationSeconds: 100,
      );
      final watchLater = WatchLaterService.forTesting(userId: 'u1');
      final playlists = PlaylistService.forTesting(
        userId: 'u1',
        idGenerator: (() {
          var i = 0;
          return () => 'pl_${++i}';
        })(),
      );

      final vProg = Video(
        id: 'v_prog_1',
        title: 'In Progress Video',
        thumbnailUrl: '',
        channelId: 'ch1',
        channelTitle: 'Grace',
        publishedAt: DateTime(2026, 11, 20),
        duration: '1:40',
      );
      final vSaved = Video(
        id: 'v_saved_only',
        title: 'Saved Only Video',
        thumbnailUrl: '',
        channelId: 'ch1',
        channelTitle: 'Grace',
        publishedAt: DateTime(2026, 11, 20),
        duration: '5:00',
      );

      await watchLater.toggleWatchLater(vProg);
      await watchLater.toggleWatchLater(vSaved);
      final pl1 = await playlists.createPlaylist('Sermons');
      final pl2 = await playlists.createPlaylist('Favorites');
      await playlists.addVideoToPlaylist(pl1.id, vProg);
      await playlists.addVideoToPlaylist(pl2.id, vProg);
      await playlists.addVideoToPlaylist(pl1.id, vSaved);

      await tester.binding.setSurfaceSize(const Size(390, 900));
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(
            useMaterial3: true,
            extensions: const [AppTokens.light],
          ),
          home: Scaffold(
            body: SingleChildScrollView(
              child: Column(
                children: [
                  SizedBox(
                    width: 320,
                    height: 180,
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        VideoWatchedOverlays(
                          videoId: 'v_prog_1',
                          durationSeconds: 100,
                          watchLaterService: watchLater,
                          playlistService: playlists,
                        ),
                      ],
                    ),
                  ),
                  SizedBox(
                    width: 140,
                    height: 80,
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        VideoWatchedOverlays(
                          videoId: 'v_saved_only',
                          durationSeconds: 300,
                          compact: true,
                          watchLaterService: watchLater,
                          playlistService: playlists,
                        ),
                      ],
                    ),
                  ),
                  VideoGridCard(video: vProg, onTap: () {}),
                ],
              ),
            ),
          ),
        ),
      );
      await tester.pump();

      expect(find.text('42% · In progress'), findsNWidgets(2));
      expect(find.text('Watch Later'), findsNWidgets(2));
      expect(find.text('Favorites +1'), findsOneWidget);
      expect(find.text('Sermons'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets(
        'renders HistoryScreen, WatchLaterScreen, and PlaylistDetailScreen with VideoWatchedOverlays without overflow',
        (tester) async {
      final watchLater = WatchLaterService.forTesting(userId: 'u2');
      final playlists = PlaylistService.forTesting(userId: 'u2');
      final video = Video(
        id: 'v_screen_1',
        title: 'Screen Overlay Video',
        thumbnailUrl: '',
        channelId: 'ch1',
        channelTitle: 'Grace',
        publishedAt: DateTime(2026, 11, 20),
        duration: '10:00',
      );
      await UserService().addToHistory(video);
      await UserService().saveVideoPosition(
        'v_screen_1',
        50,
        durationSeconds: 100,
      );
      await watchLater.toggleWatchLater(video);
      final pl = await playlists.createPlaylist('Sunday');
      await playlists.addVideoToPlaylist(pl.id, video);

      await tester.binding.setSurfaceSize(const Size(360, 800));
      for (final screen in [
        HistoryScreen(history: [video]),
        WatchLaterScreen(watchLaterService: watchLater),
        PlaylistDetailScreen(playlistId: pl.id, playlistService: playlists),
      ]) {
        await tester.pumpWidget(
          MaterialApp(
            theme: ThemeData(
              useMaterial3: true,
              extensions: const [AppTokens.light],
            ),
            home: screen,
          ),
        );
        await tester.pump(const Duration(milliseconds: 100));
        expect(find.byType(VideoWatchedOverlays), findsWidgets);
        if (screen is WatchLaterScreen) {
          final overlays = find.byType(VideoWatchedOverlays);
          expect(tester.widget<VideoWatchedOverlays>(overlays).showWatchLaterBadge,
              isFalse);
          expect(find.descendant(
            of: overlays,
            matching: find.text('Watch Later'),
          ), findsNothing);
          expect(find.textContaining('In progress'), findsOneWidget);
          expect(find.text('10:00'), findsOneWidget);
        }
        expect(tester.takeException(), isNull);
      }
    });

    testWidgets(
        'hides Watched and In progress badges when showWatchStatusBadges is false',
        (tester) async {
      await UserService().saveVideoPosition(
        'v_short_done',
        95,
        durationSeconds: 100,
      );
      await UserService().saveVideoPosition(
        'v_short_prog',
        42,
        durationSeconds: 100,
      );
      final watchLater = WatchLaterService.forTesting(userId: 'u3');
      final playlists = PlaylistService.forTesting(userId: 'u3');
      await watchLater.toggleWatchLater(
        Video(
          id: 'v_short_prog',
          title: 'Short Prog',
          thumbnailUrl: '',
          channelId: 'ch1',
          channelTitle: 'Ch',
          publishedAt: DateTime(2026),
          duration: '1:40',
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(
            useMaterial3: true,
            extensions: const [AppTokens.light],
          ),
          home: Scaffold(
            body: Column(
              children: [
                SizedBox(
                  width: 180,
                  height: 320,
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      VideoWatchedOverlays(
                        videoId: 'v_short_done',
                        durationSeconds: 100,
                        compact: true,
                        showWatchStatusBadges: false,
                        watchLaterService: watchLater,
                        playlistService: playlists,
                      ),
                    ],
                  ),
                ),
                SizedBox(
                  width: 180,
                  height: 320,
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      VideoWatchedOverlays(
                        videoId: 'v_short_prog',
                        durationSeconds: 100,
                        compact: true,
                        showWatchStatusBadges: false,
                        watchLaterService: watchLater,
                        playlistService: playlists,
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      );
      await tester.pump();

      expect(find.text('Watched'), findsNothing);
      expect(find.textContaining('In progress'), findsNothing);
      expect(find.text('Watch Later'), findsOneWidget);
      expect(find.byType(ThumbnailGlassBadge), findsOneWidget);
      expect(find.byType(BackdropFilter), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('ThumbnailGlassBadge uses smoked frosted glass decoration',
        (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(
            useMaterial3: true,
            extensions: const [AppTokens.light],
          ),
          home: const Scaffold(
            body: Center(
              child: ThumbnailGlassBadge(
                showBorder: true,
                child: Text('12:34'),
              ),
            ),
          ),
        ),
      );
      await tester.pump();

      expect(find.byType(ClipRRect), findsOneWidget);
      expect(find.byType(BackdropFilter), findsOneWidget);
      final container = tester.widget<Container>(find.descendant(
        of: find.byType(ThumbnailGlassBadge),
        matching: find.byType(Container),
      ));
      final decoration = container.decoration as BoxDecoration;
      expect(decoration.gradient, isA<LinearGradient>());
      expect(decoration.border, isNotNull);
      expect(decoration.boxShadow, isNotEmpty);
      expect(tester.takeException(), isNull);
    });
  });
}
