import 'package:mobile/features/bible/models/book_abbreviation.dart';
import 'release_assets.dart';

/// Single source of truth for every GitHub-hosted data asset URL.
///
/// **Rules (enforced in review):**
/// - All consumers call methods on this class to get candidate URL lists.
/// - No file other than this one may call [ReleaseAssets.urlsFor] directly.
/// - No file may hardcode jsDelivr / raw.githubusercontent.com URLs.
///
/// ## Canonical Repo Structure
/// ```
/// Christian-Tube-Releases/
/// ├── bibles/
/// │   ├── bible_{version}.json              # monolith (offline download)
/// │   ├── {version}/books.json              # book list & chapter counts
/// │   ├── {version}/counts.json             # per-chapter verse-row counts
/// │   └── {version_id}/{bookNum}/{ch}.json  # per-chapter (live)
/// ├── books/
/// │   ├── catalog.json                      # common catalog (all languages)
/// │   └── {lang_code}/                      # e.g. en/, ta/
/// │       ├── books.sqlite.gz               # offline bulk download
/// │       └── {book_id}/toc.json + chapters/{n}.json
/// ├── cross_references/
/// │   └── {bookAbbrev}/{chapter}.json       # live per-chapter JSON (e.g. GEN/1.json)
/// ├── study/
/// │   └── {version_id}/                     # e.g. taobvsi/
/// │       ├── {version_id}.sqlite           # offline download
/// │       └── chapters/b{bb}_c{ccc}.json    # live per-chapter
/// ├── dictionaries/
/// │   └── dict_{id}.sqlite.gz
/// ├── songs/
/// │   ├── catalog.json            # live JSON catalog (streaming default)
/// │   └── songs.sqlite.gz         # offline searchable SQLite (optional download)
/// ├── words_feed/
/// │   ├── manifest.json
/// │   ├── daily.json
/// │   └── topics/{slug}.json
/// ├── fonts/
/// │   └── {Family}_{File}.ttf             # on-demand reader fonts (SIL OFL)
/// ├── commentaries/
/// │   └── {bookNum}/{chapter}.json        # Zac Poonen book scripture links
/// └── scriptures.json
/// ```
class GitHubDataService {
  GitHubDataService._();

  // ── Bible versions ────────────────────────────────────────────────────────

  /// Monolithic JSON archive for offline download.
  static List<String> bibleMonolithUrls(String versionId) =>
      ReleaseAssets.urlsFor('bibles/bible_${versionId.toLowerCase()}.json');

  /// Per-chapter verse list — use for live streaming (no download required).
  static List<String> bibleChapterUrls(
          String versionId, int bookNumber, int chapter) =>
      ReleaseAssets.urlsFor(
          'bibles/${versionId.toLowerCase()}/$bookNumber/$chapter.json');

/// Book list (name + chapter count) for a given version.
  static List<String> bibleBooksListUrls(String versionId) =>
      ReleaseAssets.urlsFor(
          'bibles/${versionId.toLowerCase()}/books.json');

  /// Per-chapter verse-row counts for a given version (the global-row index
  /// backing whole-Bible infinite scroll).
  static List<String> bibleCountsUrls(String versionId) =>
      ReleaseAssets.urlsFor(
          'bibles/${versionId.toLowerCase()}/counts.json');

  // ── Books library ─────────────────────────────────────────────────────────

  /// Common catalog — language-independent metadata for all books.
  /// This single file covers every language; content is fetched per-language.
  static List<String> booksCatalogUrls() =>
      ReleaseAssets.urlsFor('books/catalog.json');

  /// Book cover artwork URLs (CDN first, raw GitHub fallback).
  static List<String> bookCoverUrls(String coverFile) =>
      ReleaseAssets.urlsFor('books/covers/$coverFile');

  /// Primary book cover artwork URL for cached network loading.
  static String bookCoverUrl(String coverFile) =>
      bookCoverUrls(coverFile).first;

  static String _inferBookLanguage(String bookId, [String? langCode]) {
    if (langCode != null && langCode.trim().isNotEmpty && langCode != 'all') {
      return langCode.trim().toLowerCase();
    }
    for (final prefix in ['ta', 'hi', 'te', 'kn', 'ml', 'de']) {
      if (bookId.startsWith('${prefix}_')) {
        return prefix;
      }
    }
    return 'en';
  }

