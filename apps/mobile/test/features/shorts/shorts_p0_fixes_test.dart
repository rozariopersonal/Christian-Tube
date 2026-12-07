import 'package:mobile/core/models/local_short_item.dart';
import 'package:mobile/core/models/short.dart';
import 'package:mobile/core/services/bottom_bar_visibility_service.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/shorts/widgets/fullscreen_shorts_player.dart';
import 'package:mobile/features/shorts/widgets/my_creations_grid.dart';
import 'package:mobile/features/shorts/widgets/short_player_overlay.dart';
import 'package:mobile/features/shorts/widgets/shorts_tab_chip.dart';
import 'package:mobile/shared/adapters/web_note_data_adapter.dart';
import 'package:mobile/shared/services/note_service.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

Widget _wrapWithTheme(Widget child, {AppTokens tokens = AppTokens.light}) {
  return MaterialApp(
    theme: ThemeData(
      brightness: tokens.isDark ? Brightness.dark : Brightness.light,
      extensions: [tokens],
    ),
    home: Scaffold(body: child),
  );
}

LocalShortItem _makeLocalItem({
  required String id,
  required String title,
  ShortCreationStatus status = ShortCreationStatus.readyLocal,
}) {
  return LocalShortItem(
    id: id,
    sourceVideoId: 'src_$id',
    sourceVideoTitle: 'Source $title',
    title: title,
    creatorName: 'Creator',
    creatorEmail: 'creator@example.com',
    clipStartTime: 0,
    clipEndTime: 30,
    duration: 30,
    status: status,
    createdAt: DateTime(2026, 1, 1),
  );
}

Short _makeShort({String id = 'short_1', String title = 'Test Short'}) {
  return Short(
    id: id,
    title: title,
    videoUrl: 'https://www.youtube.com/shorts/$id',
    thumbnailUrl: 'https://img.youtube.com/vi/$id/hqdefault.jpg',
    channelId: 'ch_1',
    channelTitle: 'Test Channel',
    publishedAt: DateTime(2026, 1, 1),
    duration: '0:30',
    durationSeconds: 30,
  );
}

