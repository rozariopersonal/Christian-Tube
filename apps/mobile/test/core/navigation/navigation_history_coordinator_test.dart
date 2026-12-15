import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/layout/shell_back_handler.dart';
import 'package:mobile/core/navigation/navigation_history_coordinator.dart';
import 'package:mobile/core/navigation/navigation_history_service.dart';
import 'package:mobile/core/services/bottom_bar_visibility_service.dart';

void main() {
  final history = NavigationHistoryService.instance;
  setUp(() {
    history.reset();
    ShellBackHandler.resetInterceptors();
  });
  tearDown(() {
    BottomBarVisibilityService.instance.setShortPlaying(false);
    ShellBackHandler.resetInterceptors();
  });

  Future<GoRouter> pumpRouter(
    WidgetTester tester, {
    String initial = '/feed',
  }) async {
    final router = GoRouter(
      initialLocation: initial,
      observers: [ExitConfirmationObserver(history)],
      routes: [
        ShellRoute(
          observers: [ExitConfirmationObserver(history)],
          builder: (context, state, child) => ShellBackHandler(
            path: state.uri.path,
            child: Scaffold(body: child),
          ),
          routes: [
            for (final path in [
              '/feed',
              '/bible',
              '/audio',
              '/shorts',
              '/profile',
            ])
              GoRoute(path: path, builder: (_, __) => Text(path)),
          ],
        ),
      ],
    );
    final coordinator = NavigationHistoryCoordinator(router, history);
    addTearDown(() {
      coordinator.dispose();
      router.dispose();
    });
    await tester.pumpWidget(MaterialApp.router(routerConfig: router));
    await tester.pumpAndSettle();
    return router;
  }

  testWidgets(
    'tracks go transitions and leaves pushed roots out of tab history',
    (tester) async {
      final router = await pumpRouter(tester);
      router.go('/bible');
      await tester.pumpAndSettle();
      router.go('/audio');
      await tester.pumpAndSettle();
      router.go('/bible');
      await tester.pumpAndSettle();
      router.push('/profile');
      await tester.pumpAndSettle();
      expect(history.currentTab, '/bible');
      expect(history.depth, 3);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text('/bible'), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text('/audio'), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text('/feed'), findsOneWidget);
    },
  );

  testWidgets('a non-feed initial tab returns to feed before exit', (
    tester,
  ) async {
    history.setInitialTab('/bible');
    await pumpRouter(tester, initial: '/bible');
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('/feed'), findsOneWidget);
    expect(history.currentTab, '/feed');
  });

  testWidgets('a pushed page clears a pending exit confirmation', (
    tester,
  ) async {
    final router = await pumpRouter(tester);
    expect(history.shouldExitOnDoubleBack(), isFalse);
    router.push('/profile');
    await tester.pumpAndSettle();
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(history.shouldExitOnDoubleBack(), isFalse);
  });

  testWidgets('a dialog clears a pending exit confirmation', (tester) async {
    await pumpRouter(tester);
    expect(history.shouldExitOnDoubleBack(), isFalse);
    final context = tester.element(find.text('/feed'));
    showDialog<void>(
      context: context,
      builder: (_) => const AlertDialog(content: Text('dialog')),
    );
    await tester.pumpAndSettle();
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('/feed'), findsOneWidget);
    expect(history.shouldExitOnDoubleBack(), isFalse);
  });

  test('route removal and replacement clear exit confirmation', () {
    final observer = ExitConfirmationObserver(history);
    final route = MaterialPageRoute<void>(builder: (_) => const SizedBox());
    expect(history.shouldExitOnDoubleBack(), isFalse);
    observer.didRemove(route, null);
    expect(history.shouldExitOnDoubleBack(), isFalse);
    observer.didReplace(oldRoute: route);
    expect(history.shouldExitOnDoubleBack(), isFalse);
    route.dispose();
  });

  testWidgets('a dialog is dismissed before the active short is collapsed', (
    tester,
  ) async {
    await pumpRouter(tester, initial: '/shorts');
    final service = BottomBarVisibilityService.instance;
    var resets = 0;
    final subscription = service.onShortsResetRequested.listen((_) => resets++);
    addTearDown(subscription.cancel);
    service.setShortPlaying(true);
    showDialog<void>(
      context: tester.element(find.text('/shorts')),
      builder: (_) => const AlertDialog(content: Text('dialog')),
    );
    await tester.pumpAndSettle();
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('dialog'), findsNothing);
    expect(find.text('/shorts'), findsOneWidget);
    expect(resets, 0);
    await tester.binding.handlePopRoute();
    await tester.pump();
    expect(resets, 1);
  });

  testWidgets('playing shorts collapse before leaving the shorts tab', (
    tester,
  ) async {
    await pumpRouter(tester, initial: '/shorts');
    var resets = 0;
    final service = BottomBarVisibilityService.instance;
    final subscription = service.onShortsResetRequested.listen((_) => resets++);
    addTearDown(subscription.cancel);
    service.setShortPlaying(true);
    await tester.binding.handlePopRoute();
    await tester.pump();
    expect(resets, 1);
    expect(find.text('/shorts'), findsOneWidget);
    service.setShortPlaying(false);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('/feed'), findsOneWidget);
  });
}