  /// Table of contents for one book (checks language folder first, then flat).
  static List<String> booksTocUrls(String bookId, {String? langCode}) {
    final lang = _inferBookLanguage(bookId, langCode);
    final urls = <String>[];
    if (lang != 'en') {
      urls.addAll(ReleaseAssets.urlsFor('books/$lang/$bookId/toc.json'));
    }
    urls.addAll(ReleaseAssets.urlsFor('books/$bookId/toc.json'));
    urls.addAll(ReleaseAssets.urlsFor('books/en/$bookId/toc.json'));
    return urls;
  }

/// Chapter content lines for one book (checks language folder first, then flat).
  static List<String> bookChapterUrls(String bookId, int chapterIndex,
          {String? langCode}) {
    final lang = _inferBookLanguage(bookId, langCode);
    final urls = <String>[];
    if (lang != 'en') {
      urls.addAll(ReleaseAssets.urlsFor(
          'books/$lang/$bookId/chapters/$chapterIndex.json'));
    }
    urls.addAll(ReleaseAssets.urlsFor(
        'books/$bookId/chapters/$chapterIndex.json'));
    urls.addAll(ReleaseAssets.urlsFor(
        'books/en/$bookId/chapters/$chapterIndex.json'));
    return urls;
  }

  /// Scanned page image for an image-based book (checks language folder first,
  /// then flat). Page files live under `books/{lang}/{bookId}/pages/`.
  static List<String> bookPageImageUrls(String bookId, String fileName,
      {String? langCode}) {
    final lang = _inferBookLanguage(bookId, langCode);
    final urls = <String>[];
    if (lang != 'en') {
      urls.addAll(
          ReleaseAssets.urlsFor('books/$lang/$bookId/pages/$fileName'));
    }
    urls.addAll(ReleaseAssets.urlsFor('books/$bookId/pages/$fileName'));
    urls.addAll(ReleaseAssets.urlsFor('books/en/$bookId/pages/$fileName'));
    return urls;
  }

  /// Primary scanned page image URL for cached network loading.
  static String bookPageImageUrl(String bookId, String fileName) =>
      bookPageImageUrls(bookId, fileName).first;

  /// Per-book SQLite package (individual offline download).
  static List<String> bookSqliteUrls(String bookId, {String? langCode}) {
    final lang = _inferBookLanguage(bookId, langCode);
    final urls = <String>[];
    if (lang != 'en') {
      urls.addAll(ReleaseAssets.urlsFor('books/$lang/published/$bookId.sqlite.gz'));
    }
    urls.addAll(ReleaseAssets.urlsFor('books/published/$bookId.sqlite.gz'));
    urls.addAll(ReleaseAssets.urlsFor('books/en/published/$bookId.sqlite.gz'));
    for (final l in ['ta', 'hi', 'te', 'kn', 'ml', 'de']) {
      if (l != lang) {
        urls.addAll(ReleaseAssets.urlsFor('books/$l/published/$bookId.sqlite.gz'));
      }
    }
    return urls;
  }

  /// All-books SQLite for a language (bulk offline download).
  static List<String> allBooksSqliteUrls({String? langCode}) {
    final urls = <String>[];
    if (langCode != null &&
        langCode.trim().isNotEmpty &&
        langCode != 'all' &&
        langCode != 'en') {
      urls.addAll(ReleaseAssets.urlsFor('books/$langCode/books.sqlite.gz'));
    }
    urls.addAll(ReleaseAssets.urlsFor('books/books.sqlite.gz'));
    urls.addAll(ReleaseAssets.urlsFor('books/en/books.sqlite.gz'));
    return urls;
  }

  // ── Cross references ──────────────────────────────────────────────────────

  /// Per-chapter cross-reference JSON — always fetched live, never stored as
  /// SQLite. Cached in-memory for the session by [CrossReferenceService].
  /// Uses canonical 3-letter abbreviation (e.g. `GEN/1.json`), with numeric fallback.
  static List<String> crossReferenceChapterUrls(int bookNumber, int chapter) {
    final abbrev = BookAbbreviation.abbreviationFor(bookNumber);
    final urls = <String>[];
    if (abbrev != null && abbrev.isNotEmpty) {
      urls.addAll(ReleaseAssets.urlsFor('cross_references/$abbrev/$chapter.json'));
    }
    urls.addAll(ReleaseAssets.urlsFor('cross_references/$bookNumber/$chapter.json'));
    return urls;
  }

