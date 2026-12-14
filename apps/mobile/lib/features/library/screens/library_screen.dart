import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/api/github_data_service.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/services/library_languages_controller.dart';
import '../../../shared/ui/hub_dashboard_card.dart';
import '../../../shared/ui/language_dropdown.dart';
import '../../../shared/ui/language_meta.dart';
import '../../articles/models/wftw_index_entry.dart';
import '../../articles/services/wftw_index_service.dart';
import '../../books/models/book.dart';
import '../../books/models/user_reading_progress.dart';
import '../../songs/models/song.dart';
import '../../songs/services/songs_catalog_service.dart';
import '../services/library_data_loader.dart';

/// Library Hub — surfaces the shared language selector, a pinned `Continue
/// Reading` hero card, and 3 clickable `HubDashboardCard`s (`Books`,
/// `Articles`, `Songbook`) pushing dedicated full-library views.
class LibraryScreen extends StatefulWidget {
  final LibraryDataLoader? loader;
  final ArticlesCatalogLoader? articlesLoader;
  final WftwIndexService? articlesService;
  final ArticlesLanguagesLoader? languagesLoader;
  final SongsCatalogLoader? songsLoader;
  final LibraryLanguagesController? langController;

  const LibraryScreen({
    super.key,
    this.loader,
    this.articlesLoader,
    this.articlesService,
    this.languagesLoader,
    this.songsLoader,
    this.langController,
  });

  @override
  State<LibraryScreen> createState() => _LibraryScreenState();
}

class _LibraryScreenState extends State<LibraryScreen> {
  late final LibraryDataLoader _loader;
  late final ArticlesCatalogLoader _articlesLoader;
  late final ArticlesLanguagesLoader? _languagesLoader;
  late final SongsCatalogLoader _songsLoader;
  late final LibraryLanguagesController _langController;
  late final bool _ownsLangController;

  List<Book> _recentBooks = const [];
  List<Book> _allBooks = const [];
  Map<String, UserReadingProgress> _progressMap = const {};
  List<WftwIndexEntry> _allArticles = const [];
  List<Song> _allSongs = const [];
  bool _isLoading = true;

  static const int _recentBookLimit = 10;

  @override
  void initState() {
    super.initState();
    _loader = widget.loader ?? BookServiceLibraryLoader();
    _articlesLoader =
        widget.articlesLoader ??
            () => (widget.articlesService ?? WftwIndexService()).getArticlesIndex();
    _languagesLoader = widget.languagesLoader;
    _songsLoader = widget.songsLoader ?? () => SongsCatalogService().getSongs();
    _ownsLangController = widget.langController != null &&
        widget.langController != LibraryLanguagesController.instance;
    _langController =
        (widget.langController ?? LibraryLanguagesController.instance)
          ..addListener(_onLanguagesChanged);
    _loadData();
  }

  @override
  void dispose() {
    _langController.removeListener(_onLanguagesChanged);
    if (_ownsLangController) {
      _langController.dispose();
    }
    super.dispose();
  }

  void _onLanguagesChanged() {
    if (!mounted) return;
    setState(() {});
  }

  void _announceLanguages(
    List<Book> books,
    List<WftwIndexEntry> articles,
    List<Song> songs,
  ) {
    final codes = <String>{};
    for (final b in books) {
      if (b.language.isNotEmpty) codes.add(b.language);
    }
    for (final a in articles) {
      if (a.lang.isNotEmpty) codes.add(a.lang);
    }
    for (final s in songs) {
      if (s.language.isNotEmpty) codes.add(s.language);
    }
    _langController.announceLanguages(codes);
  }

