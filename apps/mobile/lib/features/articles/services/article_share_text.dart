import 'package:characters/characters.dart';

import '../models/article_data.dart';

/// Formats an article or selection for sharing, keeping the link visible even
/// when the receiving app shortens the message.
String formatArticleShareText(
  ArticleData article, {
  required String link,
  required String linkLabel,
  String? selectedText,
}) {
  const maxExcerptLength = 500;
  final title = article.title.trim();
  final attribution = [article.author.trim(), article.date.trim()]
      .where((part) => part.isNotEmpty)
      .join(' • ');
  final lines = article.lines;
  final start = lines.isNotEmpty &&
          lines.first.isHeading &&
          lines.first.text.trim().toLowerCase() == title.toLowerCase()
      ? 1
      : 0;
  final body = (selectedText ??
          lines
              .skip(start)
              .map((line) => line.text.trim())
              .where((text) => text.isNotEmpty)
              .join('\n'))
      .trim();
  final characters = body.characters.take(maxExcerptLength + 1).toList();
  final shortened = characters.length > maxExcerptLength;
  if (shortened) {
    characters.removeLast();
    // Prefer a nearby word boundary while retaining most of the excerpt.
    for (var i = characters.length - 1; i >= maxExcerptLength - 100; i--) {
      if (characters[i].trim().isEmpty) {
        characters.removeRange(i, characters.length);
        break;
      }
    }
  }
  final excerpt = '${characters.join().trimRight()}${shortened ? '…' : ''}';
  return [
    if (title.isNotEmpty) title,
    if (attribution.isNotEmpty) attribution,
    '$linkLabel: $link',
    if (excerpt.isNotEmpty) ...['', excerpt],
  ].join('\n');
}
