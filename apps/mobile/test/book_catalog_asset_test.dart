import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('bundled book catalog has unique, complete entries and curated authors',
      () async {
    final source = await rootBundle.loadString('assets/books/catalog.json');
    final books =
        (jsonDecode(source) as List<dynamic>).cast<Map<String, dynamic>>();
    final ids = <String>{};
    final coverName = RegExp(r'^[a-zA-Z0-9_-]+\.(png|jpg|jpeg)$');

    for (final book in books) {
      expect(ids.add(book['id'] as String), isTrue);
      expect(book['title'], isNotEmpty);
      expect(book['author'], isNotEmpty);
      expect(book['lang'], isNotEmpty);
      expect(coverName.hasMatch(book['coverFile'] as String), isTrue);
    }
    expect(
      books.singleWhere((book) => book['id'] == 'god_made_mothers')['author'],
      'Dr.Annie Poonen',
    );
  });
}
