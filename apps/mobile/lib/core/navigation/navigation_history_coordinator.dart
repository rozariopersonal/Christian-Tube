import 'package:flutter/widgets.dart';
import 'package:go_router/go_router.dart';

import '../layout/adaptivity.dart';
import 'navigation_history_service.dart';

/// Synchronizes committed router transitions with root-tab history.
class NavigationHistoryCoordinator {
  NavigationHistoryCoordinator(this.router, this.history) {
    router.routerDelegate.addListener(_onRouteChanged);
    _onRouteChanged();
  }

  final GoRouter router;
  final NavigationHistoryService history;
  RouteMatchList? _lastConfiguration;

  void _onRouteChanged() {
    final configuration = router.routerDelegate.currentConfiguration;
    if (configuration == _lastConfiguration) return;
    _lastConfiguration = configuration;
    history.cancelExitConfirmation();
    if (!_hasPushedRoute(configuration.matches) &&
        kRootTabs.contains(configuration.uri.path)) {
      history.recordTab(configuration.uri.path);
    }
  }

  bool _hasPushedRoute(List<RouteMatchBase> matches) => matches.any(
    (match) =>
        match is ImperativeRouteMatch ||
        (match is ShellRouteMatch && _hasPushedRoute(match.matches)),
  );

  void dispose() => router.routerDelegate.removeListener(_onRouteChanged);
}

/// Invalidates exit confirmation when a navigator opens or closes a route,
/// including dialogs and sheets that do not change GoRouter's configuration.
class ExitConfirmationObserver extends NavigatorObserver {
  ExitConfirmationObserver(this.history);

  final NavigationHistoryService history;

  @override
  void didPush(Route<dynamic> route, Route<dynamic>? previousRoute) =>
      history.cancelExitConfirmation();

  @override
  void didPop(Route<dynamic> route, Route<dynamic>? previousRoute) =>
      history.cancelExitConfirmation();

  @override
  void didRemove(Route<dynamic> route, Route<dynamic>? previousRoute) =>
      history.cancelExitConfirmation();

  @override
  void didReplace({Route<dynamic>? newRoute, Route<dynamic>? oldRoute}) =>
      history.cancelExitConfirmation();
}
