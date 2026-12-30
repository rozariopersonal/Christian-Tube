import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/core/services/ai_search_options.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/profile/user_service.dart';
import 'package:mobile/shared/ui/glass_dialog_frame.dart';
import 'package:mobile/features/watch/video_player_screen.dart';
import 'package:mobile/features/watch/widgets/video_action_bar.dart';
import 'package:shared_preferences/shared_preferences.dart';

void setSurfaceSize(WidgetTester tester, double width, double height) {
  tester.view.physicalSize = Size(width, height);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
}

ThemeData testTheme() => ThemeData(
      colorScheme: ColorScheme.fromSeed(seedColor: Colors.blue),
      extensions: const [AppTokens.light],
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  final sampleVideo = Video(
    hasCaptions: false,
    id: 'test_video_1',
    title: 'Sunday Morning Sermon - Faith and Hope',
    description: 'A powerful sermon about enduring in faith and hope during trials.',
    thumbnailUrl: 'https://example.com/thumb.jpg',
    channelTitle: 'Grace Community',
    channelId: 'channel_1',
    viewCount: 12500,
    publishedAt: DateTime.now().subtract(const Duration(days: 2)),
    duration: '25:30',
  );

  Widget createSubject() {
    return MaterialApp(
      theme: testTheme(),
      home: VideoPlayerScreen(
        videoId: 'test_video_1',
        initialVideo: sampleVideo,
      ),
    );
  }

  test('resume uses current offset rather than assuming a completed replay', () {
    expect(VideoPlayerScreen.resumeOffset(90, 600), 90);
    expect(VideoPlayerScreen.resumeOffset(590, 600), isNull);
    expect(VideoPlayerScreen.resumeOffset(7, 8), isNull);
    expect(VideoPlayerScreen.resumeOffset(5, 600), isNull);
    expect(VideoPlayerScreen.resumeOffset(90, 0), 90);
    expect(VideoPlayerScreen.resumeOffset(double.nan, 600), isNull);
  });

  testWidgets('player waits for the latest position before mounting',
      (tester) async {
    setSurfaceSize(tester, 390, 844);
    final saved = Completer<double>();
    final requested = <String>[];
    await tester.pumpWidget(MaterialApp(
      theme: testTheme(),
      home: VideoPlayerScreen(
        videoId: sampleVideo.id,
        initialVideo: sampleVideo,
        initialRelatedVideos: const [],
        readSavedPosition: (id) {
          requested.add(id);
          return saved.future;
        },
      ),
    ));

    const waiting = ValueKey('video-playback-reading-position');
    expect(requested, [sampleVideo.id]);
    expect(find.byKey(waiting), findsOneWidget);
    expect(find.byKey(const ValueKey('video-playback-session-1')), findsNothing);

    saved.complete(90);
    await tester.pump();
    expect(find.byKey(waiting), findsNothing);
    expect(find.byKey(const ValueKey('video-playback-session-1')), findsOneWidget);

    // Let the screen's existing metadata, note and channel requests settle.
    await tester.pumpAndSettle();
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpAndSettle();
  });

  testWidgets('a slow lookup cannot mount the previous video after a switch',
      (tester) async {
    setSurfaceSize(tester, 1400, 900);
    final previous = Completer<double>();
    final next = Completer<double>();
    final related = Video(
      hasCaptions: false,
      id: 'related_resume_target',
      title: 'Related resume target',
      description: '',
      thumbnailUrl: 'https://example.com/related.jpg',
      channelTitle: sampleVideo.channelTitle,
      channelId: sampleVideo.channelId,
      viewCount: 10,
      publishedAt: DateTime(2025),
      duration: '10:00',
    );
    final requests = <String>[];
    await tester.pumpWidget(MaterialApp(
      theme: testTheme(),
      home: VideoPlayerScreen(
        videoId: sampleVideo.id,
        initialVideo: sampleVideo,
        initialRelatedVideos: [related],
        readSavedPosition: (id) {
          requests.add(id);
          return id == sampleVideo.id ? previous.future : next.future;
        },
      ),
    ));
    await tester.pump(const Duration(milliseconds: 100));

    final cardTitle = find.text(related.title);
    await tester.ensureVisible(cardTitle);
    await tester.tap(cardTitle);
    await tester.pump();
    expect(requests, [sampleVideo.id, related.id]);

    previous.complete(90);
    await tester.pump();
    expect(find.byKey(const ValueKey('video-playback-reading-position')),
        findsOneWidget);
    expect(find.byKey(const ValueKey('video-playback-session-1')), findsNothing);

    next.complete(180);
    await tester.pump();
    expect(find.byKey(const ValueKey('video-playback-reading-position')),
        findsNothing);
    expect(find.byKey(const ValueKey('video-playback-session-2')), findsOneWidget);

    // Let the screen's existing metadata, note and channel requests settle.
    await tester.pumpAndSettle();
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpAndSettle();
  });

  testWidgets('an explicit zero timestamp bypasses the saved position lookup',
      (tester) async {
    setSurfaceSize(tester, 390, 844);
    var reads = 0;
    await tester.pumpWidget(MaterialApp(
      theme: testTheme(),
      home: VideoPlayerScreen(
        videoId: sampleVideo.id,
        initialVideo: sampleVideo,
        initialRelatedVideos: const [],
        startSeconds: 0,
        readSavedPosition: (_) async {
          reads++;
          return 90;
        },
      ),
    ));
    expect(reads, 0);
    expect(find.byKey(const ValueKey('video-playback-reading-position')),
        findsNothing);
    expect(find.byKey(const ValueKey('video-playback-session-1')), findsOneWidget);

    // Let the screen's existing metadata, note and channel requests settle.
    await tester.pumpAndSettle();
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpAndSettle();
  });

  testWidgets('video Ask AI controls fit a narrow dark dialog at large text',
      (tester) async {
    setSurfaceSize(tester, 320, 620);
    VideoAskAiChoice? result;
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: const TextScaler.linear(1.4)),
        child: child!,
      ),
      home: Scaffold(
        body: Builder(builder: (context) {
          return TextButton(
            onPressed: () async {
              result = await AskAiOptions.chooseVideo(context);
            },
            child: const Text('Open video options'),
          );
        }),
      ),
    ));
    await tester.tap(find.text('Open video options'));
    await tester.pumpAndSettle();
    expect(find.text('Read full message'), findsOneWidget);
    expect(find.text('Give me detailed analysis'), findsOneWidget);
    final dropdown = find.byKey(const ValueKey('video-ai-language-dropdown'));
    expect(tester.getSize(dropdown).height, greaterThanOrEqualTo(48));
    await tester.tap(dropdown);
    await tester.pumpAndSettle();
    final search = find.byKey(const ValueKey('ask-language-search'));
    await tester.ensureVisible(search);
    await tester.enterText(search, '');
    await tester.pump();
    final list = find.descendant(of: find.byType(Scrollbar), matching: find.byType(ListView));
    final fieldTop = tester.getTopLeft(search);
    await tester.drag(list, const Offset(0, -220));
    await tester.pumpAndSettle();
    expect(tester.widget<ListView>(list).controller!.offset, greaterThan(0));
    expect(tester.widget<EditableText>(find.byType(EditableText)).focusNode.hasFocus, isTrue);
    expect(tester.getTopLeft(search), fieldTop);
    await tester.enterText(search, 'Tamil');
    await tester.pump();
    expect(tester.widget<ListView>(list).controller!.offset, 0);
    await tester.pumpAndSettle();
    final tamil = find.byKey(const ValueKey('read-language-Tamil'));
    await tester.ensureVisible(tamil);
    await tester.tap(tamil);
    await tester.pumpAndSettle();
    final continueButton = find.widgetWithText(FilledButton, 'Give me detailed analysis');
    await tester.ensureVisible(continueButton);
    await tester.tap(continueButton);
    await tester.pumpAndSettle();
    expect(result?.language, 'Tamil');
    expect(result?.article, isFalse);
    expect(tester.takeException(), isNull);
  });

  group('VideoPlayerScreen Responsive Layout (AGENTS.md)', () {
    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets('renders without overflow at $width logical px',
          (tester) async {
        setSurfaceSize(tester, width, width > 800 ? 900 : 700);
        await tester.pumpWidget(createSubject());
        await tester.pump(const Duration(milliseconds: 300));

        expect(tester.takeException(), isNull,
            reason: 'overflow/exception at $width');

        // Top navigation bar adheres to No On-Screen Back Arrow standard
        expect(find.byType(AppBar), findsNothing);
        expect(find.byIcon(Icons.arrow_back_rounded), findsNothing);

        // Video title is rendered
        expect(
          find.text('Sunday Morning Sermon - Faith and Hope'),
          findsOneWidget,
        );

        // Channel title is rendered
        expect(find.text('Grace Community'), findsOneWidget);

        // Action buttons are rendered with heart-only Favourite (no hand/dislike)
        expect(find.text('Favourite'), findsOneWidget);
        expect(find.byIcon(Icons.favorite_border_rounded), findsOneWidget);
        expect(find.byIcon(Icons.thumb_up), findsNothing);
        expect(find.byIcon(Icons.thumb_up_outlined), findsNothing);
        expect(find.byIcon(Icons.thumb_down), findsNothing);
        expect(find.byIcon(Icons.thumb_down_outlined), findsNothing);
        expect(find.text('Share'), findsOneWidget);
        expect(find.text('Ask AI'), findsOneWidget);
        expect(find.text('Save'), findsOneWidget);
      });
    }

    testWidgets('video Ask AI uses a separate picker and two direct actions',
        (tester) async {
      setSurfaceSize(tester, 600, 1000);
      SharedPreferences.setMockInitialValues({
        'ask_ai_language_v1': 'en',
        'ask_ai_detail_v1_video': 'quickSummary',
        'library_languages': ['ta', 'en', 'ml'],
      });
      const channel = MethodChannel('org.rozario.christiantube/custom_tabs');
      MethodCall? launch;
      final messenger = tester.binding.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(channel, (call) async {
        launch = call;
        return true;
      });
      addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
      await tester.pumpWidget(createSubject());
      await tester.pump(const Duration(milliseconds: 300));
      final ask = find.text('Ask AI');
      final dropdown = find.byKey(const ValueKey('video-ai-language-dropdown'));
      final article = find.text('Read full message');
      final analysis = find.text('Give me detailed analysis');

      Future<void> open() async {
        await tester.ensureVisible(ask);
        await tester.tap(ask);
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 350));
      }

      Future<void> pick(String query, Finder option) async {
        await tester.tap(dropdown);
        await tester.pumpAndSettle();
        await tester.enterText(find.byKey(const ValueKey('ask-language-search')), query);
        await tester.pump();
        await tester.tap(option);
        await tester.pumpAndSettle();
      }

      Future<String> run(Finder action) async {
        await tester.tap(action);
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 350));
        expect(launch?.method, 'launchFreshCustomTab');
        return Uri.parse((launch!.arguments as Map)['url'] as String).queryParameters['q']!;
      }

      expect(ask, findsOneWidget);
      expect(find.text('Read'), findsNothing);
      await open();
      expect(find.byType(GlassDialogHeader), findsOneWidget);
      expect(tester.getTopLeft(dropdown).dy, lessThan(tester.getTopLeft(article).dy));
      expect(find.byType(TextField), findsNothing);
      final position = tester.getTopLeft(article);
      await tester.tap(dropdown);
      await tester.pumpAndSettle();
      final en = find.byKey(const ValueKey('read-language-English'));
      final ta = find.byKey(const ValueKey('read-language-Tamil'));
      final ml = find.byKey(const ValueKey('read-language-Malayalam'));
      expect(en, findsOneWidget);
      expect(tester.getTopLeft(en).dy, lessThan(tester.getTopLeft(ta).dy));
      expect(tester.getTopLeft(ta).dy, lessThan(tester.getTopLeft(ml).dy));
      await tester.tap(find.byTooltip('Close language picker'));
      await tester.pumpAndSettle();
      expect(tester.getTopLeft(article), position);
      await tester.tap(find.byTooltip('Close Ask AI'));
      await tester.pumpAndSettle();
      expect(launch, isNull);

      await open();
      await pick('தமிழ்', ta);
      final prompt = await run(article);
      expect(prompt, startsWith('Respond in Tamil.\n'));
      expect(prompt, contains('https://youtu.be/${sampleVideo.id}'));
      expect(prompt, contains('Use only this video’s transcript'));
      expect(prompt, contains('as a readable article'));
      expect(prompt, contains('If the transcript is unavailable'));
      expect(prompt, isNot(contains('Use verifiable books')));
      expect(prompt, contains('Remove filler and repetition'));
      expect(prompt, isNot(contains('Recall Q&A')));
      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getString('ask_ai_video_language_v1'), 'ta');
      expect(prefs.getString('ask_ai_language_v1'), 'en');

      await open();
      expect(find.descendant(of: dropdown, matching: find.text('Tamil')), findsOneWidget);
      final detailed = await run(analysis);
      expect(detailed, startsWith('Respond in Tamil.\n'));
      expect(detailed, contains('Recall Q&A'));
      expect(prefs.getString('ask_ai_detail_v1_video'), 'quickSummary');

      await open();
      await pick('Lushootseed', find.text('Use “Lushootseed”'));
      expect(await run(article), startsWith('Respond in Lushootseed.\n'));
      expect(prefs.getStringList('read_video_languages_v1'), ['Lushootseed', 'Tamil']);
    }, variant: const TargetPlatformVariant({TargetPlatform.android}));

    testWidgets('opens Ask AI for the playing video even when captions are false',
        (tester) async {
      setSurfaceSize(tester, 600, 1000);
      SharedPreferences.setMockInitialValues({'ask_ai_language_v1': 'en'});
      const channel = MethodChannel('org.rozario.christiantube/custom_tabs');
      final messenger = TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      MethodCall? launch;
      messenger.setMockMethodCallHandler(channel, (call) async {
        launch = call;
        return true;
      });
      addTearDown(() => messenger.setMockMethodCallHandler(channel, null));

      await tester.pumpWidget(createSubject());
      await tester.pump(const Duration(milliseconds: 300));
      final action = find.text('Ask AI');
      expect(action, findsOneWidget);
      await tester.ensureVisible(action);
      await tester.tap(action);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 350));
      expect(launch, isNull);
      await tester.tap(find.widgetWithText(FilledButton, 'Give me detailed analysis'));
      await tester.pump();

      expect(launch?.method, 'launchFreshCustomTab');
      final args = launch!.arguments as Map;
      final prompt = Uri.parse(args['url'] as String).queryParameters['q'];
      expect(prompt, contains('https://youtu.be/${sampleVideo.id}'));
      expect(prompt, contains('Focus only on the sermon'));
      expect(prompt, contains('Recall Q&A'));
      expect(prompt, isNot(contains('as a readable article')));
    }, variant: const TargetPlatformVariant({TargetPlatform.android}));

    testWidgets('VideoActionBar toggles heart Favourite without counts or dislike',
        (tester) async {
      var isFavourite = false;
      await tester.pumpWidget(
        MaterialApp(
          theme: testTheme(),
          home: Scaffold(
            body: StatefulBuilder(
              builder: (context, setState) => VideoActionBar(
                isFavourite: isFavourite,
                onToggleFavourite: () => setState(() => isFavourite = !isFavourite),
                onClip: () {},
                onShare: () {},
                onSave: () {},
                onOpenYouTube: () {},
              ),
            ),
          ),
        ),
      );

      expect(find.text('Favourite'), findsOneWidget);
      expect(find.byIcon(Icons.favorite_border_rounded), findsOneWidget);
      expect(find.byIcon(Icons.thumb_up), findsNothing);
      expect(find.byIcon(Icons.thumb_down), findsNothing);

      await tester.tap(find.text('Favourite'));
      await tester.pumpAndSettle();

      expect(find.text('Favourite'), findsOneWidget);
      expect(find.byIcon(Icons.favorite_rounded), findsOneWidget);
      expect(find.text('1'), findsNothing);

      await tester.tap(find.text('Favourite'));
      await tester.pumpAndSettle();

      expect(find.text('Favourite'), findsOneWidget);
      expect(find.byIcon(Icons.favorite_border_rounded), findsOneWidget);
    });

    testWidgets('mobile phone portrait renders compact layout without back button',
        (tester) async {
      setSurfaceSize(tester, 390, 844); // iPhone 12/13/14 portrait
      await tester.pumpWidget(createSubject());
      await tester.pump(const Duration(milliseconds: 300));

      expect(tester.takeException(), isNull);
      expect(find.byType(AppBar), findsNothing);
      expect(find.byIcon(Icons.arrow_back_rounded), findsNothing);
      expect(find.text('Grace Community'), findsOneWidget);
    });

    testWidgets('mobile phone landscape enters fullscreen automatically',
        (tester) async {
      setSurfaceSize(tester, 844, 390); // iPhone 12/13/14 landscape (shortestSide=390 < 600)
      await tester.pumpWidget(createSubject());
      await tester.pump(const Duration(milliseconds: 300));

      expect(tester.takeException(), isNull);
      // In fullscreen on phone landscape, top AppBar is hidden so video fills screen
      expect(find.byType(AppBar), findsNothing);
    });

    testWidgets('tablet portrait (768x1024) renders two-column layout without overflow',
        (tester) async {
      setSurfaceSize(tester, 768, 1024); // iPad portrait
      await tester.pumpWidget(createSubject());
      await tester.pump(const Duration(milliseconds: 300));

      expect(tester.takeException(), isNull);
      expect(find.text('Up Next'), findsOneWidget);
    });

    testWidgets('shows two-column layout on expanded desktop (1400px)',
        (tester) async {
      setSurfaceSize(tester, 1400, 900);
      await tester.pumpWidget(createSubject());
      await tester.pump(const Duration(milliseconds: 300));

      // Up Next is rendered in the right sidebar
      expect(find.text('Up Next'), findsOneWidget);
    });

    testWidgets('description card expands and collapses', (tester) async {
      setSurfaceSize(tester, 1000, 800);
      await tester.pumpWidget(createSubject());
      await tester.pump(const Duration(milliseconds: 300));

      expect(find.text('...more'), findsOneWidget);
      await tester.tap(find.text('...more'));
      await tester.pump();
      expect(find.text('Show less'), findsOneWidget);
    });

    testWidgets('landscape fullscreen transition triggers video resume safely',
        (tester) async {
      setSurfaceSize(tester, 390, 844); // Portrait phone
      await tester.pumpWidget(createSubject());
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.byType(AppBar), findsNothing);

      // Rotate to phone landscape (enters fullscreen)
      setSurfaceSize(tester, 844, 390);
      await tester.pumpWidget(createSubject());
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.byType(AppBar), findsNothing);

      // Advance timers for resume retries
      await tester.pump(const Duration(milliseconds: 1000));
      expect(tester.takeException(), isNull);

      // Rotate back to portrait
      setSurfaceSize(tester, 390, 844);
      await tester.pumpWidget(createSubject());
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.byType(AppBar), findsNothing);

      // Advance timers for portrait transition resume retries
      await tester.pump(const Duration(milliseconds: 1000));
      expect(tester.takeException(), isNull);
    });

    testWidgets('renders MediaScrubBar in compact, expanded, and fullscreen modes',
        (tester) async {
      // Compact portrait
      setSurfaceSize(tester, 390, 844);
      await tester.pumpWidget(createSubject());
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.byKey(const ValueKey('video-scrub-bar')), findsOneWidget);
      expect(find.text('25:30'), findsOneWidget);
      expect(tester.takeException(), isNull);

      // Expanded two-column
      setSurfaceSize(tester, 1280, 800);
      await tester.pumpWidget(createSubject());
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.byKey(const ValueKey('video-scrub-bar')), findsOneWidget);
      expect(tester.takeException(), isNull);

      // Phone landscape fullscreen
      setSurfaceSize(tester, 844, 390);
      await tester.pumpWidget(createSubject());
      await tester.pump(const Duration(milliseconds: 300));
      expect(
        find.byKey(const ValueKey('video-scrub-bar-fullscreen')),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    });

    testWidgets('dragging MediaScrubBar previews position and settles seek',
        (tester) async {
      setSurfaceSize(tester, 390, 844);
      await tester.pumpWidget(createSubject());
      await tester.pump(const Duration(milliseconds: 300));

      final barFinder = find.byKey(const ValueKey('video-scrub-bar'));
      final gestureFinder = find.descendant(
        of: barFinder,
        matching: find.byType(GestureDetector),
      );
      final rect = tester.getRect(gestureFinder);

      final gesture = await tester.startGesture(
        Offset(rect.left + rect.width * 0.2, rect.center.dy),
      );
      await gesture.moveBy(const Offset(30, 0));
      await gesture.moveBy(const Offset(60, 0));
      await tester.pump();
      await gesture.up();
      await tester.pump();

      // Advance past the 700ms seek-settle timer and 4s debounced save timer.
      await tester.pump(const Duration(milliseconds: 800));
      await tester.pump(const Duration(seconds: 4));

      // Tap near halfway on the bar as well.
      await tester.tapAt(Offset(rect.left + rect.width * 0.5, rect.center.dy));
      await tester.pump(const Duration(milliseconds: 800));

      expect(tester.takeException(), isNull);
    });

    testWidgets(
        'paused seek to 9:55 on unwatched 10:00 video does not mark it Watched',
        (tester) async {
      const id = 'unwatched_10min';
      await UserService().clearPlaybackDataForSignOut();
      final tenMinVideo = Video(
        hasCaptions: false,
        id: id,
        title: 'Ten Minute Teaching',
        description: '',
        thumbnailUrl: '',
        channelTitle: 'Grace Community',
        channelId: 'channel_1',
        viewCount: 100,
        publishedAt: DateTime.now().subtract(const Duration(days: 1)),
        duration: '10:00',
      );

      setSurfaceSize(tester, 390, 844);
      await tester.pumpWidget(
        MaterialApp(
          theme: testTheme(),
          home: VideoPlayerScreen(
            videoId: id,
            initialVideo: tenMinVideo,
            autoPlay: false,
            startSeconds: 0,
          ),
        ),
      );
      await tester.pump(const Duration(milliseconds: 300));

      final gestureFinder = find.descendant(
        of: find.byKey(const ValueKey('video-scrub-bar')),
        matching: find.byType(GestureDetector),
      );
      final rect = tester.getRect(gestureFinder);
      // 595 / 600 = 0.9917 (9:55 on a 10:00 video)
      await tester.tapAt(
        Offset(rect.left + rect.width * (595.0 / 600.0), rect.center.dy),
      );
      await tester.pump(const Duration(milliseconds: 800));

      // Exit screen (triggers dispose persistence).
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpAndSettle();

      expect(UserService().isWatched(id, duration: '10:00'), isFalse);
      expect(await UserService().getVideoPosition(id), 0.0);
    });

    testWidgets('seeking back to 0 and exiting overwrites saved resume position',
        (tester) async {
      const id = 'reset_to_zero_vid';
      await UserService().clearPlaybackDataForSignOut();
      await UserService().saveVideoPosition(id, 300, durationSeconds: 600);
      final tenMinVideo = Video(
        hasCaptions: false,
        id: id,
        title: 'Ten Minute Teaching',
        description: '',
        thumbnailUrl: '',
        channelTitle: 'Grace Community',
        channelId: 'channel_1',
        viewCount: 100,
        publishedAt: DateTime.now().subtract(const Duration(days: 1)),
        duration: '10:00',
      );

      setSurfaceSize(tester, 390, 844);
      await tester.pumpWidget(
        MaterialApp(
          theme: testTheme(),
          home: VideoPlayerScreen(
            videoId: id,
            initialVideo: tenMinVideo,
            autoPlay: false,
          ),
        ),
      );
      await tester.pump(const Duration(milliseconds: 300));

      final gestureFinder = find.descendant(
        of: find.byKey(const ValueKey('video-scrub-bar')),
        matching: find.byType(GestureDetector),
      );
      final rect = tester.getRect(gestureFinder);
      await tester.tapAt(Offset(rect.left, rect.center.dy));
      await tester.pump(const Duration(milliseconds: 800));

      // Exit screen (triggers dispose persistence).
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpAndSettle();

      expect(await UserService().getVideoPosition(id), 0.0);
      expect(UserService().isVideoInProgress(id, duration: '10:00'), isFalse);
    });

    testWidgets('exiting before any play or seek preserves saved resume position',
        (tester) async {
      const id = 'preserve_saved_vid';
      await UserService().clearPlaybackDataForSignOut();
      await UserService().saveVideoPosition(id, 300, durationSeconds: 600);
      final tenMinVideo = Video(
        hasCaptions: false,
        id: id,
        title: 'Ten Minute Teaching',
        description: '',
        thumbnailUrl: '',
        channelTitle: 'Grace Community',
        channelId: 'channel_1',
        viewCount: 100,
        publishedAt: DateTime.now().subtract(const Duration(days: 1)),
        duration: '10:00',
      );

      setSurfaceSize(tester, 390, 844);
      await tester.pumpWidget(
        MaterialApp(
          theme: testTheme(),
          home: VideoPlayerScreen(
            videoId: id,
            initialVideo: tenMinVideo,
            autoPlay: false,
          ),
        ),
      );
      await tester.pump(const Duration(milliseconds: 300));

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpAndSettle();

      expect(await UserService().getVideoPosition(id), 300.0);
    });

    test('resolveDurationSeconds and shouldPersistPosition handle edge cases', () {
      expect(VideoPlayerScreen.resolveDurationSeconds('10:00', 500), 600);
      expect(VideoPlayerScreen.resolveDurationSeconds('', 600.4), 600);
      expect(VideoPlayerScreen.resolveDurationSeconds(null, 0), 0);

      expect(VideoPlayerScreen.isTerminalPosition(589, 600), isFalse);
      expect(VideoPlayerScreen.isTerminalPosition(590, 600), isTrue);
      expect(VideoPlayerScreen.isTerminalPosition(595, 600), isTrue);

      // Paused seek into end zone without playing -> do not persist
      expect(
        VideoPlayerScreen.shouldPersistPosition(
          positionSeconds: 595,
          durationSeconds: 600,
          positionDirty: true,
          playbackEnded: false,
          isPlaying: false,
          playedIntoEndZone: false,
        ),
        isFalse,
      );
      // Seek back to 0 -> must persist to clear saved resume
      expect(
        VideoPlayerScreen.shouldPersistPosition(
          positionSeconds: 0,
          durationSeconds: 600,
          positionDirty: true,
          playbackEnded: false,
          isPlaying: false,
          playedIntoEndZone: false,
        ),
        isTrue,
      );
      // Not dirty -> do not clobber saved resume
      expect(
        VideoPlayerScreen.shouldPersistPosition(
          positionSeconds: 0,
          durationSeconds: 600,
          positionDirty: false,
          playbackEnded: false,
          isPlaying: false,
          playedIntoEndZone: false,
        ),
        isFalse,
      );
      // Actively playing or previously played into end zone -> persist
      expect(
        VideoPlayerScreen.shouldPersistPosition(
          positionSeconds: 595,
          durationSeconds: 600,
          positionDirty: true,
          playbackEnded: false,
          isPlaying: false,
          playedIntoEndZone: true,
        ),
        isTrue,
      );
    });
  });
}