  Future<void> _refreshRecentProgress() async {
    try {
      final recentProgress = await _loader.getRecentProgress(
        limit: _recentBookLimit,
      );
      final progressMap = <String, UserReadingProgress>{};
      final recentBooks = <Book>[];
      for (final p in recentProgress) {
        progressMap[p.bookId] = p;
        final match = _allBooks.where((b) => b.id == p.bookId).firstOrNull;
        if (match != null) recentBooks.add(match);
      }
      if (mounted) {
        setState(() {
          _progressMap = progressMap;
          _recentBooks = recentBooks;
        });
      }
    } catch (_) {}
  }

  Future<void> _loadData() async {
    if (mounted) {
      setState(() => _isLoading = true);
    }
    List<Book> books = const [];
    List<Book> recentBooks = const [];
    Map<String, UserReadingProgress> progressMap = const {};

    try {
      await _loader.initialize();
      books = await _loader.getBooks();
      final recentProgress = await _loader.getRecentProgress(
        limit: _recentBookLimit,
      );

      final pMap = <String, UserReadingProgress>{};
      final rBooks = <Book>[];
      for (final p in recentProgress) {
        pMap[p.bookId] = p;
        final match = books.where((b) => b.id == p.bookId).firstOrNull;
        if (match != null) rBooks.add(match);
      }
      progressMap = pMap;
      recentBooks = rBooks;
    } catch (e) {
      debugPrint('Books shelf unavailable: $e');
    }

    if (mounted) {
      setState(() {
        _allBooks = books;
        _recentBooks = recentBooks;
        _progressMap = progressMap;
      });
    }

    final List<WftwIndexEntry> allArticles = [];
    try {
      allArticles.addAll(await _articlesLoader());
      if (_languagesLoader != null) {
        final languages = await _languagesLoader();
        for (final l in languages) {
          if (l.code.isNotEmpty) {
            LanguageMeta.registerLanguage(l.code, englishName: l.name);
          }
        }
      }
    } catch (e) {
      debugPrint('Articles shelf unavailable: $e');
    }

    final List<Song> allSongs = [];
    try {
      allSongs.addAll(await _songsLoader());
    } catch (e) {
      debugPrint('Songs shelf unavailable: $e');
    }

    if (!mounted) return;
    _announceLanguages(books, allArticles, allSongs);
    setState(() {
      _allArticles = allArticles;
      _allSongs = allSongs;
      _isLoading = false;
    });
  }

  Future<void> _resumeBook(
    Book book,
    UserReadingProgress? progress,
  ) async {
    final targetPage =
        (progress != null && progress.currentPage > 1) ? progress.currentPage : 1;
    final targetLine =
        (progress != null && progress.currentLine > 1) ? progress.currentLine : null;
    final lineParam = targetLine != null ? '&line=$targetLine' : '';
    await context.push('/books/${book.id}?page=$targetPage$lineParam');
    if (mounted) {
      _refreshRecentProgress();
    }
  }

  Future<void> _openBooks() async {
    await context.push('/books', extra: {'langController': _langController});
    if (mounted) {
      _refreshRecentProgress();
    }
  }

  void _openArticles() {
    context.push('/articles', extra: {'langController': _langController});
  }

  void _openSongs() {
    context.push('/songs', extra: {'langController': _langController});
  }

  String _canonical(String raw) => LanguageMeta.canonicalCode(raw);

  List<Book> _booksForLang(String code) => _allBooks
      .where((b) => _canonical(b.language) == code.toLowerCase())
      .toList();

  List<WftwIndexEntry> _articlesForLang(String code) => _allArticles
      .where((a) => _canonical(a.lang) == code.toLowerCase())
      .toList();

  List<Song> _songsForLang(String code) => _allSongs
      .where((s) => _canonical(s.language) == code.toLowerCase())
      .toList();

  int get _allItemCount =>
      _allBooks.length + _allArticles.length + _allSongs.length;

  List<Book> get _catalogBooksForLanguage {
    final state = _langController.state;
    if (state.isAllLanguages) return _allBooks;
    return _allBooks.where((b) => state.includes(b.language)).toList();
  }

