import 'package:flutter_test/flutter_test.dart';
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
}
