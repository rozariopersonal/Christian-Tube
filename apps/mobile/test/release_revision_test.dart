import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:mobile/core/api/release_assets.dart';
import 'package:mobile/core/api/release_revision.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Returns a canned manifest per host so tests can model a stale CDN and a
/// fresh source repository (or a source outage with a healthy CDN fallback).
class _ManifestClient extends http.BaseClient {
  _ManifestClient(this.bodies);

  final Map<String, String> bodies;
  final List<Uri> requested = [];

  @override
  Future<http.Response> get(Uri url, {Map<String, String>? headers}) async {
    requested.add(url);
    final body = bodies[url.host];
    if (body == null) {
      return http.Response('not found', 404);
    }
    return http.Response(
      body,
      200,
      headers: const {'content-type': 'application/json'},
    );
  }

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) {
    throw UnimplementedError('Manifest tests only exercise get().');
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    ReleaseAssets.revision = '';
    ReleaseRevision.reset();
  });

  tearDown(() {
    ReleaseRevision.reset();
    ReleaseAssets.revision = '';
  });

  test('uses fresh raw GitHub revision when jsDelivr manifest is stale',
      () async {
    final client = _ManifestClient({
      'cdn.jsdelivr.net': jsonEncode({'revision': '1795497486'}),
      'raw.githubusercontent.com': jsonEncode({'revision': '1796050096'}),
    });
    ReleaseRevision.httpClientOverride = client;

    await ReleaseRevision.load();

    expect(client.requested.first.host, 'raw.githubusercontent.com');
    expect(client.requested.first.query, isEmpty,
        reason: 'manifest fetch must strip the ?rv= cache-bust query');
    expect(ReleaseAssets.revision, '1796050096');

    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('release_asset_revision'), '1796050096');
  });

  test('falls back to jsDelivr when raw GitHub is unavailable', () async {
    final client = _ManifestClient({
      'cdn.jsdelivr.net': jsonEncode({'revision': 'cdn-fallback'}),
    });
    ReleaseRevision.httpClientOverride = client;

    await ReleaseRevision.load();

    expect(client.requested.map((u) => u.host), [
      'raw.githubusercontent.com',
      'cdn.jsdelivr.net',
    ]);
    expect(ReleaseAssets.revision, 'cdn-fallback');
  });

  test('loadCached seeds revision from SharedPreferences without network I/O',
      () async {
    SharedPreferences.setMockInitialValues({
      'release_asset_revision': 'cached-rev-42',
    });
    final client = _ManifestClient({});
    ReleaseRevision.httpClientOverride = client;

    await ReleaseRevision.loadCached();

    expect(ReleaseAssets.revision, 'cached-rev-42');
    expect(client.requested, isEmpty);
  });
}
