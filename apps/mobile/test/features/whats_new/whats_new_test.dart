import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/whats_new/models/whats_new_models.dart';
import 'package:mobile/features/whats_new/screens/whats_new_screen.dart';
import 'package:mobile/features/whats_new/services/whats_new_preferences.dart';
import 'package:mobile/features/whats_new/services/whats_new_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  group('WhatsNewRelease', () {
    test('parses all items and sorts by priority (new, critical_fix, fix, improved)', () {
      final release = WhatsNewRelease.fromJson({
        'version': '2.4.0',
        'showOnUpdate': true,
        'items': [
          {'id': 'imp', 'badge': 'improved', 'title': 'Imp', 'summary': 'S', 'detail': 'D'},
          {'id': 'fix', 'badge': 'fix', 'title': 'Fix', 'summary': 'S', 'detail': 'D'},
          {'id': 'crit', 'badge': 'critical_fix', 'title': 'Crit', 'summary': 'S', 'detail': 'D'},
          {'id': 'new1', 'badge': 'new', 'important': true, 'title': 'New 1', 'summary': 'S', 'detail': 'D'},
          {'id': 'new2', 'badge': 'new', 'title': 'New 2', 'summary': 'S', 'detail': 'D'},
        ],
      });

      expect(release.version, '2.4.0');
      expect(release.showOnUpdate, isTrue);
      expect(release.items, hasLength(5));
      expect(
        release.items.map((e) => e.id).toList(),
        ['new1', 'new2', 'crit', 'fix', 'imp'],
      );
      expect(release.items.first.important, isTrue);
      expect(release.items[2].badge.label, 'Resolved');
      expect(release.items[3].badge.label, 'Resolved');
      expect(release.items[4].badge.label, 'Improved');
    });
  });

  group('WhatsNewPreferences', () {
    test('skips fresh install and shows only on version change', () async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final wnPrefs = WhatsNewPreferences(prefs);

      expect(
        wnPrefs.shouldShowForUpdate(currentVersion: '2.4.0', showOnUpdate: true),
        isFalse,
      );

      await wnPrefs.markSeen('2.3.0');
      expect(
        wnPrefs.shouldShowForUpdate(currentVersion: '2.4.0', showOnUpdate: true),
        isTrue,
      );
      expect(
        wnPrefs.shouldShowForUpdate(currentVersion: '2.4.0', showOnUpdate: false),
        isFalse,
      );

      await wnPrefs.markSeen('2.4.0');
      expect(
        wnPrefs.shouldShowForUpdate(currentVersion: '2.4.0', showOnUpdate: true),
        isFalse,
      );
    });
  });

  group('WhatsNewService', () {
    test('fetches remote release and falls back to cache when offline', () async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final payload = jsonEncode({
        'releases': [
          {
            'version': '2.4.0',
            'showOnUpdate': true,
            'items': [
              {
                'id': 'bible',
                'badge': 'new',
                'title': 'Bible Reader',
                'summary': 'Cleaner headers.',
                'detail': 'Details here.',
              },
            ],
          },
        ],
      });

      final onlineClient = MockClient(
        (_) async => http.Response(payload, 200),
      );
      final onlineService = WhatsNewService(prefs, client: onlineClient);
      final fetched = await onlineService.fetchRelease(version: '2.4.0');
      expect(fetched, isNotNull);
      expect(fetched!.version, '2.4.0');
      expect(fetched.items.single.title, 'Bible Reader');

      // Offline fallback uses cached SharedPreferences payload
      final offlineClient = MockClient(
        (_) async => http.Response('error', 500),
      );
      final offlineService = WhatsNewService(prefs, client: offlineClient);
      final cached = await offlineService.fetchRelease(version: '2.4.0');
      expect(cached, isNotNull);
      expect(cached!.items.single.id, 'bible');
    });
  });

  group('WhatsNewScreen', () {
    const sampleRelease = WhatsNewRelease(
      version: '2.4.0',
      showOnUpdate: true,
      items: [
        WhatsNewItem(
          id: 'bible',
          badge: WhatsNewBadge.newFeature,
          important: true,
          title: 'Refreshed Bible Reader',
          summary: 'Cleaner chapter headers and smoother scrolling.',
          detail: 'Chapters now open with a **YouVersion-style header**.',
          action: WhatsNewAction(label: 'Open Bible Reader', route: '/bible'),
        ),
        WhatsNewItem(
          id: 'offline',
          badge: WhatsNewBadge.criticalFix,
          title: 'Offline Bible Startup',
          summary: 'Resolved a startup issue when offline.',
          detail: 'Cached translations now load immediately.',
        ),
      ],
    );

    Widget buildApp({
      required double width,
      VoidCallback? onContinue,
      ValueChanged<WhatsNewAction>? onAction,
    }) {
      return MaterialApp(
        theme: ThemeData.light().copyWith(extensions: const [AppTokens.light]),
        home: MediaQuery(
          data: MediaQueryData(size: Size(width, 800)),
          child: WhatsNewScreen(
            release: sampleRelease,
            onContinue: onContinue ?? () {},
            onAction: onAction,
          ),
        ),
      );
    }

    testWidgets('renders without overflow at 320, 600, 840, and 1400', (tester) async {
      for (final width in [320.0, 600.0, 840.0, 1400.0]) {
        await tester.binding.setSurfaceSize(Size(width, 800));
        await tester.pumpWidget(buildApp(width: width));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        expect(find.text('Updated to v2.4.0'), findsOneWidget);
        expect(find.text('Refreshed Bible Reader'), findsOneWidget);
      }
    });

    testWidgets('single-expand accordion collapses previous card and triggers actions', (tester) async {
      await tester.binding.setSurfaceSize(const Size(390, 800));
      var continued = false;
      String? routedTo;

      await tester.pumpWidget(
        buildApp(
          width: 390,
          onContinue: () => continued = true,
          onAction: (action) => routedTo = action.route,
        ),
      );
      await tester.pumpAndSettle();

      // First card is expanded initially
      expect(find.text('Open Bible Reader →'), findsOneWidget);
      expect(find.text('Cached translations now load immediately.'), findsNothing);

      // Tap second card -> expands second, collapses first
      await tester.tap(find.text('Offline Bible Startup'));
      await tester.pumpAndSettle();
      expect(find.text('Cached translations now load immediately.'), findsOneWidget);
      expect(find.text('Open Bible Reader →'), findsNothing);

      // Re-expand first card and tap action
      await tester.tap(find.text('Refreshed Bible Reader'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Open Bible Reader →'));
      await tester.pump();
      expect(routedTo, '/bible');

      await tester.tap(find.text('Continue to App'));
      await tester.pump();
      expect(continued, isTrue);
    });
  });
}
