import 'package:flutter/foundation.dart';

/// Structured scripture reference attached to an audio track.
@immutable
class AudioScriptureRef {
  final String book;
  final int chapter;
  final int? verseStart;
  final int? verseEnd;
  final String? label;

  const AudioScriptureRef({
    required this.book,
    required this.chapter,
    this.verseStart,
    this.verseEnd,
    this.label,
  });

  String get displayText {
    if (label != null && label!.trim().isNotEmpty) {
      return label!.trim();
    }
    if (verseStart != null && verseStart! > 0) {
      if (verseEnd != null && verseEnd! > verseStart!) {
        return '$book $chapter:$verseStart-$verseEnd';
      }
      return '$book $chapter:$verseStart';
    }
    return '$book $chapter';
  }

  factory AudioScriptureRef.fromJson(Map<String, dynamic> json) {
    final rawBook = (json['book'] ?? json['scriptureBook'] ?? '').toString().trim();
    final rawChapter = (json['chapter'] ?? json['scriptureChapter'] as num?)?.toInt() ?? 0;
    final rawVerseStart =
        (json['verseStart'] ?? json['verse'] ?? json['scriptureVerse'] as num?)?.toInt();
    final rawVerseEnd = (json['verseEnd'] as num?)?.toInt();
    final rawLabel = (json['label'] as String?)?.trim();

    return AudioScriptureRef(
      book: rawBook,
      chapter: rawChapter,
      verseStart: rawVerseStart,
      verseEnd: rawVerseEnd,
      label: (rawLabel != null && rawLabel.isNotEmpty) ? rawLabel : null,
    );
  }

  Map<String, dynamic> toJson() => {
        'book': book,
        'chapter': chapter,
        if (verseStart != null) 'verseStart': verseStart,
        if (verseEnd != null) 'verseEnd': verseEnd,
        if (label != null) 'label': label,
      };

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is AudioScriptureRef &&
          runtimeType == other.runtimeType &&
          book == other.book &&
          chapter == other.chapter &&
          verseStart == other.verseStart &&
          verseEnd == other.verseEnd &&
          label == other.label;

  @override
  int get hashCode => Object.hash(book, chapter, verseStart, verseEnd, label);
}
