import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/audio/controllers/audio_player_controller.dart';
import 'package:mobile/features/audio/models/audio_track.dart';
import 'package:mobile/features/audio/models/playback_state.dart';
import 'package:mobile/features/audio/widgets/full_audio_player_sheet.dart';
import 'package:mobile/features/bible/controllers/bible_audio_controller.dart';
import 'package:mobile/features/bible/controllers/bible_controller.dart';
import 'package:mobile/features/bible/widgets/bible_app_bar.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  Widget wrapWithTheme(Widget child, {double width = 390}) {
    return MaterialApp(
      theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
      home: MediaQuery(
        data: MediaQueryData(size: Size(width, 844)),
        child: child,
      ),
    );
  }

  testWidgets(
      'FullAudioPlayerSheet renders Narrator & Auto-next chips without overflow at 320/600/840/1400',
      (tester) async {
    const bibleTrack = AudioTrack(
      id: 'bible_audio:BSB:1:1:david',
      title: 'Genesis 1',
      seriesId: 'bible_audio:BSB',
      seriesTitle: 'Berean Standard Bible',
      speaker: 'David',
      durationSeconds: 180,
      audioUrl: 'https://audio.bible.helloao.org/api/BSB/GEN/1/audio/david.mp3',
      scriptureBook: 'Genesis',
      scriptureChapter: 1,
    );

    BibleAudioController.instance.setStateForTesting(
      const BibleAudioState(
        versionId: 'BSB',
        versionName: 'Berean Standard Bible',
        isVersionSupported: true,
        hasChapterAudio: true,
        activeBookNumber: 1,
        activeChapter: 1,
        activeNarrators: ['david', 'hays', 'souer'],
        activeNarrator: 'david',
        autoAdvanceChapter: true,
      ),
    );

    AudioPlayerController.instance.setStateForTesting(
      const AudioPlayerState(
        status: AudioPlaybackStatus.paused,
        currentTrack: bibleTrack,
        queue: [bibleTrack],
        queueIndex: 0,
        duration: Duration(seconds: 180),
        isMiniPlayerVisible: true,
      ),
    );

    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      tester.view.physicalSize = Size(width, 900);
      tester.view.devicePixelRatio = 1.0;

      await tester.pumpWidget(
        wrapWithTheme(const FullAudioPlayerSheet(), width: width),
      );
      await tester.pump();

      expect(find.text('Genesis 1'), findsWidgets);
      expect(find.text('Narrator: David'), findsOneWidget);
      expect(find.text('Auto-next: ON'), findsOneWidget);
      expect(tester.takeException(), isNull);
    }

    // Tap Auto-next chip to toggle OFF -> ON
    await tester.tap(find.text('Auto-next: ON'));
    await tester.pump();
    expect(find.text('Auto-next: OFF'), findsOneWidget);
    await tester.tap(find.text('Auto-next: OFF'));
    await tester.pump();

    // Tap Narrator chip to open adaptive picker and select Hays
    await tester.tap(find.text('Narrator: David'));
    await tester.pumpAndSettle();
    expect(find.text('Choose Narrator'), findsOneWidget);
    await tester.tap(find.text('Hays'));
    await tester.pumpAndSettle();

    tester.view.resetPhysicalSize();
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets(
      'BibleAppBar hides headphones for unsupported versions and shows for supported at 320dp',
      (tester) async {
    final controller = BibleController(
      initialVersionId: 'TAOBVSI',
      initialBook: 'Genesis',
      initialChapter: 1,
      initialVerse: 1,
      saveProgress: false,
    );
    addTearDown(controller.dispose);

    BibleAudioController.instance.setStateForTesting(
      const BibleAudioState(
        versionId: 'TAOBVSI',
        isVersionSupported: false,
        hasChapterAudio: false,
      ),
    );

    tester.view.physicalSize = const Size(320, 800);
    tester.view.devicePixelRatio = 1.0;

    var tappedAudio = false;
    await tester.pumpWidget(
      wrapWithTheme(
        Scaffold(
          appBar: BibleAppBar(
            controller: controller,
            onShowSearch: () {},
            onPushManager: () {},
            onPlayAudio: () => tappedAudio = true,
          ),
        ),
        width: 320,
      ),
    );
    await tester.pump();
    expect(find.byTooltip('Listen to Chapter'), findsNothing);
    expect(tester.takeException(), isNull);

    // Supported version with audio -> headphones button shows cleanly at 320dp
    BibleAudioController.instance.setStateForTesting(
      const BibleAudioState(
        versionId: 'BSB',
        isVersionSupported: true,
        hasChapterAudio: true,
        availableNarrators: ['david', 'hays'],
      ),
    );
    await tester.pump();
    expect(find.byTooltip('Listen to Chapter'), findsOneWidget);
    await tester.tap(find.byTooltip('Listen to Chapter'));
    await tester.pump();
    expect(tappedAudio, isTrue);
    expect(tester.takeException(), isNull);

    tester.view.resetPhysicalSize();
  });
}
