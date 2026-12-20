import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/search/controllers/search_mode_controller.dart';

void main() {
  test('selection takes effect on submit and clear preserves selection', () {
    final controller = SearchModeController();
    addTearDown(controller.dispose);
    controller.submit('grace');
    expect(controller.state.submittedMoments, isFalse);
    controller.selectMoments(true);
    expect(controller.state.submittedQuery, isEmpty);
    expect(controller.state.submittedMoments, isFalse);
    controller.submit('faith');
    expect(controller.state.submittedMoments, isTrue);
    controller.selectMoments(false);
    controller.submit('faith');
    expect(controller.state.submittedMoments, isFalse);
    controller.clear();
    expect(controller.state.submittedQuery, isEmpty);
  });
}
