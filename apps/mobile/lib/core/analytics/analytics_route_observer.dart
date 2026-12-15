import 'package:flutter/foundation.dart';
import 'package:go_router/go_router.dart';
import 'analytics_service.dart';

/// Listens to `GoRouter` route changes and forwards them to [AnalyticsService].
class AnalyticsRouteObserver {
  final GoRouter router;
  final AnalyticsService _analytics;
  VoidCallback? _listener;

  AnalyticsRouteObserver(this.router, {AnalyticsService? analytics})
      : _analytics = analytics ?? AnalyticsService.instance;

  void attach() {
    if (_listener != null) return;
    _onRouteChanged();
    _listener = _onRouteChanged;
    router.routerDelegate.addListener(_listener!);
  }

  void _onRouteChanged() {
    final route = router.routerDelegate.currentConfiguration.uri.toString();
    if (route.isNotEmpty) {
      _analytics.onRouteChanged(route);
    }
  }

  void dispose() {
    if (_listener != null) {
      router.routerDelegate.removeListener(_listener!);
      _listener = null;
    }
  }
}
