import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:mobile/features/user_items/services/user_item_sync_service.dart';
import 'package:mobile/shared/annotations/user_item.dart';
import 'package:mobile/shared/annotations/user_item_repository.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Repository extends Mock implements UserItemRepository {}

class _ItemsAdapter implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  Map<String, dynamic> body = {'items': [], 'serverTime': 1700000000000};
  int status = 200;

  @override
  Future<ResponseBody> fetch(RequestOptions options, Stream<Uint8List>? stream,
      Future<void>? cancelFuture) async {
    requests.add(options);
    return ResponseBody.fromString(jsonEncode(body), status, headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType]
    });
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  late _Repository repository;
  late _ItemsAdapter adapter;
  late Dio dio;
  late UserItemSyncService sync;
  late DateTime now;

  setUpAll(() {
    registerFallbackValue(DateTime.utc(1970));
    registerFallbackValue(<UserItem>[]);
  });

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    repository = _Repository();
    when(() => repository.loadDirtySince(any(), any()))
        .thenAnswer((_) async => []);
    when(() => repository.loadAll(any())).thenAnswer((_) async => []);
    when(() => repository.insertOrReplace(any(), any()))
        .thenAnswer((_) async {});
    when(() => repository.remove(any(), any())).thenAnswer((_) async {});
    adapter = _ItemsAdapter();
    dio = Dio(BaseOptions(baseUrl: 'https://example.test'))
      ..httpClientAdapter = adapter;
    now = DateTime.utc(2026);
    sync = UserItemSyncService.forTesting(
      dio: dio,
      repository: repository,
      clock: () => now,
      canSyncCheck: () => true,
    )..setUserIdForTest('u1');
  });

  tearDown(() => dio.close());

  test('resumes reuse successful pulls, refresh after expiry and switch users',
      () async {
    await Future.wait([sync.pullOnResume(), sync.pullOnResume()]);
    expect(adapter.requests, hasLength(1));
    await sync.pullOnResume();
    expect(adapter.requests, hasLength(1));
    now = now.add(const Duration(minutes: 5));
    await sync.pullOnResume();
    expect(adapter.requests, hasLength(2));
    expect(adapter.requests.last.queryParameters['after'], isNotNull);
    sync.setUserIdForTest('u2');
    await sync.pullOnResume();
    expect(adapter.requests.last.queryParameters['userId'], 'u2');
    expect(adapter.requests, hasLength(3));
  });

  test('merges rows and tombstones and retries failed pulls after backoff',
      () async {
    adapter.body = {
      'serverTime': 1700000000000,
      'items': [
        {'userId': 'u1', 'id': 'note', 'itemType': 'note', 'targetId': 't'},
        {'userId': 'u1', 'id': 'deleted', 'deleted': true},
        {'userId': 'other', 'id': 'ignore'},
      ],
    };
    await sync.pullOnResume();
    final captured =
        verify(() => repository.insertOrReplace('u1', captureAny())).captured;
    expect((captured.single as List<UserItem>).single.id, 'note');
    verify(() => repository.remove('u1', 'deleted')).called(1);
    now = now.add(const Duration(minutes: 5));
    adapter.status = 500;
    await sync.pullOnResume();
    await sync.pullOnResume();
    expect(adapter.requests, hasLength(2));
    now = now.add(const Duration(seconds: 30));
    adapter.status = 200;
    adapter.body = {'items': []};
    await sync.pullOnResume();
    expect(adapter.requests, hasLength(3));
  });
}
