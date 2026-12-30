import 'dart:async';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../../shared/ui/pill_search_field.dart';
import '../../../core/api/github_data_service.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/services/library_languages_controller.dart';
import '../../../shared/ui/library_language_chips.dart';
import '../../../shared/services/library_page_languages.dart';
import '../models/book.dart';
import '../models/book_language_meta.dart';
import '../models/user_reading_progress.dart';
import '../services/book_service.dart';
import '../services/book_subject_groups.dart';
import '../widgets/book_card.dart';
import '../widgets/book_subject_header.dart';
import '../widgets/book_download_single_sheet.dart';
import '../widgets/book_options_sheet.dart';
import '../../../shared/tutorials/pop_up_help_fab.dart';
import '../../../shared/tutorials/tutorial_clip.dart';
import '../../../shared/tutorials/tutorial_prompt_controller.dart';

/// Screen displaying the Books Library organized by subject groups with search,
/// individual book on-demand downloading, and recent reading progress.
///
/// Language filtering reads the shared [LibraryLanguagesController], making
/// books part of the app-wide single language source of truth. When no
/// controller is supplied (route-pushed), one is created and disposed here.
class BooksCatalogScreen extends StatefulWidget {
  final LibraryLanguagesController? langController;
  final BookService? bookService;

  const BooksCatalogScreen({super.key, this.langController, this.bookService});

  @override
  State<BooksCatalogScreen> createState() => _BooksCatalogScreenState();
}

class _BooksCatalogScreenState extends State<BooksCatalogScreen> {
  late final BookService _bookService = widget.bookService ?? BookService.instance;
  final TextEditingController _searchController = TextEditingController();

  late final LibraryLanguagesController _langController;
  late final LibraryPageLanguages _pageLanguages;
  Timer? _searchDebounceTimer;

  List<Book> _allBooks = [];
  List<Book> _books = [];
  Map<String, List<Book>> _booksBySubject = {};
  Map<String, UserReadingProgress> _progressMap = {};
  List<Book> _recentBooks = [];
  Set<String> _installedBookIds = {};
  int _totalBooksCount = 0;

  bool _isLoading = true;
  String _searchQuery = '';
  bool _viewBySubjects = true;

  static const String _prefKeyViewBySubjects = 'books_catalog_view_by_subjects';

  late final TutorialPromptController _tutorialController =
      TutorialPromptController(clip: TutorialClip.books);

  @override
  void initState() {
    super.initState();
    _langController = widget.langController ?? LibraryLanguagesController.instance;
    _pageLanguages = LibraryPageLanguages(_langController)
      ..addListener(_onLanguagesChanged);
    _bookService.addListener(_onServiceUpdate);
    _loadSavedPrefs();
    _tutorialController.initialize();
  }

  @override
  void dispose() {
    _searchDebounceTimer?.cancel();
    _pageLanguages.dispose();
    _bookService.removeListener(_onServiceUpdate);
    _searchController.dispose();
    _tutorialController.dispose();
    super.dispose();
  }

  void _onLanguagesChanged() {
    if (mounted) {
      _applyFilters();
    }
  }

  void _onServiceUpdate() {
    if (mounted) setState(() {});
  }

  Future<void> _loadSavedPrefs() async {
    final prefs = await SharedPreferences.getInstance();
    final savedViewBySubjects = prefs.getBool(_prefKeyViewBySubjects) ?? true;

    if (mounted) {
      setState(() {
        _viewBySubjects = savedViewBySubjects;
      });
    }
    _loadCatalog();
  }

  Future<void> _loadCatalog() async {
    setState(() => _isLoading = true);
    await _bookService.initialize();

    final installedIds = await _bookService.getInstalledBookIds();
    final allBooks = await _bookService.getBooks();
    final recentProgress = await _bookService.getRecentProgress(limit: 5);

    final languages = allBooks.map((book) => book.language).toList();
    if (!mounted) return;
    _pageLanguages.setCatalogue(languages);
    _langController.announceLanguages(languages);

    final progressMap = <String, UserReadingProgress>{};
    for (final p in recentProgress) {
      progressMap[p.bookId] = p;
    }

    final recentBooks = <Book>[];
    for (final p in recentProgress) {
      final match = allBooks.where((b) => b.id == p.bookId).firstOrNull;
      if (match != null) recentBooks.add(match);
    }

    if (mounted) {
      _allBooks = allBooks;
      _installedBookIds = installedIds;
      _progressMap = progressMap;
      _recentBooks = recentBooks;
      _applyFilters(setLoadingFalse: true);
    }
  }