  // ── Study concepts ────────────────────────────────────────────────────────

  /// Live per-chapter study data for a Bible version (no download required).
  static List<String> studyChapterUrls(
      String versionId, int bookNumber, int chapter) {
    final b = bookNumber.toString().padLeft(2, '0');
    final c = chapter.toString().padLeft(3, '0');
    final v = versionId.toLowerCase();
    return [
      ...ReleaseAssets.urlsFor('study/$v/chapters/b${b}_c$c.json'),
      ...ReleaseAssets.urlsFor('data/study_$v/chapters/b${b}_c$c.json'),
      ...ReleaseAssets.urlsFor('data/study_ta_ovbsi/chapters/b${b}_c$c.json'),
    ];
  }

  /// Live per-chapter contextual interlinear words for a Bible version.
  static List<String> wordsChapterUrls(
          String versionId, int bookNumber, int chapter) =>
      ReleaseAssets.urlsFor(
          'study/${versionId.toLowerCase()}/words/$bookNumber/$chapter.json');

  /// Offline SQLite for a Bible version''s study data (optional download).
  static List<String> studySqliteUrls(String versionId) {
    final v = versionId.toLowerCase();
    return [
      ...ReleaseAssets.urlsFor('study/$v/$v.sqlite'),
      ...ReleaseAssets.urlsFor('study_$v.sqlite'),
      ...ReleaseAssets.urlsFor('study_ta_ovbsi.sqlite'),
    ];
  }

  // ── Commentaries & Backgrounds ────────────────────────────────────────────

  /// Per-chapter verse commentary links (Zac Poonen book links).
  static List<String> commentaryUrls(int bookNumber, int chapter) =>
      ReleaseAssets.urlsFor('commentaries/$bookNumber/$chapter.json');


  // ── Dictionaries ──────────────────────────────────────────────────────────

  static List<String> dictionarySqliteUrls(String dictId) {
    if (dictId == 'ta_glossary' || dictId == 'taobvsi_glossary') {
      return [
        ...ReleaseAssets.urlsFor('dictionaries/dict_$dictId.sqlite.gz'),
        ...ReleaseAssets.urlsFor('study/taobvsi/taobvsi_glossary.sqlite.gz'),
      ];
    }
    return ReleaseAssets.urlsFor('dictionaries/dict_$dictId.sqlite.gz');
  }

  /// `book_names.json` — localized book names for all Bible versions.
  static List<String> bookNamesUrls() =>
      ReleaseAssets.urlsFor('book_names.json');

  // ── Words Feed (Micro-Feed) ───────────────────────────────────────────────

  static List<String> wordsFeedManifestUrls() =>
      ReleaseAssets.urlsFor('words_feed/manifest.json');

  static List<String> wordsFeedDailyUrls() =>
      ReleaseAssets.urlsFor('words_feed/daily.json');

  static List<String> wordsFeedTopicUrls(String topicSlug) =>
      ReleaseAssets.urlsFor('words_feed/topics/$topicSlug.json');

  static List<String> scripturesPoolUrls() =>
      ReleaseAssets.urlsFor('scriptures.json');

  // ── WFTW Articles (Micro-Feed) ────────────────────────────────────────────

static List<String> wftwManifestUrls() =>
      ReleaseAssets.urlsFor('articles/wftw_manifest.json');

  static List<String> wftwFeedDbUrls() =>
      ReleaseAssets.urlsFor('articles/wftw_feed.sqlite.gz');

  static List<String> wftwArticleUrls(String articleId) =>
      ReleaseAssets.urlsFor('articles/wftw/$articleId.json');

  /// Combined multi-language article index (all languages, `lang` per entry).
  static List<String> articlesIndexUrls() =>
      ReleaseAssets.urlsFor('articles/articles_index.json');

  /// Recent articles preview (top 25-30 articles across languages, ~5-6 KB).
  static List<String> articlesRecentUrls() =>
      ReleaseAssets.urlsFor('articles/recent.json');

