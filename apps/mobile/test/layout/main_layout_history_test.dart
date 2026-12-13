import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/navigation_history_coordinator.dart';
import 'package:mobile/core/navigation/navigation_history_service.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/watch/controllers/video_queue_controller.dart';
import 'package:mobile/layout/main_layout_screen.dart';
import 'package:mocktail/mocktail.dart';

class _Auth extends Mock implements AuthService {}

void main() {
  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    testWidgets('shell tab history unwinds at ${width.toInt()}dp',
        (tester) async {
      tester.view.physicalSize = Size(width, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final history = NavigationHistoryService.instance..reset();
      final auth = _Auth();
      when(() => auth.currentUser).thenReturn(null);
      when(() => auth.isAuthenticated).thenReturn(false);
      when(() => auth.isAdmin).thenReturn(false);
      when(() => auth.sessionExpired).thenReturn(false);
      when(() => auth.addListener(any())).thenReturn(null);
      when(() => auth.removeListener(any())).thenReturn(null);
      final queue = VideoQueueController();
      final router = GoRouter(
        initialLocation: '/feed',
        observers: [ExitConfirmationObserver(history)],
        routes: [
          ShellRoute(
            observers: [ExitConfirmationObserver(history)],
            builder: (_, __, child) => MainLayoutScreen(
              authService: auth,
              videoQueueController: queue,
              child: child,
            ),
            routes: [
              for (final path in ['/feed', '/bible', '/audio'])
                GoRoute(
                    path: path,
                    builder: (_, __) => Center(child: Text('page:$path'))),
            ],
          ),
        ],
      );
      final coordinator = NavigationHistoryCoordinator(router, history);
      addTearDown(() {
        coordinator.dispose();
        router.dispose();
      });
      await tester.pumpWidget(MaterialApp.router(
        theme: ThemeData(extensions: const [AppTokens.light]),
        routerConfig: router,
      ));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Bible'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Audio'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Bible'));
      await tester.pumpAndSettle();
      expect(history.depth, 3);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text('page:/audio'), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text('page:/feed'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