  List<WftwIndexEntry> get _articlesForLanguage {
    final state = _langController.state;
    if (state.isAllLanguages) return _allArticles;
    return _allArticles.where((a) => state.includes(a.lang)).toList();
  }

  List<Song> get _songsForLanguage {
    final state = _langController.state;
    if (state.isAllLanguages) return _allSongs;
    return _allSongs.where((s) => state.includes(s.language)).toList();
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;

    return Scaffold(
      backgroundColor: tokens.background,
      appBar: AppBar(
        automaticallyImplyLeading: false,
        titleSpacing: 16,
        backgroundColor: tokens.background,
        elevation: 0,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Library',
              style: TextStyle(
                color: tokens.onSurface,
                fontWeight: FontWeight.bold,
                fontSize: 18,
              ),
            ),
            Text(
              'Books • Articles • Songbook',
              style: TextStyle(color: tokens.onSurfaceMuted, fontSize: 13),
            ),
          ],
        ),
        actions: [
          IconButton(
            icon: Icon(Icons.refresh, color: tokens.onSurfaceMuted, size: 21),
            tooltip: 'Refresh library',
            onPressed: _loadData,
          ),
        ],
      ),
      body: Column(
        children: [
          if (_isLoading && _allBooks.isEmpty)
            LinearProgressIndicator(
              minHeight: 2,
              color: tokens.accent,
              backgroundColor: tokens.surfaceVariant,
            ),
          Expanded(
            child: MaxWidthBox(
              maxWidth: 1080,
              child: RefreshIndicator(
                onRefresh: _loadData,
                color: tokens.accent,
                child: ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.only(bottom: 40),
                  children: [
                    _buildLanguageFilter(tokens),
                    _buildContinueReadingCard(tokens),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
                      child: _buildDashboardCards(context, tokens),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildLanguageFilter(AppTokens tokens) {
    final state = _langController.state;
    if (state.availableLanguages.length <= 1) return const SizedBox.shrink();

    final itemCounts = <String, int>{'All': _allItemCount};
    for (final code in state.availableLanguages) {
      if (code.toLowerCase() == 'all') continue;
      itemCounts[code] = _booksForLang(code).length +
          _articlesForLang(code).length +
          _songsForLang(code).length;
    }
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
      child: LanguageDropdown(
        selectedLanguages: state.selectedLanguages,
        availableLanguages: state.availableLanguages,
        itemCounts: itemCounts,
        onLanguagesSelected: _langController.selectLanguages,
        itemNoun: 'items',
        headerTitle: 'Library Languages',
      ),
    );
  }

  Widget _buildContinueReadingCard(AppTokens tokens) {
    final recentBook = _recentBooks.firstOrNull;
    if (recentBook == null) return const SizedBox.shrink();

    final theme = Theme.of(context);
    final progress = _progressMap[recentBook.id];
    final langState = _langController.state;
    final differsFromFilter = !langState.includes(recentBook.language);
    final currentPage = progress?.currentPage ?? 1;
    final completion = (progress?.completionPercent ?? 0.0).clamp(0.0, 1.0);

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
      child: Material(
        color: tokens.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: tokens.surfaceBorder, width: 1),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => _resumeBook(recentBook, progress),
          borderRadius: BorderRadius.circular(16),
          child: Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.centerLeft,
                end: Alignment.centerRight,
                colors: [
                  tokens.surfaceElevated,
                  tokens.surfaceVariant,
                ],
              ),
            ),
            child: Row(
              children: [
                ClipRRect(
                  borderRadius: BorderRadius.circular(10),
                  child: Container(
                    width: 48,
                    height: 68,
                    color: tokens.surfaceVariant,
                    child: recentBook.coverFile.isNotEmpty
                        ? CachedNetworkImage(
                            imageUrl: GitHubDataService.bookCoverUrl(
                              recentBook.coverFile,
                            ),
                            fit: BoxFit.cover,
                            errorWidget: (_, __, ___) => Icon(
                              Icons.menu_book_rounded,
                              color: tokens.accent,
                              size: 24,
                            ),
                          )
                        : Icon(
                            Icons.menu_book_rounded,
                            color: tokens.accent,
                            size: 24,
                          ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Flexible(
                            child: Text(
                              'Continue Reading',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: theme.textTheme.labelSmall?.copyWith(
                                color: tokens.onSurfaceMuted,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                          if (differsFromFilter &&
                              recentBook.language.isNotEmpty) ...[
                            const SizedBox(width: 6),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 5,
                                vertical: 1,
                              ),
                              decoration: BoxDecoration(
                                color: tokens.surface,
                                borderRadius: BorderRadius.circular(4),
                                border: Border.all(color: tokens.surfaceBorder),
                              ),
                              child: Text(
                                LanguageMeta.fromCode(recentBook.language)
                                    .shortLabel,
                                style: theme.textTheme.labelSmall?.copyWith(
                                  fontSize: 10,
                                  color: tokens.onSurfaceMuted,
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                      const SizedBox(height: 2),
                      Text(
                        recentBook.title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          fontWeight: FontWeight.bold,
                          color: tokens.onSurface,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        'Page $currentPage of ${recentBook.totalPages}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: tokens.onSurfaceMuted,
                        ),
                      ),
                      const SizedBox(height: 6),
                      ClipRRect(
                        borderRadius: BorderRadius.circular(4),
                        child: SizedBox(
                          height: 5,
                          child: LinearProgressIndicator(
                            value: completion,
                            backgroundColor: tokens.surface,
                            valueColor:
                                AlwaysStoppedAnimation<Color>(tokens.accent),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 12),
                FilledButton(
                  style: FilledButton.styleFrom(
                    backgroundColor: tokens.accent,
                    foregroundColor: theme.colorScheme.onPrimary,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 8,
                    ),
                    minimumSize: const Size(0, 36),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(10),
                    ),
                  ),
                  onPressed: () => _resumeBook(recentBook, progress),
                  child: const Text(
                    'Resume',
                    style: TextStyle(fontWeight: FontWeight.w600),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildDashboardCards(BuildContext context, AppTokens tokens) {
    final books = _catalogBooksForLanguage;
    final articles = _articlesForLanguage;
    final songs = _songsForLanguage;
    final inProgressBooks = _recentBooks
        .where((b) => _langController.state.includes(b.language))
        .length;

    final cards = [
      HubDashboardCard(
        icon: Icons.collections_bookmark_outlined,
        title: 'Books',
        kpiSubtitle:
            '${books.length} ${books.length == 1 ? 'Book' : 'Books'}${inProgressBooks > 0 ? ' · $inProgressBooks In Progress' : ''}',
        highlightText:
            books.isNotEmpty ? books.first.title : 'Explore the Books catalog',
        statusBadge: inProgressBooks > 0 ? '$inProgressBooks Active' : null,
        tags: [if (books.isNotEmpty) 'Offline & Reader'],
        onTap: _openBooks,
      ),
      HubDashboardCard(
        icon: Icons.article_outlined,
        title: 'Articles',
        kpiSubtitle:
            '${articles.length} ${articles.length == 1 ? 'Article' : 'Articles'}',
        highlightText: articles.isNotEmpty
            ? articles.first.title
            : 'No articles for the selected language',
        tags: const ['Word for the Week'],
        onTap: _openArticles,
      ),
      HubDashboardCard(
        icon: Icons.lyrics_outlined,
        title: 'Songbook',
        kpiSubtitle:
            '${songs.length} ${songs.length == 1 ? 'Song' : 'Songs'}',
        highlightText: songs.isNotEmpty
            ? songs.first.title
            : 'No songs for the selected language',
        tags: const ['Lyrics'],
        onTap: _openSongs,
      ),
    ];

    return HubCardGrid(cards: cards);
  }
}
