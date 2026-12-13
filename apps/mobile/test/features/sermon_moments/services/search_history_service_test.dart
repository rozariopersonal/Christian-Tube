import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/sermon_moments/services/search_history_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  const s = SearchHistoryService();
  const v = SearchHistoryScope.video;
  test('add newest first, dedupe, ignore blank', () async {
    await s.add(v, 'Grace');
    await s.add(v, 'faith');
    await s.add(v, '  ');
    expect(await s.add(v, 'grace'), ['grace', 'faith']);
  });
  test('max 20', () async {
    for (var i = 0; i < 25; i++) {
      await s.add(v, 'q$i');
    }
    final l = await s.load(v);
    expect(l.length, 20);
    expect(l.first, 'q24');
  });
  test('scopes isolated; remove and clear', () async {
    await s.add(v, 'a');
    await s.add(SearchHistoryScope.moments, 'b');
    expect(await s.load(v), ['a']);
    expect(await s.remove(v, 'A'), isEmpty);
    await s.clear(SearchHistoryScope.moments);
    expect(await s.load(SearchHistoryScope.moments), isEmpty);
  });
}
