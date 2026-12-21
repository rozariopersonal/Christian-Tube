import '../models/bible_verse.dart';

typedef BibleSelectionReference = ({String book, int chapter, int number});
typedef BibleSelectionChapter = ({String book, int chapter});

/// Resolves selected references against the new translation's text. Combined
/// verses can split or merge between translations.
Future<Map<BibleSelectionReference, BibleVerse?>> resolveBibleSelection(
  Map<BibleSelectionReference, BibleVerse?> selection,
  Future<List<BibleVerse>> Function(String book, int chapter) loadChapter,
) async {
  final chapters = <BibleSelectionChapter, Future<List<BibleVerse>>>{};
  for (final target in selection.keys) {
    final chapter = (book: target.book, chapter: target.chapter);
    chapters.putIfAbsent(chapter, () async {
      try {
        return await loadChapter(chapter.book, chapter.chapter);
      } catch (_) {
        return const <BibleVerse>[];
      }
    });
  }
  final rows = <BibleSelectionChapter, List<BibleVerse>>{
    for (final entry in chapters.entries) entry.key: await entry.value,
  };
  final resolved = <BibleSelectionReference, BibleVerse?>{};
  for (final entry in selection.entries) {
    final target = entry.key;
    final end = entry.value?.endNumber ?? target.number;
    for (final row in rows[(book: target.book, chapter: target.chapter)]!) {
      if (row.number > end || (row.endNumber ?? row.number) < target.number)
        continue;
      final key =
          (book: target.book, chapter: target.chapter, number: row.number);
      resolved.remove(key);
      resolved[key] = row;
    }
  }
  return Map.unmodifiable(resolved);
}
