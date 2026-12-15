/// Categories for the Offline Downloads manager.
enum DownloadCategory {
  overview(label: 'Overview', queryKey: 'overview'),
  bibles(label: 'Bibles', queryKey: 'bibles'),
  books(label: 'Books', queryKey: 'books'),
  articles(label: 'Articles', queryKey: 'articles'),
  dictionaries(label: 'Dictionaries', queryKey: 'dictionaries'),
  fonts(label: 'Fonts', queryKey: 'fonts'),
  audio(label: 'Audio', queryKey: 'audio'),
  songs(label: 'Songs', queryKey: 'songs');

  final String label;
  final String queryKey;

  const DownloadCategory({
    required this.label,
    required this.queryKey,
  });

  /// Browsing categories shown in the Downloads navigation (excluding [overview]).
  static const List<DownloadCategory> browsingCategories = [
    bibles,
    books,
    articles,
    dictionaries,
    fonts,
    audio,
    songs,
  ];

  /// Maps a `?tab=` route query parameter (or legacy numeric index string)
  /// to a [DownloadCategory]. Unknown or null values default to [overview].
  static DownloadCategory fromQueryParam(String? tabParam) {
    final normalized = tabParam?.trim().toLowerCase();
    switch (normalized) {
      case 'overview':
      case '0':
        return overview;
      case 'bibles':
      case 'bible':
      case '1':
        return bibles;
      case 'dictionaries':
      case 'dict':
      case '2':
        return dictionaries;
      case 'books':
      case 'book':
      case '3':
        return books;
      case 'audio':
      case 'sermons':
      case '4':
        return audio;
      case 'songs':
      case 'hymns':
      case '5':
        return songs;
      case 'fonts':
      case 'font':
      case '6':
        return fonts;
      case 'articles':
      case 'article':
        return articles;
      default:
        return overview;
    }
  }

  /// Maps the legacy 0..6 tab index order to [DownloadCategory].
  static DownloadCategory fromLegacyTabIndex(int index) {
    switch (index) {
      case 0:
        return overview;
      case 1:
        return bibles;
      case 2:
        return dictionaries;
      case 3:
        return books;
      case 4:
        return audio;
      case 5:
        return songs;
      case 6:
        return fonts;
      default:
        return overview;
    }
  }
}
