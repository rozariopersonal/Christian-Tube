class ArticleLine {
  final int line;
  final String text;
  final bool isHeading;
  final int headingLevel;
  final bool isQuote;

  const ArticleLine({
    required this.line,
    required this.text,
    this.isHeading = false,
    this.headingLevel = 1,
    this.isQuote = false,
  });

  /// Returns true when the line is explicitly marked as a quote or matches a
  /// concise standalone quoted paragraph without mutating [text].
  bool get isQuoteOrHeuristic {
    if (isQuote) return true;
    if (isHeading) return false;
    final trimmed = text.trim();
    if (trimmed.length < 16 || trimmed.length > 420) return false;
    return (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
        (trimmed.startsWith('\u201C') && trimmed.endsWith('\u201D')) ||
        (trimmed.startsWith('\u2018') && trimmed.endsWith('\u2019'));
  }

  factory ArticleLine.fromJson(Map<String, dynamic> json) {
    return ArticleLine(
      line: json['line'] as int? ?? 0,
      text: json['text'] as String? ?? '',
      isHeading: json['isHeading'] as bool? ?? false,
      headingLevel: json['headingLevel'] as int? ?? 1,
      isQuote: json['isQuote'] as bool? ?? false,
    );
  }

  Map<String, dynamic> toJson() => {
        'line': line,
        'text': text,
        'isHeading': isHeading,
        'headingLevel': headingLevel,
        if (isQuote) 'isQuote': isQuote,
      };
}

class ArticleData {
  final String id;
  final String title;
  final String date;
  final String author;
  final List<ArticleLine> lines;

  const ArticleData({
    required this.id,
    required this.title,
    required this.date,
    required this.author,
    required this.lines,
  });

  factory ArticleData.fromJson(Map<String, dynamic> json) {
    final rawLines = json['lines'] as List<dynamic>? ?? [];
    return ArticleData(
      id: json['id'] as String? ?? '',
      title: json['title'] as String? ?? 'Untitled Article',
      date: json['date'] as String? ?? '',
      author: json['author'] as String? ?? 'Zac Poonen',
      lines: rawLines
          .map((l) => ArticleLine.fromJson(l as Map<String, dynamic>))
          .toList(),
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'title': title,
        'date': date,
        'author': author,
        'lines': lines.map((l) => l.toJson()).toList(),
      };
}
