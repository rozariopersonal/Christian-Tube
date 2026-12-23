import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:dio/dio.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mobile/features/articles/services/article_collections.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test('flags, completion and rereading remain independent', () async {
    SharedPreferences.setMockInitialValues({});
    final collections = ArticleCollections.instance;
    await Future<void>.delayed(Duration.zero);
    final key = collections.key('EN', '2026_11_29');
    expect(key, 'en:2026_11_29');
    collections.favourite(key);
    collections.later(key);
    collections.start(key);
    collections.position(key, 40, 20);
    collections.position(key, 10, 5);
    expect(collections.state(key)['progress']['percent'], 40);
    collections.position(key, 100, 50);
    expect(collections.state(key), containsPair('completed', true));
    expect(collections.state(key)['later'], false);
    collections.start(key);
    expect(collections.state(key)['progress']['percent'], 0);
    expect(collections.state(key)['completed'], true);
    expect(collections.state(key)['favourite'], true);
    collections.later(key);
    expect(collections.state(key)['later'], true);
    await Future<void>.delayed(Duration.zero);
  });

  test('syncs an account outbox and restores the remote slice', () async {
    SharedPreferences.setMockInitialValues({});
    final requests = <RequestOptions>[];
    final dio = Dio(BaseOptions(baseUrl: 'http://localhost'))
      ..interceptors.add(InterceptorsWrapper(onRequest: (options, handler) {
        requests.add(options);
        handler.resolve(Response(
            requestOptions: options,
            data: options.method == 'GET'
                ? [
                    {
                      'key': 'en:a',
                      'state': {'favourite': true}
                    }
                  ]
                : <String, dynamic>{}));
      }));
    final collections =
        ArticleCollections.forTesting(userId: () => 'account', dio: dio);
    await collections.ready;
    await Future<void>.delayed(const Duration(milliseconds: 50));
    expect(collections.state('en:a')['favourite'], true);
    collections.later('en:a');
    await Future<void>.delayed(const Duration(milliseconds: 50));
    expect(requests.any((r) => r.method == 'POST'), true);
    collections.dispose();
  });

  test('coalesces reading progress and avoids reloading the entire collection', () async {
    SharedPreferences.setMockInitialValues({});
    final requests = <RequestOptions>[];
    final dio = Dio(BaseOptions(baseUrl: 'http://localhost'))
      ..interceptors.add(InterceptorsWrapper(onRequest: (options, handler) {
        requests.add(options);
        final event = options.data as Map?;
        handler.resolve(Response(requestOptions: options, data: options.method == 'GET'
            ? []
            : {'key': event!['key'], 'state': {'progress': event['value']}}));
      }));
    final collections = ArticleCollections.forTesting(userId: () => 'account', dio: dio);
    await collections.ready;
    await Future<void>.delayed(const Duration(milliseconds: 30));
    collections.start('en:a');
    collections.position('en:a', 20, 2);
    collections.position('en:a', 60, 6);
    expect(requests.where((r) => r.method == 'POST'), isEmpty);
    await collections.sync();
    expect(requests.where((r) => r.method == 'GET'), hasLength(1));
    final posts = requests.where((r) => r.method == 'POST').toList();
    expect(posts, hasLength(1));
    expect(posts.single.data['value']['percent'], 60);
    collections.dispose();
  });

  test('retains pending changes when the server is unavailable', () async {
    SharedPreferences.setMockInitialValues({});
    final dio = Dio(BaseOptions(baseUrl: 'http://localhost'))
      ..interceptors.add(InterceptorsWrapper(onRequest: (options, handler) {
        handler.reject(DioException(requestOptions: options));
      }));
    final collections =
        ArticleCollections.forTesting(userId: () => 'offline', dio: dio);
    await collections.ready;
    await Future<void>.delayed(Duration.zero);
    collections.favourite('en:b');
    await Future<void>.delayed(Duration.zero);
    expect(collections.state('en:b')['favourite'], true);
    collections.dispose();
  });

  test('merges guest collections only after the account is loaded', () async {
    SharedPreferences.setMockInitialValues({
      'article_collections_v1_guest': jsonEncode({
        'states': {
          'en:a': {
            'favourite': true,
            'later': true,
            'completed': true,
            'progress': {
              'session': 's1',
              'started': 100,
              'percent': 100,
              'anchor': 10
            }
          }
        }
      })
    });
    final dio = Dio(BaseOptions(baseUrl: 'http://localhost'))
      ..interceptors.add(InterceptorsWrapper(onRequest: (options, handler) {
        handler.resolve(Response(
            requestOptions: options, data: options.method == 'GET' ? [] : {}));
      }));
    final collections =
        ArticleCollections.forTesting(userId: () => 'account', dio: dio);
    await collections.ready;
    await Future<void>.delayed(const Duration(milliseconds: 50));
    expect(collections.hasGuestCollections, true);
    await collections.mergeGuestCollections();
    expect(collections.hasGuestCollections, false);
    expect(
        (await SharedPreferences.getInstance())
            .containsKey('article_collections_v1_guest'),
        false);
    await Future<void>.delayed(const Duration(milliseconds: 50));
    collections.dispose();
  });
}
