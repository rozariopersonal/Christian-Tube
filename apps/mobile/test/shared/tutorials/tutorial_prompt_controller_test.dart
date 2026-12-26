import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/shared/tutorials/tutorial_clip.dart';
import 'package:mobile/shared/tutorials/tutorial_prompt_controller.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('transitions hidden -> expanded -> mini on schedule', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final controller = TutorialPromptController(
      clip: TutorialClip.videoSearch,
      expandDelay: const Duration(milliseconds: 500),
      collapseDelay: const Duration(milliseconds: 2000),
    );
    addTearDown(controller.dispose);

    expect(controller.mode, TutorialPromptMode.hidden);
    await controller.initialize();
    expect(controller.mode, TutorialPromptMode.hidden);

    await tester.pump(const Duration(milliseconds: 500));
    expect(controller.mode, TutorialPromptMode.expanded);

    await tester.pump(const Duration(milliseconds: 2000));
    expect(controller.mode, TutorialPromptMode.mini);
  });

  testWidgets('dismiss persists across fresh controllers and cancels pending collapse',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    final first = TutorialPromptController(
      clip: TutorialClip.books,
      expandDelay: const Duration(milliseconds: 100),
      collapseDelay: const Duration(milliseconds: 2000),
    );
    addTearDown(first.dispose);

    await first.initialize();
    await tester.pump(const Duration(milliseconds: 100));
    expect(first.mode, TutorialPromptMode.expanded);

    await first.dismiss();
    expect(first.mode, TutorialPromptMode.dismissed);

    final second = TutorialPromptController(clip: TutorialClip.books);
    addTearDown(second.dispose);
    await second.initialize();
    expect(second.mode, TutorialPromptMode.dismissed);
  });

  testWidgets('markOpened collapses expanded pill to mini', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final controller = TutorialPromptController(
      clip: TutorialClip.articles,
      expandDelay: const Duration(milliseconds: 100),
      collapseDelay: const Duration(milliseconds: 5000),
    );
    addTearDown(controller.dispose);

    await controller.initialize();
    await tester.pump(const Duration(milliseconds: 100));
    expect(controller.mode, TutorialPromptMode.expanded);

    controller.markOpened();
    expect(controller.mode, TutorialPromptMode.mini);
  });

  testWidgets('dispose cancels pending timers cleanly before expiry', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final controller = TutorialPromptController(
      clip: TutorialClip.bibleReader,
      expandDelay: const Duration(milliseconds: 500),
      collapseDelay: const Duration(milliseconds: 5000),
    );

    await controller.initialize();
    controller.dispose();
    await tester.pump(const Duration(seconds: 10));
    expect(controller.mode, TutorialPromptMode.hidden);
  });
}
