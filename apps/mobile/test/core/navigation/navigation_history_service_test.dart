import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/navigation_history_service.dart';

void main() {
  final history = NavigationHistoryService.instance;
  setUp(history.reset);

  test('revisits move an existing tab to the top without duplicates', () {
    for (final tab in ['/bible', '/audio', '/bible']) {
      history.recordTab(tab);
    }
    expect(history.depth, 3);
    expect(history.currentTab, '/bible');
    expect(history.popPreviousTab(), '/audio');
    expect(history.popPreviousTab(), '/feed');
    expect(history.popPreviousTab(), isNull);
  });

  test('revisiting the initial tab preserves the tab just left', () {
    history.recordTab('/audio');
    history.recordTab('/feed');
    expect(history.depth, 2);
    expect(history.popPreviousTab(), '/audio');
    expect(history.popPreviousTab(), isNull);
  });

  test('empty and repeated current paths do not change history', () {
    history.recordTab('');
    history.recordTab('/feed');
    expect(history.depth, 1);
    expect(history.currentTab, '/feed');
  });

  test('a configured initial tab is the starting entry', () {
    history.setInitialTab('/bible');
    history.recordTab('/audio');
    history.setInitialTab('/feed');
    expect(history.popPreviousTab(), '/bible');
  });

  test('a tab transition clears a pending exit confirmation', () {
    expect(history.shouldExitOnDoubleBack(), isFalse);
    history.recordTab('/audio');
    history.popPreviousTab();
    expect(history.shouldExitOnDoubleBack(), isFalse);
    expect(history.shouldExitOnDoubleBack(), isTrue);
  });

  test('returning to the default replaces exhausted history', () {
    history.recordTab('/audio');
    history.recordTab('/feed');
    expect(history.popPreviousTab(), '/audio');
    history.returnToDefaultTab('/feed');
    expect(history.currentTab, '/feed');
    expect(history.popPreviousTab(), isNull);
  });
}
