import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/config/app_config.dart';
import 'package:mobile/core/layout/content_width.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/shared/tutorials/pop_up_help_fab.dart';
import 'package:mobile/shared/tutorials/tutorial_clip.dart';
import 'package:mobile/shared/tutorials/tutorial_prompt_controller.dart';
import 'package:mobile/shared/tutorials/tutorial_sheet.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _TestBundle extends CachingAssetBundle {
  _TestBundle({this.fail = false, Completer<void>? gate}) : _gate = gate;

  final bool fail;
  final Completer<void>? _gate;

  @override
  Future<ByteData> load(String key) =>
      Future.error(UnsupportedError('Unexpected binary load: $key'));

  @override
  Future<String> loadString(String key, {bool cache = true}) async {
    if (_gate != null) await _gate.future;
    if (fail) throw FlutterError('Simulated asset failure');
    return '/* $key */';
  }
}

void main() {
  setUp(() => AppConfig.channel = 'beta');
  tearDown(() => AppConfig.channel = 'prod');

  testWidgets('production channel hides contextual tutorial help',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    AppConfig.channel = 'prod';
    final controller = TutorialPromptController(
      clip: TutorialClip.bibleReader,
      expandDelay: const Duration(milliseconds: 10),
      collapseDelay: const Duration(milliseconds: 10),
    );
    addTearDown(controller.dispose);

    await controller.initialize();
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(extensions: const [AppTokens.dark]),
        home: Scaffold(
          body: const SizedBox.expand(),
          floatingActionButton: PopUpHelpFab(controller: controller),
        ),
      ),
    );
    await tester.pump(const Duration(milliseconds: 20));

    expect(find.byKey(const Key('pop_up_help_fab_pill')), findsNothing);
    expect(find.byKey(const Key('pop_up_help_fab_mini')), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('PopUpHelpFab renders without overflow at 320, 600, 840, 1400 widths',
      (tester) async {
    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      for (final tokens in [AppTokens.light, AppTokens.dark]) {
        SharedPreferences.setMockInitialValues({});
        final controller = TutorialPromptController(
          clip: TutorialClip.bibleReader,
          expandDelay: const Duration(milliseconds: 50),
          collapseDelay: const Duration(milliseconds: 5000),
        );

        await tester.binding.setSurfaceSize(Size(width, 800));
        await tester.pumpWidget(
          MaterialApp(
            theme: ThemeData(
              colorScheme: ColorScheme.fromSeed(
                seedColor: tokens.accent,
                brightness: tokens.isDark ? Brightness.dark : Brightness.light,
              ),
              extensions: [tokens],
            ),
            home: Scaffold(
              body: const SizedBox.expand(),
              floatingActionButton: PopUpHelpFab(
                key: UniqueKey(),
                controller: controller,
                onOpen: () {},
              ),
            ),
          ),
        );

        await controller.initialize();
        await tester.pump(const Duration(milliseconds: 60));
        await tester.pumpAndSettle();

        expect(find.byKey(const Key('pop_up_help_fab_pill')), findsOneWidget);
        expect(tester.takeException(), isNull);

        controller.markOpened();
        await tester.pumpAndSettle();
        expect(find.byKey(const Key('pop_up_help_fab_mini')), findsOneWidget);
        expect(tester.takeException(), isNull);

        controller.dispose();
        await tester.pumpWidget(const SizedBox.shrink());
      }
    }
  });

  testWidgets('PopUpHelpFab dismisses on close icon tap and triggers open on label tap',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    var opened = false;
    final controller = TutorialPromptController(
      clip: TutorialClip.videoSearch,
      expandDelay: const Duration(milliseconds: 20),
      collapseDelay: const Duration(milliseconds: 5000),
    );
    addTearDown(controller.dispose);

    await tester.binding.setSurfaceSize(const Size(390, 844));
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(extensions: const [AppTokens.light]),
        home: Scaffold(
          body: const SizedBox.expand(),
          floatingActionButton: PopUpHelpFab(
            controller: controller,
            onOpen: () => opened = true,
          ),
        ),
      ),
    );

    await controller.initialize();
    await tester.pump(const Duration(milliseconds: 30));

    await tester.tap(find.text(TutorialClip.videoSearch.fabLabel));
    expect(opened, isTrue);

    await tester.tap(find.byKey(const Key('pop_up_help_fab_dismiss')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('pop_up_help_fab_pill')), findsNothing);
    expect(controller.mode, TutorialPromptMode.dismissed);
  });

  testWidgets('showTutorialSheet enforces kSheetMaxWidth and handles loading, error, and close',
      (tester) async {
    await tester.binding.setSurfaceSize(const Size(1200, 900));
    final gate = Completer<void>();

    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(extensions: const [AppTokens.dark]),
        home: Scaffold(
          body: Builder(
            builder: (context) => ElevatedButton(
              onPressed: () => showTutorialSheet(
                context,
                clip: TutorialClip.books,
                bundle: _TestBundle(gate: gate),
                webViewBuilder: (ctx, html, onClose) => Column(
                  children: [
                    Text('HTML:${html.contains('books')}'),
                    TextButton(onPressed: onClose, child: const Text('Done')),
                  ],
                ),
              ),
              child: const Text('Open Sheet'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Open Sheet'));
    await tester.pump();

    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    final constrained = tester.widget<ConstrainedBox>(
      find.descendant(
        of: find.byType(Align),
        matching: find.byType(ConstrainedBox),
      ).first,
    );
    expect(constrained.constraints.maxWidth, kSheetMaxWidth);

    gate.complete();
    await tester.pumpAndSettle();

    expect(find.text('HTML:true'), findsOneWidget);
    await tester.tap(find.text('Done'));
    await tester.pumpAndSettle();
    expect(find.text('HTML:true'), findsNothing);
  });

  testWidgets('TutorialSheetBody renders error fallback when assets fail to load',
      (tester) async {
    var closed = false;
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(extensions: const [AppTokens.light]),
        home: Scaffold(
          body: TutorialSheetBody(
            clip: TutorialClip.articles,
            themeKey: 'light',
            bundle: _TestBundle(fail: true),
            onClose: () => closed = true,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Could not load tutorial.'), findsOneWidget);
    await tester.tap(find.text('Close'));
    expect(closed, isTrue);
  });
}