  void _applyFilters({bool setLoadingFalse = false}) {
    final langState = _pageLanguages.effective;
    final langFilteredBooks =
        _allBooks.where((b) => langState.includes(b.language)).toList();
    final books = langFilteredBooks.where((b) {
      if (_searchQuery.isNotEmpty) {
        final q = _searchQuery.toLowerCase();
        final matches = b.title.toLowerCase().contains(q) ||
            b.author.toLowerCase().contains(q) ||
            b.subject.toLowerCase().contains(q) ||
            b.categories.any((c) => c.toLowerCase().contains(q));
        if (!matches) return false;
      }
      return true;
    }).toList();

    final map = groupBooksBySubject(books);

    if (mounted) {
      setState(() {
        _books = books;
        _booksBySubject = map;
        _totalBooksCount = langFilteredBooks.length;
        if (setLoadingFalse) {
          _isLoading = false;
        }
      });
    }
  }

  Future<void> _promptDownloadSingleBook(Book book) async {
    final langState = _pageLanguages.effective;
    final isAll = langState.isAllLanguages;
    final downloadAllLabel =
        (isAll || langState.selectedLanguages.length > 1)
            ? (_allBooks.isNotEmpty
                ? 'Download All ${_allBooks.length} Books'
                : 'Download All Books')
            : 'Download All ${BookLanguageMeta.fromCode(langState.selectedLanguages.first).englishName} Books';

    final confirmed = await BookDownloadSingleSheet.show(
      context,
      book: book,
      downloadAllLabel: downloadAllLabel,
      onDownloadAll: () {
        _startDownloadAll(
          language: isAll || langState.selectedLanguages.length > 1
              ? null
              : langState.selectedLanguages.first,
        );
      },
    );

    if (confirmed == true && mounted) {
      final success = await _bookService.downloadSingleBook(book.id,
          language: book.language);
      if (success && mounted) {
        setState(() {
          _installedBookIds.add(book.id);
        });
        _openReader(book);
      } else if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
              content: Text(
                  'Failed to download "${book.title}". Please check internet connection.')),
        );
      }
    }
  }

  Future<void> _startDownloadAll({String? language}) async {
    final success = await _bookService.downloadAndInstall(language: language);
    if (success) {
      await _loadCatalog();
      if (mounted) {
        final count = _installedBookIds.length;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
              content: Text('Books library installed offline ($count books)!')),
        );
      }
    } else if (mounted && _bookService.lastError != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Download failed: ${_bookService.lastError}')),
      );
    }
  }

  void _showBookOptions(Book book) {
    final isInstalled = _installedBookIds.contains(book.id);

    BookOptionsSheet.show(
      context,
      book: book,
      isInstalled: isInstalled,
      onRemoveDownload: () async {
        await _bookService.removeBookDownload(book.id);
        if (mounted) {
          setState(() {
            _installedBookIds.remove(book.id);
          });
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
                content: Text(
                    'Removed "${book.title}" from storage.')),
          );
        }
      },
      onDownload: () => _promptDownloadSingleBook(book),
    );
  }

  void _openReader(Book book, {int? initialPage, int? initialLine}) async {
    final progress = _progressMap[book.id];
    int targetPage = 1;
    int? targetLine = initialLine;

    if (initialPage != null) {
      targetPage = initialPage;
    } else if (progress != null && progress.currentPage > 1) {
      final tokens = context.tokens;
      final shouldResume = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          backgroundColor: tokens.surface,
          title: Text('Resume Reading?',
              style: TextStyle(color: tokens.onSurface)),
          content: Text(
            'You were previously on page ${progress.currentPage}. Would you like to resume from where you left off or start over from the beginning?',
            style: TextStyle(color: tokens.onSurfaceMuted),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: Text('Start Over',
                  style: TextStyle(color: tokens.onSurfaceMuted)),
            ),
            FilledButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              style: FilledButton.styleFrom(
                backgroundColor: tokens.accentText,
                foregroundColor: AppTokens.foregroundOn(tokens.accentText),
              ),
              child: const Text('Resume'),
            ),
          ],
        ),
      );

      if (shouldResume == null) return; // User cancelled
      targetPage = shouldResume ? progress.currentPage : 1;
      targetLine = shouldResume ? progress.currentLine : 1;
    }

    final lineParam = (targetLine != null && targetLine > 1) ? '&line=$targetLine' : '';
    await context.push(
      '/books/${book.id}?page=$targetPage$lineParam',
    );

    // Refresh progress on return without reloading full catalog
    final recentProgress = await _bookService.getRecentProgress(limit: 5);
    final progressMap = <String, UserReadingProgress>{};
    for (final p in recentProgress) {
      progressMap[p.bookId] = p;
    }
    final recentBooks = <Book>[];
    for (final p in recentProgress) {
      final match = _allBooks.where((b) => b.id == p.bookId).firstOrNull;
      if (match != null) recentBooks.add(match);
    }
    if (mounted) {
      setState(() {
        _progressMap = progressMap;
        _recentBooks = recentBooks;
      });
    }
  }

  Widget _buildSearchBar() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
      child: PillSearchField(
        controller: _searchController,
        label: 'Search books',
        hintText: _totalBooksCount > 0
            ? 'Search $_totalBooksCount books by title, author, or subject...'
            : 'Search by title, author, or subject...',
        onClear: () {
          _searchDebounceTimer?.cancel();
          setState(() => _searchQuery = '');
          _applyFilters();
        },
        onChanged: (val) {
          _searchDebounceTimer?.cancel();
          _searchDebounceTimer = Timer(const Duration(milliseconds: 250), () {
            if (mounted) {
              setState(() => _searchQuery = val);
              _applyFilters();
            }
          });
        },
      ),
    );
  }

  Widget _buildContinueReading(AppTokens tokens) {
    if (_recentBooks.isEmpty || _searchQuery.isNotEmpty) {
      return const SizedBox.shrink();
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
          child: Row(
            children: [
              Icon(Icons.history_rounded, size: 17, color: tokens.accentText),
              const SizedBox(width: 6),
              Text(
                'Continue Reading',
                style: TextStyle(
                  color: tokens.onSurface,
                  fontWeight: FontWeight.bold,
                  fontSize: 14.5,
                ),
              ),
            ],
          ),
        ),
        SizedBox(
          height: 120.0 +
              (MediaQuery.textScalerOf(context).scale(1.0).clamp(1.0, 2.0) - 1.0) *
                  40,
          child: ListView.builder(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            scrollDirection: Axis.horizontal,
            itemCount: _recentBooks.length,
            itemBuilder: (context, index) {
              final book = _recentBooks[index];
              final progress = _progressMap[book.id];
              final percent = progress?.completionPercent ?? 0.0;

              return Container(
                width: 240,
                margin: const EdgeInsets.only(right: 12),
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: tokens.surfaceVariant,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: tokens.surfaceBorder),
                ),
                child: InkWell(
                  onTap: () => _openReader(book),
                  child: Row(
                    children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(6),
                        child: Container(
                          width: 48,
                          height: 72,
                          color: tokens.surface,
                          child: book.coverFile.isNotEmpty
                              ? CachedNetworkImage(
                                  imageUrl: GitHubDataService.bookCoverUrl(
                                      book.coverFile),
                                  fit: BoxFit.cover,
                                  placeholder: (_, __) =>
                                      Container(color: tokens.surface),
                                  errorWidget: (context, url, error) => Icon(
                                      Icons.menu_book,
                                      color: tokens.accentText,
                                      size: 22),
                                )
                              : Icon(Icons.menu_book,
                                  color: tokens.accentText, size: 22),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Text(
                              book.title,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                color: tokens.onSurface,
                                fontWeight: FontWeight.bold,
                                fontSize: 13.5,
                              ),
                            ),
                            const SizedBox(height: 3),
                            Text(
                              '${book.author} • p. ${progress?.currentPage ?? 1}/${book.totalPages}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                color: tokens.onSurfaceMuted,
                                fontSize: 12.5,
                              ),
                            ),
                            const SizedBox(height: 5),
                            ClipRRect(
                              borderRadius: BorderRadius.circular(3),
                              child: LinearProgressIndicator(
                                value: percent,
                                minHeight: 3.5,
                                backgroundColor: tokens.surface,
                                valueColor: AlwaysStoppedAnimation<Color>(
                                    tokens.accent),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              );
            },
          ),
        ),
        const SizedBox(height: 10),
      ],
    );
  }

  Widget _buildSubjectShelf(
      String subject, List<Book> books, AppTokens tokens) {
    if (books.isEmpty) return const SizedBox.shrink();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        BookSubjectHeader(subject: subject, count: books.length),
        SizedBox(
          height: 255.0 +
              (MediaQuery.textScalerOf(context).scale(1.0).clamp(1.0, 2.0) - 1.0) *
                  55,
          child: ListView.builder(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            scrollDirection: Axis.horizontal,
            itemCount: books.length,
            itemBuilder: (context, index) {
              final book = books[index];
              final isInstalled = _installedBookIds.contains(book.id);
              final isDownloading = _bookService.isBookDownloading(book.id);

              return Container(
                width: 140,
                margin: const EdgeInsets.only(right: 12),
                child: GestureDetector(
                  onLongPress: () => _showBookOptions(book),
                  child: BookCard(
                    book: book,
                    progress: _progressMap[book.id],
                    isInstalled: isInstalled,
                    isDownloading: isDownloading,
                    onTap: () => _openReader(book),
                  ),
                ),
              );
            },
          ),
        ),
        const SizedBox(height: 8),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;

    return Scaffold(
      backgroundColor: tokens.background,
      appBar: AppBar(
        automaticallyImplyLeading: false,
        backgroundColor: tokens.background,
        elevation: 0,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Books Library',
              style: TextStyle(
                color: tokens.onSurface,
                fontWeight: FontWeight.bold,
                fontSize: 18,
              ),
            ),
            Text(
              _totalBooksCount > 0
                  ? '$_totalBooksCount Books • Zac Poonen'
                  : 'Books Library • Zac Poonen',
              style: TextStyle(
                color: tokens.onSurfaceMuted,
                fontSize: 12.5,
              ),
            ),
          ],
        ),
        actions: needsCollapsedActions(MediaQuery.sizeOf(context).width)
            ? [
                PopupMenuButton<String>(
                  icon: Icon(Icons.more_vert, color: tokens.onSurfaceMuted),
                  tooltip: 'More',
                  onSelected: (value) {
                    switch (value) {
                      case 'downloads':
                        context
                            .push('/downloads?tab=books')
                            .then((_) => _loadCatalog());
                        break;
                      case 'view':
                        final newVal = !_viewBySubjects;
                        setState(() => _viewBySubjects = newVal);
                        SharedPreferences.getInstance().then(
                            (p) => p.setBool(_prefKeyViewBySubjects, newVal));
                        break;
                      case 'refresh':
                        _loadCatalog();
                        break;
                    }
                  },
                  itemBuilder: (context) => const [
                    PopupMenuItem(
                      value: 'downloads',
                      child: ListTile(
                        leading: Icon(Icons.download_for_offline_rounded),
                        title: Text('Offline Downloads'),
                        contentPadding: EdgeInsets.zero,
                      ),
                    ),
                    PopupMenuItem(
                      value: 'view',
                      child: ListTile(
                        leading: Icon(Icons.grid_view_rounded),
                        title: Text('Toggle Layout'),
                        contentPadding: EdgeInsets.zero,
                      ),
                    ),
                    PopupMenuItem(
                      value: 'refresh',
                      child: ListTile(
                        leading: Icon(Icons.refresh),
                        title: Text('Refresh'),
                        contentPadding: EdgeInsets.zero,
                      ),
                    ),
                  ],
                ),
              ]
            : [
                IconButton(
                  icon: Icon(
                    Icons.download_for_offline_rounded,
                    color: tokens.onSurfaceMuted,
                    size: 21,
                  ),
                  tooltip: 'Offline Downloads & Commentaries',
                  onPressed: () {
                    context
                        .push('/downloads?tab=books')
                        .then((_) => _loadCatalog());
                  },
                ),
                IconButton(
                  icon: Icon(
                    _viewBySubjects
                        ? Icons.grid_view_rounded
                        : Icons.view_agenda_rounded,
                    color: tokens.onSurfaceMuted,
                    size: 21,
                  ),
                  tooltip:
                      _viewBySubjects ? 'Show subject grid' : 'Show subject shelves',
                  onPressed: () {
                    final newVal = !_viewBySubjects;
                    setState(() => _viewBySubjects = newVal);
                    SharedPreferences.getInstance()
                        .then((p) => p.setBool(_prefKeyViewBySubjects, newVal));
                  },
                ),
                IconButton(
                  icon: Icon(Icons.refresh,
                      color: tokens.onSurfaceMuted, size: 21),
                  tooltip: 'Refresh library',
                  onPressed: _loadCatalog,
                ),
              ],
      ),
      body: MaxWidthBox(
        maxWidth: 1080,
        child: _isLoading
            ? Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    CircularProgressIndicator(color: tokens.accent),
                    const SizedBox(height: 16),
                    Text(
                      'Loading books catalog...',
                      style:
                          TextStyle(color: tokens.onSurfaceMuted, fontSize: 14),
                    ),
                  ],
                ),
              )
            : RefreshIndicator(
                onRefresh: _loadCatalog,
                color: tokens.accent,
                child: CustomScrollView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  slivers: [
                    SliverToBoxAdapter(
                      child: _buildSearchBar(),
                    ),
                    SliverToBoxAdapter(
                      child: LibraryLanguageChips(languages: _pageLanguages),
                    ),
                    const SliverToBoxAdapter(
                      child: SizedBox(height: 8),
                    ),
                    SliverToBoxAdapter(
                      child: _buildContinueReading(tokens),
                    ),

                    if (_books.isEmpty)
                      SliverFillRemaining(
                        hasScrollBody: false,
                        child: Center(
                          child: Padding(
                            padding: const EdgeInsets.all(24.0),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(Icons.search_off_rounded,
                                    size: 40, color: tokens.onSurfaceMuted),
                                const SizedBox(height: 12),
                                Text(
                                  _searchQuery.isNotEmpty
                                      ? 'No books match "$_searchQuery".'
                                      : 'No books found for the selected languages.',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                      color: tokens.onSurfaceMuted,
                                      fontSize: 14),
                                ),
                              ],
                            ),
                          ),
                        ),
                      )
                    // If browsing all books with subjects view enabled:
                    else if (_viewBySubjects && _searchQuery.isEmpty) ...[
                      for (final entry in _booksBySubject.entries)
                        SliverToBoxAdapter(
                          child:
                              _buildSubjectShelf(entry.key, entry.value, tokens),
                        ),
                      SliverToBoxAdapter(
                        child: SizedBox(
                          height: MediaQuery.paddingOf(context).bottom + 24,
                        ),
                      ),
                    ] else ...[
                      // Search results and grid browsing retain subject sections.
                      for (final entry in _booksBySubject.entries) ...[
                        SliverToBoxAdapter(
                          child: BookSubjectHeader(
                            subject: entry.key,
                            count: entry.value.length,
                          ),
                        ),
                        SliverPadding(
                          padding: const EdgeInsets.fromLTRB(
                            16,
                            8,
                            16,
                            16,
                          ),
                          sliver: SliverGrid(
                            gridDelegate:
                                SliverGridDelegateWithMaxCrossAxisExtent(
                              maxCrossAxisExtent: 170,
                              mainAxisSpacing: 16,
                              crossAxisSpacing: 14,
                              childAspectRatio: 0.58 /
                                  MediaQuery.textScalerOf(context)
                                      .scale(1.0)
                                      .clamp(1.0, 1.8),
                            ),
                            delegate: SliverChildBuilderDelegate(
                              (context, index) {
                                final book = entry.value[index];
                                final isInstalled =
                                    _installedBookIds.contains(book.id);
                                final isDownloading =
                                    _bookService.isBookDownloading(book.id);

                                return GestureDetector(
                                  onLongPress: () => _showBookOptions(book),
                                  child: BookCard(
                                    book: book,
                                    progress: _progressMap[book.id],
                                    isInstalled: isInstalled,
                                    isDownloading: isDownloading,
                                    onTap: () => _openReader(book),
                                  ),
                                );
                              },
                              childCount: entry.value.length,
                            ),
                          ),
                        ),
                      ],
                      SliverToBoxAdapter(
                        child: SizedBox(height: MediaQuery.paddingOf(context).bottom + 8),
                      ),
                    ],
                  ],
                ),
              ),
      ),
      floatingActionButton: PopUpHelpFab(controller: _tutorialController),
    );
  }
}
