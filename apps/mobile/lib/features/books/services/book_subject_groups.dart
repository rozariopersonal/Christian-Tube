import '../models/book.dart';

/// Each book appears once, under its primary subject. Additional categories
/// remain searchable without duplicating cards across sections.
Map<String, List<Book>> groupBooksBySubject(Iterable<Book> books) {
  final groups = <String, List<Book>>{};
  for (final book in books) {
    final subject = book.subject.trim();
    final category = book.categories
        .map((value) => value.trim())
        .where((value) => value.isNotEmpty)
        .firstOrNull;
    final group = subject.isNotEmpty ? subject : category ?? 'Christian Living';
    groups.putIfAbsent(group, () => []).add(book);
  }
  return groups;
}
