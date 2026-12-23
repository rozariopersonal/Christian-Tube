import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/core/utils/app_version.dart';
import 'package:mobile/features/whats_new/models/whats_new_models.dart';
import 'package:mobile/features/whats_new/services/whats_new_range.dart';
import 'package:mobile/features/whats_new/services/whats_new_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

WhatsNewRelease release(String version, List<String> ids, {bool show = true}) =>
    WhatsNewRelease(
      version: version,
      showOnUpdate: show,
      items: [
        for (final id in ids)
          WhatsNewItem(
            id: id,
            badge: WhatsNewBadge.improved,
            title: id,
            summary: '',
            detail: '',
          ),
      ],
    );

void main() {
  test('compares numeric versions, prereleases and build metadata', () {
    int compare(String a, String b) =>
        AppVersion.parse(a)!.compareTo(AppVersion.parse(b)!);
    expect(compare('v2.10.0+10', '2.9.9'), 1);
    expect(compare('2.4.9', '2.4.9-beta.2'), 1);
    expect(compare('2.4.9-alpha-10', '2.4.9-alpha-2'), 1);
    expect(compare('2.4.9-alpha.1', '2.4.9-beta.1'), -1);
    expect(compare('2.4.9-1', '2.4.9-alpha'), -1);
    expect(compare('2.4.9-alpha', '2.4.9-1'), 1);
    expect(compare('2.4.9-beta', '2.4.9-beta.1'), -1);
    expect(compare('2.4.9-beta.01', '2.4.9-beta.1'), 0);
    expect(compare('2.4.9+10', 'v2.4.9+11'), 0);
    expect(AppVersion.parse('unknown'), isNull);
    expect(AppVersion.parse('2.4.9-beta..1'), isNull);
  });

  test(
      'includes skipped releases, excludes old and future notes and deduplicates',
      () {
    final result = whatsNewRange([
      release('2.4.7', ['old']),
      release('2.4.8', ['shared', 'earlier']),
      release('2.4.9', ['shared', 'latest']),
      release('2.5.0', ['future']),
      release('2.4.6', ['hidden'], show: false),
    ], previousVersion: '2.4.7', currentVersion: 'v2.4.9+42');
    expect(result!.previousVersion, '2.4.7');
    expect(
        result.items.map((item) => item.id), ['shared', 'latest', 'earlier']);
    expect(
        whatsNewRange([
          release('2.4.9', ['x'])
        ], previousVersion: '2.4.9', currentVersion: '2.4.8'),
        isNull);
    expect(
        whatsNewRange([
          release('2.4.9', ['x'], show: false)
        ], previousVersion: '2.4.8', currentVersion: '2.4.9'),
        isNull);
    expect(whatsNewRange([], previousVersion: 'bad', currentVersion: '2.4.9'),
        isNull);
  });

  test(
      'uses bundled history offline and never substitutes an unrelated release',
      () async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final payload = jsonEncode({
      'releases': [
        {
          'version': '2.4.9',
          'showOnUpdate': true,
          'items': [
            {'id': 'new', 'badge': 'new', 'title': 'New feature'}
          ]
        }
      ]
    });
    final service = WhatsNewService(
      prefs,
      loadBundled: () async => payload,
      client: MockClient(
          (_) async => throw StateError('Unexpected network request')),
    );
    expect(
        (await service.fetchUpdates(
                previousVersion: '2.4.8', currentVersion: '2.4.9'))!
            .items
            .single
            .id,
        'new');
    expect(await service.fetchRelease(version: '2.4.8'), isNull);
    expect((await service.fetchRelease(version: 'v2.4.9'))!.version, '2.4.9');
  });

  test('falls back to cached data when bundled and remote data are unavailable',
      () async {
    SharedPreferences.setMockInitialValues({
      'whats_new_cached_json':
          '{"releases":[{"version":"2.4.9","showOnUpdate":true,"items":[]}]}',
    });
    final service = WhatsNewService(
      await SharedPreferences.getInstance(),
      loadBundled: () async => 'invalid',
      client: MockClient((_) async => http.Response('offline', 500)),
    );
    expect((await service.fetchRelease(version: '2.4.9'))!.version, '2.4.9');
  });
}
