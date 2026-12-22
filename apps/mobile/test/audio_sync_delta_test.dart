import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/features/audio/adapters/sqlite_audio_catalog_adapter.dart';
import 'package:mobile/features/audio/services/audio_sync_manager.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

Map<String, dynamic> track(String id, String updatedAt, {String? title}) => {
      'id': id,
      'title': title ?? id,
      'seriesId': 's1',
      'durationSeconds': 60,
      'audioUrl': 'https://example.test/$id.mp3',
      'updatedAt': updatedAt,
    };

Map<String, dynamic> series(
  List<Map<String, dynamic>> tracks, {
  String id = 's1',
  String updatedAt = '2026-01-01T00:00:00.000Z',
  int? count,
}) =>
    {
      'id': id,
      'title': id,
      'description': '',
      'speaker': '',
      'category': '',
      'language': 'en',
      'trackCount': count ?? tracks.length,
      'updatedAt': updatedAt,
      'tracks': tracks,
    };

void main() {
  late Directory dir;
  late String path;
  late SqliteAudioCatalogAdapter adapter;
  late List<Uri> requests;
  late List<Map<String, dynamic>> response;
  List<Map<String, dynamic>>? fullResponse;
  late Map<String, Map<String, dynamic>> details;

  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
  });

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    dir = await Directory.systemTemp.createTemp('audio-sync-test-');
    path = dir.uri.resolve('audio.sqlite').toFilePath();
    adapter = SqliteAudioCatalogAdapter(dbPathOverride: path);
    requests = [];
    response = [];
    fullResponse = null;
    details = {};
  });

  tearDown(() async {
    final db = await openDatabase(path);
    await db.close();
    await dir.delete(recursive: true);
  });

  AudioSyncManager manager({Duration cooldown = Duration.zero}) =>
      AudioSyncManager(adapter, syncCooldown: cooldown, client: MockClient((req) async {
        requests.add(req.url);
        if (req.url.path.contains('/series/')) {
          final id = req.url.pathSegments.last;
          return details.containsKey(id)
              ? http.Response(jsonEncode({'data': details[id]}), 200)
              : http.Response('', 404);
        }
        final data = !req.url.queryParameters.containsKey('since')
            ? fullResponse ?? response
            : response;
        return http.Response(jsonEncode({'data': data}), 200);
      }));

  test('recent successful sync skips checks until forced', () async {
    response = [series([track('a', '2026-01-01T00:00:00.000Z')])];
    const cooldown = Duration(minutes: 15);
    await manager(cooldown: cooldown).syncCatalog();
    expect(requests, hasLength(1));
    await manager(cooldown: cooldown).syncCatalog();
    expect(requests, hasLength(1));
    await manager(cooldown: cooldown).syncCatalog(fullRefresh: true);
    expect(requests, hasLength(2));
  });

  test('partial and metadata-only deltas preserve other tracks', () async {
    const first = '2026-01-01T00:00:00.000Z';
    const later = '2026-01-02T00:00:00.000Z';
    response = [
      series([track('a', first), track('b', first)])
    ];
    await manager().syncCatalog();

    response = [
      series([track('a', later, title: 'edited')], count: 2)
    ];
    await manager().syncCatalog();
    var saved = (await adapter.fetchSeries('s1'))!;
    expect(saved.tracks.map((t) => t.id).toSet(), {'a', 'b'});
    expect(saved.tracks.singleWhere((t) => t.id == 'a').title, 'edited');

    response = [series([], updatedAt: '2026-01-03T00:00:00.000Z', count: 2)];
    await manager().syncCatalog();
    saved = (await adapter.fetchSeries('s1'))!;
    expect(saved.tracks.map((t) => t.id).toSet(), {'a', 'b'});
  });

  test('track timestamps advance the cursor even when the series is unchanged',
      () async {
    const first = '2026-01-01T00:00:00.000Z';
    const later = '2026-01-02T00:00:00.000Z';
    response = [
      series([track('a', first)])
    ];
    await manager().syncCatalog();
    response = [
      series([track('a', later)])
    ];
    await manager().syncCatalog();
    response = [];
    await manager().syncCatalog();
    expect(requests.last.queryParameters['since'],
        DateTime.parse(later).millisecondsSinceEpoch.toString());
  });

  test('full snapshots remove missing tracks and series', () async {
    const first = '2026-01-01T00:00:00.000Z';
    response = [
      series([track('a', first), track('b', first)]),
      series([], id: 's2', count: 0),
    ];
    await manager().syncCatalog();
    response = [
      series([track('a', first)], count: 1)
    ];
    await manager().syncCatalog(fullRefresh: true);
    final saved = (await adapter.fetchSeries('s1'))!;
    expect(saved.tracks.map((t) => t.id), ['a']);
    expect(await adapter.fetchSeries('s2'), isNull);
  });

  test('a failed write leaves the cursor at the previous successful sync',
      () async {
    const first = '2026-01-01T00:00:00.000Z';
    const later = '2026-01-02T00:00:00.000Z';
    response = [
      series([track('a', first)])
    ];
    await manager().syncCatalog();
    final db = await openDatabase(path);
    await db.execute(
        "CREATE TRIGGER fail_series BEFORE INSERT ON series WHEN new.id = 'bad' BEGIN SELECT RAISE(ABORT, 'test failure'); END");
    response = [
      series([track('a', later)], updatedAt: later),
      series([], id: 'bad', updatedAt: later, count: 0),
    ];
    await manager().syncCatalog();
    expect(await adapter.getLastSyncTimestamp(),
        DateTime.parse(first).millisecondsSinceEpoch);
    await db.execute('DROP TRIGGER fail_series');
    await manager().syncCatalog();
    expect(requests.last.queryParameters['since'],
        DateTime.parse(first).millisecondsSinceEpoch.toString());
    expect(await adapter.fetchSeries('bad'), isNotNull);
    await db.close();
  });

  test('repairs only incomplete legacy series without downloading the catalog',
      () async {
    const first = '2026-01-01T00:00:00.000Z';
    response = [
      series([track('a', first), track('b', first)])
    ];
    await manager().syncCatalog();
    final db = await openDatabase(path);
    await db.delete('tracks', where: 'id = ?', whereArgs: ['b']);
    await db.close();
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('audio_sync_cursor_v1');
    await prefs.remove('audio_sync_repair_v1');
    details['s1'] = response.single;
    response = [];
    await manager().syncCatalog();
    expect(requests.any((uri) => uri.path.endsWith('/series/s1')), isTrue);
    expect((await adapter.fetchSeries('s1'))!.tracks.length, 2);
    response = [];
    await manager().syncCatalog();
    expect(requests.last.queryParameters.containsKey('since'), isTrue);
  });

  test('fetches a complete series only when a delta implies a removal',
      () async {
    const first = '2026-01-01T00:00:00.000Z';
    const later = '2026-01-02T00:00:00.000Z';
    response = [
      series([track('a', first), track('b', first)])
    ];
    await manager().syncCatalog();
    details['s1'] = series([track('a', first)], updatedAt: later);
    response = [series([], updatedAt: later, count: 1)];
    response.single['latestPublishedAt'] = '2026-01-01T00:00:00.000Z';
    await manager().syncCatalog();
    expect(requests.where((uri) => uri.path.endsWith('/series/s1')).length, 1);
    final saved = (await adapter.fetchSeries('s1'))!;
    expect(saved.tracks.map((t) => t.id), ['a']);
    expect(saved.latestPublishedAt?.toUtc(), DateTime.utc(2026, 1, 1));
  });

  test('an empty full response keeps the existing offline catalog', () async {
    const first = '2026-01-01T00:00:00.000Z';
    response = [
      series([track('a', first)])
    ];
    await manager().syncCatalog();
    response = [];
    await manager().syncCatalog(fullRefresh: true);
    expect((await adapter.fetchSeries('s1'))!.tracks.length, 1);
  });

  test('updates preserve foreign keys and the track search index', () async {
    const first = '2026-01-01T00:00:00.000Z';
    const later = '2026-01-02T00:00:00.000Z';
    response = [
      series([track('a', first), track('b', first)])
    ];
    await manager().syncCatalog();
    final db = await openDatabase(path);
    await db.execute('PRAGMA foreign_keys = ON');
    response = [
      series([track('a', later, title: 'Updatedword')], count: 2)
    ];
    await manager().syncCatalog();
    expect((await adapter.fetchSeries('s1'))!.tracks.length, 2);
    final matches = await db.rawQuery(
        'SELECT id FROM tracks_fts WHERE tracks_fts MATCH ?', ['Updatedword']);
    expect(matches.map((r) => r['id']), ['a']);
    await db.execute(
        "INSERT INTO tracks_fts(tracks_fts, rank) VALUES('integrity-check', 1)");
    await db.close();
  });

  test('falls back to a full snapshot when a changed series was removed',
      () async {
    const first = '2026-01-01T00:00:00.000Z';
    const later = '2026-01-02T00:00:00.000Z';
    response = [
      series([track('a', first), track('b', first)])
    ];
    await manager().syncCatalog();
    response = [series([], updatedAt: later, count: 0)];
    fullResponse = [series([], id: 's2', updatedAt: later)];
    await manager().syncCatalog();
    expect(await adapter.fetchSeries('s1'), isNull);
    expect(await adapter.fetchSeries('s2'), isNotNull);
    expect(requests.last.queryParameters.containsKey('since'), isFalse);
  });

  test('an interrupted full refresh retries the full snapshot', () async {
    const first = '2026-01-01T00:00:00.000Z';
    const later = '2026-01-02T00:00:00.000Z';
    response = [
      series([track('a', first)])
    ];
    await manager().syncCatalog();
    final db = await openDatabase(path);
    await db.execute(
        "CREATE TRIGGER fail_series BEFORE INSERT ON series WHEN new.id = 'bad' BEGIN SELECT RAISE(ABORT, 'test failure'); END");
    response = [
      series([track('a', later)], updatedAt: later),
      series([], id: 'bad', updatedAt: later),
    ];
    await manager().syncCatalog(fullRefresh: true);
    expect(await adapter.getLastSyncTimestamp(), 0);
    await db.execute('DROP TRIGGER fail_series');
    await manager().syncCatalog();
    expect(requests.last.queryParameters.containsKey('since'), isFalse);
    expect(await adapter.fetchSeries('bad'), isNotNull);
    await db.close();
  });

  test('missing timestamps never advance the cursor', () async {
    const first = '2026-01-01T00:00:00.000Z';
    response = [
      series([track('a', first)])
    ];
    await manager().syncCatalog();
    final changed = track('a', first)..remove('updatedAt');
    response = [
      series([changed], updatedAt: '2026-01-02T00:00:00.000Z')
    ];
    await manager().syncCatalog();
    expect(await adapter.getLastSyncTimestamp(),
        DateTime.parse(first).millisecondsSinceEpoch);
  });

  test('many incomplete legacy series use one full snapshot', () async {
    const first = '2026-01-01T00:00:00.000Z';
    response = List.generate(11, (i) => series([], id: 's$i', count: 1));
    await manager().syncCatalog();
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('audio_sync_cursor_v1');
    await prefs.remove('audio_sync_repair_v1');
    requests.clear();
    response = [
      series([track('a', first)])
    ];
    await manager().syncCatalog();
    expect(requests.length, 1);
    expect(requests.single.queryParameters.containsKey('since'), isFalse);
    expect(await adapter.fetchSeries('s0'), isNull);
  });

  test('a restored cursor without its database starts a full sync', () async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setInt('audio_sync_cursor_v1', 123456);
    await prefs.setBool(SqliteAudioCatalogAdapter.syncedPrefKey, true);
    expect(await adapter.getLastSyncTimestamp(), 0);
    response = [
      series([track('a', '2026-01-01T00:00:00.000Z')])
    ];
    await manager().syncCatalog();
    expect(requests.single.queryParameters.containsKey('since'), isFalse);
    expect(await adapter.fetchSeries('s1'), isNotNull);
  });

  test('upgrading a legacy mirror repairs stale search indexes', () async {
    const first = '2026-01-01T00:00:00.000Z';
    response = [
      series([track('a', first)])
    ];
    await manager().syncCatalog();
    var db = await openDatabase(path);
    final row =
        (await db.query('tracks', where: 'id = ?', whereArgs: ['a'])).single;
    await db.insert('tracks', Map<String, Object?>.from(row),
        conflictAlgorithm: ConflictAlgorithm.replace);
    await db.execute('PRAGMA user_version = 6');
    await db.close();
    await adapter.fetchSeries('s1');
    db = await openDatabase(path);
    await db.execute(
        "INSERT INTO tracks_fts(tracks_fts, rank) VALUES('integrity-check', 1)");
    await db.close();
  });
}