void main() {
  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    NoteService.overrideAdapter = WebNoteDataAdapter();
    await NoteService.resetForTest();
  });

  tearDown(() async {
    NoteService.overrideAdapter = null;
    await NoteService.resetForTest();
  });

  group('MS-2 & MS-3: FullscreenShortsPlayer switching and visibility lifecycle', () {
    testWidgets('switches active short when initialIndex changes via didUpdateWidget',
        (tester) async {
      final items = [
        _makeLocalItem(id: 'local_0', title: 'First Short'),
        _makeLocalItem(id: 'local_1', title: 'Second Short'),
        _makeLocalItem(id: 'local_2', title: 'Third Short'),
      ];

      await tester.pumpWidget(
        _wrapWithTheme(
          FullscreenShortsPlayer(
            localItems: items,
            initialIndex: 0,
            onClose: () {},
          ),
        ),
      );
      await tester.pump();

      expect(find.text('First Short'), findsWidgets);

      // Update initialIndex in place (same widget identity, simulates picking from search)
      await tester.pumpWidget(
        _wrapWithTheme(
          FullscreenShortsPlayer(
            localItems: items,
            initialIndex: 2,
            onClose: () {},
          ),
        ),
      );
      await tester.pump();
      await tester.pump();

      expect(find.text('Third Short'), findsWidgets);

      // Unmount cleanly so timers & static refcount reset
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    });

    testWidgets('switches active short when target short ID at initialIndex changes',
        (tester) async {
      final initialItems = [
        _makeLocalItem(id: 'local_a', title: 'Alpha Short'),
        _makeLocalItem(id: 'local_b', title: 'Beta Short'),
      ];
      final updatedItems = [
        _makeLocalItem(id: 'local_z', title: 'Inserted Search Short'),
        ...initialItems,
      ];

      await tester.pumpWidget(
        _wrapWithTheme(
          FullscreenShortsPlayer(
            localItems: initialItems,
            initialIndex: 0,
            onClose: () {},
          ),
        ),
      );
      await tester.pump();

      expect(find.text('Alpha Short'), findsWidgets);

      // Same initialIndex (0), but a newly inserted short now occupies index 0
      await tester.pumpWidget(
        _wrapWithTheme(
          FullscreenShortsPlayer(
            localItems: updatedItems,
            initialIndex: 0,
            onClose: () {},
          ),
        ),
      );
      await tester.pump();
      await tester.pump();

      expect(find.text('Inserted Search Short'), findsWidgets);

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    });

    testWidgets(
        'does not switch away from current short when list refreshes with same targetVersion',
        (tester) async {
      final initialItems = [
        _makeLocalItem(id: 'local_a', title: 'Alpha Short'),
        _makeLocalItem(id: 'local_b', title: 'Beta Short'),
      ];

      await tester.pumpWidget(
        _wrapWithTheme(
          FullscreenShortsPlayer(
            localItems: initialItems,
            initialIndex: 0,
            targetVersion: 1,
            onClose: () {},
          ),
        ),
      );
      await tester.pump();

      // Swipe to Beta Short (page 1)
      await tester.drag(find.byType(PageView), const Offset(0, -600));
      await tester.pumpAndSettle();
      expect(find.text('Beta Short'), findsWidgets);

      // Background refresh replaces index 0 and drops Beta Short from the feed,
      // while targetVersion stays at 1 (no explicit user navigation).
      final refreshedItems = [
        _makeLocalItem(id: 'local_z', title: 'Refreshed First Short'),
        _makeLocalItem(id: 'local_c', title: 'Gamma Short'),
      ];

      await tester.pumpWidget(
        _wrapWithTheme(
          FullscreenShortsPlayer(
            localItems: refreshedItems,
            initialIndex: 0,
            targetVersion: 1,
            onClose: () {},
          ),
        ),
      );
      await tester.pump();
      await tester.pump();

      // Still playing Beta Short; did not jump back to initialIndex 0 or swap to Gamma Short
      expect(find.text('Beta Short'), findsWidgets);
      expect(find.text('Refreshed First Short'), findsNothing);

      // Swipe to newly appended items (page 2: Refreshed First Short, page 3: Gamma Short)
      await tester.drag(find.byType(PageView), const Offset(0, -600));
      await tester.pumpAndSettle();
      expect(find.text('Refreshed First Short'), findsWidgets);

      await tester.drag(find.byType(PageView), const Offset(0, -600));
      await tester.pumpAndSettle();
      expect(find.text('Gamma Short'), findsWidgets);

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    });

    testWidgets(
        'switches active short when targetVersion increments even at same initialIndex',
        (tester) async {
      final initialItems = [
        _makeLocalItem(id: 'local_a', title: 'Alpha Short'),
        _makeLocalItem(id: 'local_b', title: 'Beta Short'),
      ];
      final updatedItems = [
        _makeLocalItem(id: 'local_z', title: 'Search Selected Short'),
        ...initialItems,
      ];

      await tester.pumpWidget(
        _wrapWithTheme(
          FullscreenShortsPlayer(
            localItems: initialItems,
            initialIndex: 0,
            targetVersion: 1,
            onClose: () {},
          ),
        ),
      );
      await tester.pump();
      expect(find.text('Alpha Short'), findsWidgets);

      await tester.pumpWidget(
        _wrapWithTheme(
          FullscreenShortsPlayer(
            localItems: updatedItems,
            initialIndex: 0,
            targetVersion: 2,
            isVisible: false,
            onClose: () {},
          ),
        ),
      );
      await tester.pump();
      await tester.pump();

      expect(find.text('Search Selected Short'), findsWidgets);

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    });

    test('mergeListById preserves existing order and appends new shorts', () {
      final s1 = _makeShort(id: 's1', title: 'One');
      final s2 = _makeShort(id: 's2', title: 'Two');
      final s2Updated = _makeShort(id: 's2', title: 'Two Updated');
      final s3 = _makeShort(id: 's3', title: 'Three');

      expect(
        FullscreenShortsPlayer.mergeListById<Short>(null, [s1], (s) => s.id)
            ?.map((s) => s.id),
        ['s1'],
      );
      expect(
        FullscreenShortsPlayer.mergeListById<Short>([s1], null, (s) => s.id)
            ?.map((s) => s.id),
        ['s1'],
      );

      final merged = FullscreenShortsPlayer.mergeListById<Short>(
        [s1, s2],
        [s3, s2Updated],
        (s) => s.id,
      )!;
      expect(merged.map((s) => s.id), ['s1', 's2', 's3']);
      expect(merged[1].title, 'Two Updated');
    });

    testWidgets(
        'BottomBarVisibilityService.isShortPlaying tracks active player count without leaking on dispose',
        (tester) async {
      BottomBarVisibilityService.instance.setShortPlaying(false);
      final items = [_makeLocalItem(id: 'local_1', title: 'One')];

      await tester.pumpWidget(
        _wrapWithTheme(
          FullscreenShortsPlayer(
            key: const ValueKey('p1'),
            localItems: items,
            initialIndex: 0,
            onClose: () {},
          ),
        ),
      );
      await tester.pump();
      expect(BottomBarVisibilityService.instance.isShortPlaying, isTrue);

      // Mount two overlapping players (simulating AnimatedSwitcher transition)
      await tester.pumpWidget(
        _wrapWithTheme(
          Stack(
            children: [
              FullscreenShortsPlayer(
                key: const ValueKey('p1'),
                localItems: items,
                initialIndex: 0,
                onClose: () {},
              ),
              FullscreenShortsPlayer(
                key: const ValueKey('p2'),
                localItems: items,
                initialIndex: 0,
                onClose: () {},
              ),
            ],
          ),
        ),
      );
      await tester.pump();
      expect(BottomBarVisibilityService.instance.isShortPlaying, isTrue);

      // Dispose one while the other remains mounted: should NOT flash false
      await tester.pumpWidget(
        _wrapWithTheme(
          FullscreenShortsPlayer(
            key: const ValueKey('p2'),
            localItems: items,
            initialIndex: 0,
            onClose: () {},
          ),
        ),
      );
      await tester.pump();
      expect(BottomBarVisibilityService.instance.isShortPlaying, isTrue);

      // Dispose the last player: must reset to false
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      expect(BottomBarVisibilityService.instance.isShortPlaying, isFalse);
    });
  });

  group('MS-4: Badge & chip contrast in Light and Dark themes', () {
    testWidgets(
        'CreationGridBadge and CreationStatusChip use scrim background with onScrim text in light mode',
        (tester) async {
      final item = _makeLocalItem(
        id: 'badge_1',
        title: 'Badge Item',
        status: ShortCreationStatus.failed,
      );

      await tester.pumpWidget(
        _wrapWithTheme(
          Column(
            children: [
              CreationGridBadge(item: item),
              CreationStatusChip(item: item, onRetry: () {}),
            ],
          ),
          tokens: AppTokens.light,
        ),
      );

      final gridBadgeContainer = tester.widget<Container>(
        find.descendant(
          of: find.byType(CreationGridBadge),
          matching: find.byType(Container),
        ),
      );
      final gridDec = gridBadgeContainer.decoration as BoxDecoration;
      expect(gridDec.color, AppTokens.light.scrim.withValues(alpha: 0.72));

      final gridText = tester.widget<Text>(
        find.descendant(
          of: find.byType(CreationGridBadge),
          matching: find.text(item.statusLabel),
        ),
      );
      expect(gridText.style?.color, AppTokens.light.onScrim);

      final statusChipContainer = tester.widget<Container>(
        find.descendant(
          of: find.byType(CreationStatusChip),
          matching: find.byType(Container),
        ),
      );
      final chipDec = statusChipContainer.decoration as BoxDecoration;
      expect(chipDec.color, AppTokens.light.scrim.withValues(alpha: 0.72));

      final chipText = tester.widget<Text>(
        find.descendant(
          of: find.byType(CreationStatusChip),
          matching: find.text(item.statusLabel),
        ),
      );
      expect(chipText.style?.color, AppTokens.light.onScrim);
    });

    testWidgets(
        'ShortsTabChip selected badge uses contrasting accent text on onAccent pill',
        (tester) async {
      await tester.pumpWidget(
        _wrapWithTheme(
          Column(
            children: [
              ShortsTabChip(
                label: 'Active Selected',
                isSelected: true,
                activeJobs: 2,
                onTap: () {},
              ),
              ShortsTabChip(
                label: 'Count Selected',
                isSelected: true,
                count: 5,
                onTap: () {},
              ),
              ShortsTabChip(
                label: 'Count Unselected',
                isSelected: false,
                count: 7,
                onTap: () {},
              ),
            ],
          ),
          tokens: AppTokens.light,
        ),
      );

      final activeJobsText = tester.widget<Text>(find.text('2'));
      expect(activeJobsText.style?.color, AppTokens.light.accent);

      final selectedCountText = tester.widget<Text>(find.text('5'));
      expect(selectedCountText.style?.color, AppTokens.light.accent);

      final unselectedCountText = tester.widget<Text>(find.text('7'));
      expect(unselectedCountText.style?.color, isNot(AppTokens.light.accent));
    });
  });

  group('MS-5: ShortPlayerOverlay short landscape viewport safety', () {
    testWidgets(
        'hides vertical position rail and does not crash in short landscape viewport',
        (tester) async {
      final short = _makeShort();

      await tester.pumpWidget(
        _wrapWithTheme(
          SizedBox(
            width: 640,
            height: 280,
            child: ShortPlayerOverlay(
              isNonPlayableLocalShort: false,
              showPlayPauseOverlay: false,
              playPauseOverlayPlaying: true,
              onScreenTap: () {},
              areControlsVisible: true,
              short: short,
              onShare: () {},
              isScrubbing: false,
              currentPosition: 5,
              totalDuration: 30,
              onStopAllPlatformShorts: () {},
              onPushRoute: (_) {},
              onShowDetailsSheet: () {},
              onPanStart: (_) {},
              onPanUpdate: (_) {},
              onPanEnd: (_) {},
              verticalRailHeightFactor: 0.5,
            ),
          ),
        ),
      );
      await tester.pump();

      expect(tester.takeException(), isNull);
      expect(find.byType(FractionallySizedBox), findsNothing);
    });

    testWidgets('shows vertical position rail in tall portrait viewport',
        (tester) async {
      final short = _makeShort();

      await tester.pumpWidget(
        _wrapWithTheme(
          SizedBox(
            width: 390,
            height: 844,
            child: ShortPlayerOverlay(
              isNonPlayableLocalShort: false,
              showPlayPauseOverlay: false,
              playPauseOverlayPlaying: true,
              onScreenTap: () {},
              areControlsVisible: true,
              short: short,
              onShare: () {},
              isScrubbing: false,
              currentPosition: 5,
              totalDuration: 30,
              onStopAllPlatformShorts: () {},
              onPushRoute: (_) {},
              onShowDetailsSheet: () {},
              onPanStart: (_) {},
              onPanUpdate: (_) {},
              onPanEnd: (_) {},
              verticalRailHeightFactor: 0.5,
            ),
          ),
        ),
      );
      await tester.pump();

      expect(tester.takeException(), isNull);
      expect(find.byType(FractionallySizedBox), findsOneWidget);
    });
  });
}
