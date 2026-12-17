import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bible/controllers/bible_controller.dart';
import 'package:mobile/features/bible/models/bible_verse.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('same-numbered rows in adjacent chapters toggle independently', () {
    final controller = BibleController(
      initialVersionId: null,
      initialBook: 'John',
      initialChapter: 3,
      initialVerse: null,
      saveProgress: false,
    );
    addTearDown(controller.dispose);
    const first = (book: 'John', chapter: 3, number: 2);
    const second = (book: 'John', chapter: 4, number: 2);

    controller.toggleVerseSelection(2, book: 'John', chapter: 3);
    controller.toggleVerseSelection(2, book: 'John', chapter: 4);

    expect(controller.state.orderedSelection, [first, second]);
    expect(controller.state.selectionAnchor, second);
    expect(controller.state.selectionReference((book) => book),
        'John 3:2; John 4:2');

    controller.toggleVerseSelection(2, book: 'John', chapter: 4);
    expect(controller.state.orderedSelection, [first]);
    expect(controller.state.selectionAnchor, first);

    controller.clearSelection();
    expect(controller.state.selection, isEmpty);
    expect(controller.state.selectionAnchor, isNull);
  });

  test('reference and copy use chapter keys, including combined verse rows', () {
    const first = (book: 'John', chapter: 3, number: 2);
    const combined = (book: 'John', chapter: 4, number: 2);
    const later = (book: 'John', chapter: 4, number: 8);
    final state = BibleControllerState(selection: {
      later: BibleVerse(number: 8, text: 'Later'),
      combined: BibleVerse(number: 2, endNumber: 4, text: 'Combined'),
      first: BibleVerse(number: 2, text: 'Earlier'),
    });

    expect(state.selectionReference((book) => book), 'John 3:2; John 4:2-4, 8');
    expect(state.selectedText(),
        '[John 3:2] Earlier\n[John 4:2-4] Combined\n[John 4:8] Later');
    expect(state.selectionByChapter.values.toList(), [
      [first],
      [combined, later],
    ]);
  });
}
