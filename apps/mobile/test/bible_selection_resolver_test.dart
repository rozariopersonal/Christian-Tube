import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bible/models/bible_verse.dart';
import 'package:mobile/features/bible/services/bible_selection_resolver.dart';

void main() {
  test('resolves translated text across chapters and skips unavailable rows',
      () async {
    final calls = <BibleSelectionChapter>[];
    final selection = <BibleSelectionReference, BibleVerse?>{
      (book: 'John', chapter: 3, number: 2): BibleVerse(number: 2, text: 'Old'),
      (book: 'John', chapter: 3, number: 9): null,
      (book: 'John', chapter: 4, number: 1): null,
    };
    final result =
        await resolveBibleSelection(selection, (book, chapter) async {
      calls.add((book: book, chapter: chapter));
      if (chapter == 4) throw StateError('Unavailable');
      return [BibleVerse(number: 2, text: 'New')];
    });
    expect(calls, [(book: 'John', chapter: 3), (book: 'John', chapter: 4)]);
    expect(result.keys, [(book: 'John', chapter: 3, number: 2)]);
    expect(result.values.single!.text, 'New');
  });

  test('maps split and combined verses without duplicates', () async {
    final selection = <BibleSelectionReference, BibleVerse?>{
      (book: 'John', chapter: 3, number: 2):
          BibleVerse(number: 2, endNumber: 3, text: 'Old'),
      (book: 'John', chapter: 3, number: 4): null,
    };
    final result = await resolveBibleSelection(
        selection,
        (book, chapter) async => [
              BibleVerse(number: 2, text: 'Two'),
              BibleVerse(number: 3, endNumber: 4, text: 'Three and four'),
            ]);
    expect(result.keys.map((r) => r.number), [2, 3]);
    expect(result.values.last!.text, 'Three and four');
    expect(
        await resolveBibleSelection(
            {}, (book, chapter) async => throw StateError('unused')),
        isEmpty);
  });
}
