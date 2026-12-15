class BibleSettings {
  // Reading progress (last visited location).
  final String? lastVersion;
  final String? lastBook;
  final int lastChapter;

  const BibleSettings({
    this.lastVersion,
    this.lastBook,
    this.lastChapter = 1,
  });

  bool get hasProgress => lastBook != null;

  BibleSettings copyWith({
    String? lastVersion,
    String? lastBook,
    int? lastChapter,
  }) {
    return BibleSettings(
      lastVersion: lastVersion ?? this.lastVersion,
      lastBook: lastBook ?? this.lastBook,
      lastChapter: lastChapter ?? this.lastChapter,
    );
  }
}
