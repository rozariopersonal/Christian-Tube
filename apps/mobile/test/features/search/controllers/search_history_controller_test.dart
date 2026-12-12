import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/search/controllers/search_history_controller.dart';
import 'package:mobile/features/sermon_moments/services/search_history_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  test('submit, suggestions, scope, remove, clear', () async {
    final c = SearchHistoryController();
    var n = 0;
    c.addListener(() => n++);
    await c.submit('grace alone');
    await c.submit('Grateful');
    expect(c.state.items, ['Grateful', 'grace alone']);
    expect(c.suggestions('GRA'), ['Grateful', 'grace alone']);
    expect(c.suggestions('grac'), ['grace alone']);
    await c.setScope(SearchHistoryScope.moments);
    expect(c.state.items, isEmpty);
    await c.setScope(SearchHistoryScope.video);
    await c.load();
    expect(c.state.items.length, 2);
    await c.remove('grateful');
    expect(c.state.items, ['grace alone']);
    await c.clear();
    expect(c.state.items, isEmpty);
    expect(n, greaterThan(5));
  });
}