  /// Per-language offline SQLite package for articles.
  static List<String> articlesLanguageSqliteUrls(String lang) {
    final l = lang.trim().toLowerCase();
    return ReleaseAssets.urlsFor('articles/$l/articles.sqlite.gz');
  }

  /// Language catalog (`articles/languages.json`): code, label, article count.
  static List<String> articlesLanguagesUrls() =>
      ReleaseAssets.urlsFor('articles/languages.json');

  /// Live article body for [articleId] in [lang]. English articles live flat
  /// under `articles/wftw/`, other languages under `articles/{lang}/`.
  static List<String> languageArticleUrls(
    String lang,
    String articleId, {
    String? releaseCommit,
  }) {
    return ReleaseAssets.urlsFor(
      languageArticlePath(lang, articleId),
      releaseCommit: releaseCommit,
    );
  }

  static String languageArticlePath(String lang, String articleId) {
    final code = lang.trim().toLowerCase();
    final directory = code.isEmpty || code == 'en' ? 'wftw' : code;
    return 'articles/$directory/$articleId.json';
  }

  static Uri languageArticlePublicUrl(String lang, String articleId) =>
      ReleaseAssets.publicUrlFor(languageArticlePath(lang, articleId));

  // ── Audio Sermons & Series ───────────────────────────────────────────────

  /// Audio catalog manifest listing all available audio series and topics.
  static List<String> audioCatalogUrls() =>
      ReleaseAssets.urlsFor('audio/catalog.json');

  /// Audio series tracklist manifest for a given series ID.
  static List<String> audioSeriesUrls(String seriesId) =>
      ReleaseAssets.urlsFor('audio/series/$seriesId.json');

  // ── Songs & Hymns ─────────────────────────────────────────────────────────

  /// Song catalog manifest listing all songs across collections/languages.
  static List<String> songsCatalogUrls() =>
      ReleaseAssets.urlsFor('songs/catalog.json');

  /// Lean song catalog (metadata only, no lyrics, ~350 KB).
  static List<String> songsCatalogLiteUrls() =>
      ReleaseAssets.urlsFor('songs/catalog_lite.json');

  /// Single song lyrics and transliteration (on-demand streaming, ~2 KB).
  static List<String> songItemUrls(String id) =>
      ReleaseAssets.urlsFor('songs/$id.json');

  /// Prebuilt SQLite catalog for offline browsing and rich FTS5 search.
  static List<String> songsSqliteUrls() =>
      ReleaseAssets.urlsFor('songs/songs.sqlite.gz');

  /// Per-language SQLite catalog for offline songs browsing and FTS5 search.
  static List<String> songsLanguageSqliteUrls(String lang) {
    final l = lang.trim().toLowerCase();
    if (l.isEmpty || l == 'all') return songsSqliteUrls();
    return ReleaseAssets.urlsFor('songs/$l/songs.sqlite.gz');
  }

  // ── Reader fonts ──────────────────────────────────────────────────────────

  /// Unified cross-platform font catalog (`fonts/catalog.json`).
  static List<String> fontCatalogUrls() =>
      ReleaseAssets.urlsFor('fonts/catalog.json');

  /// On-demand reader font file for an exact filename (e.g. `Literata-Regular.ttf`).
  static List<String> readerFontFileUrls(String fileName) =>
      ReleaseAssets.urlsFor('fonts/$fileName');

  /// On-demand reader font TTF for [familyName] (the resolved Google Fonts
  /// family, e.g. `Playfair Display`). Files are hosted in the releases repo,
  /// never bundled with the app.
  static List<String> readerFontUrls(String familyName) =>
      ReleaseAssets.urlsFor(
          'fonts/${familyName.replaceAll(' ', '_')}-Regular.ttf');

  // ── Repo manifest ─────────────────────────────────────────────────────────

  /// Top-level dataset manifest (versions, hashes, sizes).
  ///
  /// Source-first on purpose: a stale jsDelivr `@main` manifest would pin
  /// every asset to an old revision, so raw GitHub is authoritative here and
  /// the CDN is only a fallback.
  static List<String> manifestUrls() =>
      ReleaseAssets.sourceFirstUrlsFor('manifest.json');

  /// Post-update What's New release highlights.
  static List<String> whatsNewUrls() =>
      ReleaseAssets.urlsFor('whats_new.json');
}
