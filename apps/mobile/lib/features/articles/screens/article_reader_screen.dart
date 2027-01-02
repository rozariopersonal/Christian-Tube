import 'dart:async';

import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile/core/layout/adaptivity.dart';
import 'package:mobile/core/api/github_data_service.dart';
import 'package:mobile/core/layout/content_width.dart';
import 'package:mobile/core/link/deep_link_service.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/core/services/ai_search_launcher.dart';
import 'package:mobile/features/bible/widgets/verse_action_bar.dart';
import 'package:mobile/features/books/models/book_highlight.dart';
import 'package:mobile/features/books/services/book_service.dart';
import 'package:mobile/features/books/services/scripture_ref_parser.dart';
import 'package:mobile/features/books/widgets/scripture_verse_popup.dart';
import 'package:mobile/features/engines/scripture/models/scripture_theme_state.dart';
import 'package:mobile/features/engines/scripture/services/book_name_service.dart';
import 'package:mobile/l10n/app_localizations.dart';
import 'package:mobile/shared/annotations/user_item.dart';
import 'package:mobile/shared/models/note.dart';
import 'package:mobile/shared/services/highlight_usage_service.dart';
import 'package:mobile/shared/services/note_service.dart';
import 'package:mobile/shared/services/reader_appearance.dart';
import 'package:mobile/shared/services/reader_fonts_service.dart';
import 'package:mobile/shared/ui/app_staggered_entrance.dart';
import 'package:mobile/shared/services/reader_sentence_ranges.dart';
import 'package:mobile/shared/ui/reader_appearance_sheet.dart';
import 'package:mobile/shared/ui/text_range_highlight_layer.dart';
import 'package:mobile/shared/ui/widgets/reader_appearance_action_button.dart';
import 'package:share_plus/share_plus.dart';
import 'package:uuid/uuid.dart';

import '../controllers/article_reader_controller.dart';
import '../models/article_data.dart';
import '../models/article_notice_target.dart';
import '../models/wftw_index_entry.dart';
import '../services/article_collections.dart';
import '../services/article_share_text.dart';
import '../services/article_sync_service.dart';
import '../widgets/article_reader_actions.dart';

class ArticleReaderScreen extends StatefulWidget {
  final String articleId;
  final String lang;
  final String? initialTitle;
  final ArticleNoticeTarget? noticeTarget;
  final ArticleSyncService? syncService;

  const ArticleReaderScreen({
    super.key,
    required this.articleId,
    this.lang = 'en',
    this.initialTitle,
    this.noticeTarget,
    this.syncService,
  });

  @override
  State<ArticleReaderScreen> createState() => _ArticleReaderScreenState();
}

typedef _SelectedArticleSentence = ({int lineIndex, TextRange range, String text});

class _ArticleReaderScreenState extends State<ArticleReaderScreen> {
  Timer? _positionTimer;
  VoidCallback? _pendingPosition;
  bool _restoring = true;
  bool _collectionStarted = false;
  String get _collectionKey =>
      ArticleCollections.instance.key(widget.lang, widget.articleId);
  late ArticleReaderController _controller;
  final ScrollController _scrollController = ScrollController();
  final ValueNotifier<double> _readProgress = ValueNotifier<double>(0.0);
  final GlobalKey<ScaffoldState> _scaffoldKey = GlobalKey<ScaffoldState>();
  PersistentBottomSheetController? _selectionSheetController;
  final ValueNotifier<int> _selectionVersion = ValueNotifier<int>(0);
  bool _isChromeHidden = false;
  double _lastScrollOffset = 0;
  final Map<String, _SelectedArticleSentence> _selectedSentences = {};
  List<BookHighlight> _articleHighlights = const [];
  int _highlightLoadEpoch = 0;
  Map<String, String> _articleNotes = const {};

  // Memoized ScriptureRefParser tokenization per loaded ArticleData instance.
  ArticleData? _tokenizedArticle;
  final Map<int, List<ScriptureSpanToken>> _tokenCache = {};

  String get _articleScope => 'article_${widget.articleId}_${widget.lang}';

  @override
  void initState() {
    super.initState();
    _scrollController.addListener(_updateReadProgress);
    _scrollController.addListener(_handleScrollChrome);
    _controller = _createController();
    _controller.addListener(_restoreCollection);
    _loadArticleHighlights();
    ReaderFontsService.instance.addListener(_onFontsChanged);

    // Load localized book names so scripture references in the article's
    // language resolve to tappable verse popups.
    BookNameService().ensureLoaded().then((_) {
      ScriptureRefParser.refreshRuntimeBookNumbers();
      _tokenCache.clear();
      if (mounted) setState(() {});
    });
  }

  ArticleReaderController _createController() {
    final c = ArticleReaderController(
      widget.articleId,
      lang: widget.lang,
      noticeTarget: widget.noticeTarget,
      syncService: widget.syncService,
    );
    c.appearance.addListener(_onAppearanceChanged);
    return c;
  }

  Future<void> _restoreCollection() async {
    if (_collectionStarted ||
        _controller.state.article == null ||
        _controller.state.isLoading) return;
    _collectionStarted = true;
    unawaited(_loadArticleNotes());
    final controller = _controller;
    _restoring = false;
    final c = ArticleCollections.instance;
    await c.ready;
    if (!mounted || controller != _controller) return;
    c.start(_collectionKey);
    final p =
        ((c.state(_collectionKey)['progress'] as Map?)?['percent'] as num? ?? 0)
            .toDouble();
    _restoring = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (_scrollController.hasClients) {
        final max = _scrollController.position.maxScrollExtent;
        _scrollController.jumpTo(max * p / 100);
        if (max <= 0)
          ArticleCollections.instance.position(_collectionKey, 100, 0);
      }
      _restoring = false;
    });
  }

  @override
  void didUpdateWidget(covariant ArticleReaderScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.articleId != widget.articleId ||
        oldWidget.lang != widget.lang ||
        oldWidget.noticeTarget?.revision != widget.noticeTarget?.revision ||
        (oldWidget.noticeTarget == null) != (widget.noticeTarget == null)) {
      _flushPosition();
      _clearSelection(notifySheet: true);
      _tokenCache.clear();
      _tokenizedArticle = null;
      _readProgress.value = 0.0;
      _controller.appearance.removeListener(_onAppearanceChanged);
      _controller.removeListener(_restoreCollection);
      _controller.dispose();
      _restoring = true;
      _collectionStarted = false;
      _controller = _createController();
      _controller.addListener(_restoreCollection);
      ++_highlightLoadEpoch;
      _articleHighlights = const [];
      _loadArticleHighlights();
    }
  }

  @override
  void dispose() {
    _flushPosition();
    _controller.removeListener(_restoreCollection);
    _scrollController.removeListener(_updateReadProgress);
    _controller.appearance.removeListener(_onAppearanceChanged);
    ReaderFontsService.instance.removeListener(_onFontsChanged);
    _scrollController.dispose();
    _readProgress.dispose();
    _selectionVersion.dispose();
    _controller.dispose();
    super.dispose();
  }

  void _flushPosition() {
    _positionTimer?.cancel();
    final pending = _pendingPosition;
    _pendingPosition = null;
    pending?.call();
  }

  void _handleScrollChrome() {
    if (!_scrollController.hasClients) return;
    final offset = _scrollController.position.pixels;
    final delta = offset - _lastScrollOffset;
    _lastScrollOffset = offset;

    if (offset <= 16) {
      if (_isChromeHidden) {
        setState(() => _isChromeHidden = false);
      }
      return;
    }

    if (delta > 12 && !_isChromeHidden) {
      setState(() => _isChromeHidden = true);
    } else if (delta < -12 && _isChromeHidden) {
      setState(() => _isChromeHidden = false);
    }
  }

  void _updateReadProgress() {
    if (!_scrollController.hasClients) return;
    final maxExtent = _scrollController.position.maxScrollExtent;
    final next = maxExtent > 0
        ? (_scrollController.offset / maxExtent).clamp(0.0, 1.0)
        : 0.0;
    if ((next - _readProgress.value).abs() > 0.005 ||
        next == 0.0 ||
        next == 1.0) {
      _readProgress.value = next;
    }
    if (_restoring || _controller.state.article == null || maxExtent <= 0)
      return;
    final key = _collectionKey;
    final offset = _scrollController.offset;
    final percent =
        offset >= maxExtent - 2 ? 100.0 : (next * 100).clamp(0.0, 99.9);
    _positionTimer?.cancel();
    _pendingPosition = () {
      ArticleCollections.instance.position(
        key,
        percent,
        offset.round().clamp(0, 2147483647),
      );
    };
    _positionTimer = Timer(const Duration(milliseconds: 400), _flushPosition);
  }

  void _onAppearanceChanged() {
    if (!mounted || !_scrollController.hasClients) return;
    final maxExtent = _scrollController.position.maxScrollExtent;
    final ratio = maxExtent > 0 ? _scrollController.offset / maxExtent : 0.0;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_scrollController.hasClients) return;
      final newMax = _scrollController.position.maxScrollExtent;
      if (newMax > 0) {
        _scrollController.jumpTo((ratio * newMax).clamp(0.0, newMax));
      }
    });
  }

  void _onFontsChanged() {
    if (mounted) setState(() {});
  }

  List<ScriptureSpanToken> _tokensForLine(
    ArticleData article,
    int lineIndex,
    String text,
  ) {
    if (!identical(_tokenizedArticle, article)) {
      _tokenizedArticle = article;
      _tokenCache.clear();
    }
    return _tokenCache.putIfAbsent(
      lineIndex,
      () => ScriptureRefParser.tokenize(text),
    );
  }

  void _shareArticle([String? selectedText]) {
    final article = _controller.state.article;
    if (article == null) return;
    final link = DeepLinkService.article(widget.articleId, lang: widget.lang);
    final text = formatArticleShareText(
      article,
      link: link,
      linkLabel: AppLocalizations.maybeOf(context)?.readOnApp ?? 'Read on App',
      selectedText: selectedText,
    );
    Share.share(text, subject: article.title);
  }

  Future<void> _loadArticleHighlights() async {
    final epoch = _highlightLoadEpoch;
    try {
      final highlights = await BookService.instance.getHighlightsForBook(
        _articleScope,
      );
      if (!mounted || epoch != _highlightLoadEpoch) return;
      setState(() => _articleHighlights = highlights);
      _selectionVersion.value++;
    } catch (_) {
      // The reader remains usable if annotation storage is unavailable.
    }
  }

  Future<void> _loadArticleNotes() async {
    try {
      final prefix = 'article:${widget.articleId}:${widget.lang}:';
      final notes =
          await NoteService.instance.getNotesForFeature(UserItem.featureArticle);
      if (!mounted) return;
      final map = <String, String>{};
      for (final n in notes) {
        if (n.targetId.startsWith(prefix)) {
          map[n.targetId] = n.text;
        }
      }
      setState(() => _articleNotes = map);
      _selectionVersion.value++;
    } catch (_) {}
  }

  String _sentenceKey(int lineIndex, TextRange range) =>
      '$lineIndex:${range.start}-${range.end}';

  String _noteTargetId(_SelectedArticleSentence s) =>
      'article:${widget.articleId}:${widget.lang}:${s.lineIndex}:${s.range.start}';

  List<_SelectedArticleSentence> get _orderedSelection {
    final list = _selectedSentences.values.toList();
    list.sort((a, b) {
      final lineCmp = a.lineIndex.compareTo(b.lineIndex);
      if (lineCmp != 0) return lineCmp;
      return a.range.start.compareTo(b.range.start);
    });
    return list;
  }

  ({bool hasHighlight, int? colorIndex}) _selectionHighlightInfo() {
    final colors = <int>{};
    for (final s in _selectedSentences.values) {
      for (final h in _articleHighlights) {
        if (!h.id.startsWith('article_range_')) continue;
        if (h.pageNumber == s.lineIndex + 1 &&
            h.startChar < s.range.end &&
            h.endChar > s.range.start) {
          colors.add(h.color);
        }
      }
    }
    return (
      hasHighlight: colors.isNotEmpty,
      colorIndex: colors.length == 1 ? colors.first : null,
    );
  }

  void _syncSelectionSheet() {
    if (_selectedSentences.isNotEmpty && _selectionSheetController == null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted || _selectionSheetController != null) return;
        if (_selectedSentences.isEmpty) return;
        final sheet = _scaffoldKey.currentState?.showBottomSheet(
          (ctx) => ListenableBuilder(
            listenable: _selectionVersion,
            builder: (ctx, _) {
              if (_selectedSentences.isEmpty) {
                return const SizedBox.shrink();
              }
              return _buildSelectionBar();
            },
          ),
          backgroundColor: Colors.transparent,
          elevation: 0,
        );
        _selectionSheetController = sheet;
        sheet?.closed.whenComplete(() {
          if (_selectionSheetController != sheet) return;
          _selectionSheetController = null;
          if (mounted && _selectedSentences.isNotEmpty) {
            _clearSelection();
          }
        });
      });
      WidgetsBinding.instance.scheduleFrame();
    } else if (_selectedSentences.isEmpty && _selectionSheetController != null) {
      final sheet = _selectionSheetController;
      _selectionSheetController = null;
      sheet?.close();
    }
  }

  void _toggleSentenceSelection(int lineIndex, TextRange range) {
    final article = _controller.state.article;
    if (article == null || lineIndex < 0 || lineIndex >= article.lines.length) {
      return;
    }
    final lineText = article.lines[lineIndex].text;
    final start = range.start.clamp(0, lineText.length);
    final end = range.end.clamp(start, lineText.length);
    if (start == end) return;

    final key = _sentenceKey(lineIndex, TextRange(start: start, end: end));
    setState(() {
      if (_selectedSentences.containsKey(key)) {
        _selectedSentences.remove(key);
      } else {
        _selectedSentences[key] = (
          lineIndex: lineIndex,
          range: TextRange(start: start, end: end),
          text: lineText.substring(start, end),
        );
      }
    });
    _selectionVersion.value++;
    _syncSelectionSheet();
  }

  void _clearSelection({bool notifySheet = false}) {
    if (_selectedSentences.isEmpty && !notifySheet) return;
    if (mounted) {
      setState(() => _selectedSentences.clear());
    } else {
      _selectedSentences.clear();
    }
    _selectionVersion.value++;
    _syncSelectionSheet();
  }

  Future<void> _saveArticleHighlight(int colorIndex) async {
    final article = _controller.state.article;
    final selected = _orderedSelection;
    if (article == null || selected.isEmpty) return;

    unawaited(HighlightUsageService.instance.record(colorIndex));
    _clearSelection();

    final toDelete = <String>[];
    final updated = List<BookHighlight>.from(_articleHighlights);
    final createdList = <BookHighlight>[];

    for (final s in selected) {
      final newId =
          'article_range_${widget.articleId}_${widget.lang}_${s.lineIndex}_${s.range.start}_${s.range.end}';
      updated.removeWhere((h) {
        final overlaps = h.id.startsWith('article_range_') &&
            h.pageNumber == s.lineIndex + 1 &&
            h.startChar < s.range.end &&
            h.endChar > s.range.start;
        if (overlaps && h.id != newId) toDelete.add(h.id);
        return overlaps || h.id == newId;
      });
      final created = BookHighlight(
        id: newId,
        bookId: _articleScope,
        chapterIndex: 1,
        pageNumber: s.lineIndex + 1,
        startChar: s.range.start,
        endChar: s.range.end,
        text: s.text,
        color: colorIndex,
        createdAt: DateTime.now().toIso8601String(),
      );
      updated.add(created);
      createdList.add(created);
    }

    final mutationEpoch = ++_highlightLoadEpoch;
    if (mounted) {
      setState(() => _articleHighlights = updated);
    }

    for (final id in toDelete) {
      await BookService.instance.deleteHighlight(id);
    }
    for (final h in createdList) {
      await BookService.instance.saveHighlight(h);
    }
    if (mounted && _highlightLoadEpoch == mutationEpoch) {
      await _loadArticleHighlights();
    }
  }

  Future<void> _clearArticleHighlights() async {
    final selected = _orderedSelection;
    if (selected.isEmpty) return;
    _clearSelection();

    final toDelete = <String>[];
    for (final h in _articleHighlights) {
      if (!h.id.startsWith('article_range_')) continue;
      final overlaps = selected.any(
        (s) =>
            h.pageNumber == s.lineIndex + 1 &&
            h.startChar < s.range.end &&
            h.endChar > s.range.start,
      );
      if (overlaps) toDelete.add(h.id);
    }
    final mutationEpoch = ++_highlightLoadEpoch;
    if (mounted && toDelete.isNotEmpty) {
      setState(() {
        _articleHighlights = _articleHighlights
            .where((h) => !toDelete.contains(h.id))
            .toList(growable: false);
      });
    }
    for (final id in toDelete) {
      await BookService.instance.deleteHighlight(id);
    }
    if (mounted && _highlightLoadEpoch == mutationEpoch) {
      await _loadArticleHighlights();
    }
  }

  void _copySelectedSentences() {
    final ordered = _orderedSelection;
    if (ordered.isEmpty) return;
    final count = ordered.length;
    final text = ordered.map((s) => s.text).join(' ');
    Clipboard.setData(ClipboardData(text: text)).then((_) {
      if (!mounted) return;
      _clearSelection();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            count == 1
                ? 'Sentence copied to clipboard'
                : '$count sentences copied to clipboard',
          ),
          duration: const Duration(seconds: 2),
          behavior: SnackBarBehavior.floating,
        ),
      );
    });
  }

  void _shareSelectedSentences() {
    final ordered = _orderedSelection;
    if (ordered.isEmpty) return;
    final text = ordered.map((s) => s.text).join(' ');
    _clearSelection();
    _shareArticle(text);
  }

  Future<void> _saveNoteForSelection(
    _SelectedArticleSentence anchor,
    String text,
  ) async {
    final targetId = _noteTargetId(anchor);
    final trimmed = text.trim();
    try {
      if (trimmed.isEmpty) {
        await NoteService.instance.deleteNote(UserItem.featureArticle, targetId);
        if (mounted) {
          setState(() {
            _articleNotes = Map<String, String>.from(_articleNotes)
              ..remove(targetId);
          });
          _selectionVersion.value++;
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('Note deleted'),
              duration: Duration(seconds: 1),
              behavior: SnackBarBehavior.floating,
            ),
          );
        }
        return;
      }

      final existing = await NoteService.instance
          .getNoteForTarget(UserItem.featureArticle, targetId);
      final now = DateTime.now();
      final note = Note(
        id: (existing?.id != null && existing!.id.isNotEmpty)
            ? existing.id
            : const Uuid().v4(),
        feature: UserItem.featureArticle,
        targetId: targetId,
        text: trimmed,
        contextText: anchor.text,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      );
      await NoteService.instance.saveNote(note);
      if (mounted) {
        setState(() {
          _articleNotes = {
            ..._articleNotes,
            targetId: trimmed,
          };
        });
        _selectionVersion.value++;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Note saved'),
            duration: Duration(seconds: 1),
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Note could not be saved: $e'),
            duration: const Duration(seconds: 3),
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    }
  }

  Widget _buildSelectionBar() {
    final ordered = _orderedSelection;
    final first = ordered.first;
    final articleTitle = _controller.state.article?.title ?? widget.initialTitle;
    final info = _selectionHighlightInfo();
    return VerseActionBar(
      key: ValueKey((widget.articleId, widget.lang, _sentenceKey(first.lineIndex, first.range))),
      selectedCount: ordered.length,
      selectionUnitLabel: 'sentence',
      verseReferenceLabel: articleTitle,
      initialNoteText: _articleNotes[_noteTargetId(first)],
      onCopy: _copySelectedSentences,
      onShare: _shareSelectedSentences,
      onNote: () {},
      onSaveNote: (text) => _saveNoteForSelection(first, text),
      onHighlightColor: _saveArticleHighlight,
      onRemoveHighlight: _clearArticleHighlights,
      currentColorIndex: info.colorIndex,
      hasHighlight: info.hasHighlight,
      onClear: _clearSelection,
    );
  }

  void _openScriptureRef(ParsedScriptureRef parsed, String refText) {
    if (!mounted) return;
    ScriptureVersePopup.show(
      context,
      bookNumber: parsed.bookNumber,
      chapter: parsed.chapter,
      startVerse: parsed.startVerse,
      endVerse: parsed.endVerse,
      rawReference: refText,
      languageCode: widget.lang,
    );
  }

  int _estimateReadingMinutes(ArticleData article) {
    var words = 0;
    for (final line in article.lines) {
      final trimmed = line.text.trim();
      if (trimmed.isEmpty) continue;
      words += trimmed.split(RegExp(r'\s+')).length;
    }
    return (words / 200).ceil().clamp(1, 99);
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;

    return ListenableBuilder(
      listenable: Listenable.merge([_controller, _controller.appearance]),
      builder: (context, _) {
        final l10n = AppLocalizations.maybeOf(context);
        final state = _controller.state;
        final appearance = _controller.appearance;
        final fontFamily = ScriptureThemeCatalog.resolveFontFamily(
          appearance.fontFamily,
          appearance.languageCode,
        );

        final title = state.article?.title ??
            widget.initialTitle ??
            l10n?.appTitle ??
            'Article';

        return PopScope(
          canPop: _selectedSentences.isEmpty,
          onPopInvokedWithResult: (didPop, _) {
            if (!didPop && _selectedSentences.isNotEmpty) {
              _clearSelection();
            }
          },
          child: Scaffold(
            key: _scaffoldKey,
            backgroundColor: appearance.background(tokens),
          appBar: _isChromeHidden
              ? null
              : AppBar(
                  backgroundColor: appearance.surface(tokens),
                  elevation: 0,
                  title: Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: appearance.textColor(tokens),
                      fontSize: 16,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  automaticallyImplyLeading: false,
                  actions: needsCollapsedActions(
                          MediaQuery.sizeOf(context).width)
                      ? [
                          PopupMenuButton<String>(
                            tooltip: 'Reader options',
                            color: appearance.surface(tokens),
                            onSelected: (value) {
                              if (value == 'appearance') {
                                showReaderAppearanceSheet(context, appearance);
                              } else if (value == 'share') {
                                _shareArticle();
                              }
                            },
                            itemBuilder: (context) => [
                              const PopupMenuItem(
                                value: 'appearance',
                                child: Text('Reading appearance'),
                              ),
                              if (state.article != null)
                                const PopupMenuItem(
                                  value: 'share',
                                  child: Text('Share article'),
                                ),
                            ],
                          ),
                        ]
                      : [
                          ReaderAppearanceActionButton(appearance: appearance),
                          if (state.article != null)
                            IconButton(
                              icon: Icon(
                                Icons.share_rounded,
                                color: appearance.textColor(tokens),
                              ),
                              tooltip: l10n?.share ?? 'Share',
                              onPressed: _shareArticle,
                            ),
                        ],
                ),
          body: SafeArea(
            top: _isChromeHidden,
            bottom: false,
            child: Stack(
              fit: StackFit.expand,
              children: [
                AppContentSwitcher(
                  child: _buildBody(
                    state,
                    tokens,
                    fontFamily,
                    appearance,
                    l10n,
                  ),
                ),
                if (!state.isLoading && state.article != null)
                  Positioned(
                    top: 0,
                    left: 0,
                    right: 0,
                    child: ValueListenableBuilder<double>(
                      valueListenable: _readProgress,
                      builder: (context, progress, _) {
                        return LinearProgressIndicator(
                          value: progress,
                          minHeight: 2.5,
                          backgroundColor: Colors.transparent,
                          color: tokens.accent,
                        );
                      },
                    ),
                  ),
              ],
            ),
          ),
        ),
      );
      },
    );
  }

  Widget _buildBody(
    ArticleReaderState state,
    AppTokens tokens,
    String? fontFamily,
    ReaderAppearance appearance,
    AppLocalizations? l10n,
  ) {
    if (state.isLoading) {
      return _buildSkeleton(tokens);
    }

    if (state.hasError || state.article == null) {
      return Center(
        key: const ValueKey('article_reader_error'),
        child: Padding(
          padding: const EdgeInsets.all(24.0),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                Icons.signal_wifi_connected_no_internet_4_rounded,
                color: tokens.onSurfaceMuted,
                size: 54,
              ),
              const SizedBox(height: 16),
              Text(
                l10n?.articleReadError ?? 'Unable to load article',
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: tokens.onSurface,
                  fontSize: 16,
                  fontWeight: FontWeight.w500,
                ),
              ),
              if (widget.noticeTarget != null) ...[
                const SizedBox(height: 8),
                const Text('Check your connection and try again.'),
              ],
              const SizedBox(height: 20),
              ElevatedButton.icon(
                onPressed: () {
                  _clearSelection();
                  _controller.loadArticle();
                },
                icon: const Icon(Icons.refresh_rounded),
                label: Text(l10n?.retry ?? 'Retry'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: tokens.accentText,
                  foregroundColor: AppTokens.foregroundOn(tokens.accentText),
                ),
              ),
            ],
          ),
        ),
      );
    }

    final article = state.article!;
    final textColor = appearance.textColor(tokens);
    final mutedColor = appearance.mutedTextColor(tokens);
    final readingMinutes = _estimateReadingMinutes(article);

    final skipDuplicateTitle = article.lines.isNotEmpty &&
        article.lines.first.isHeading &&
        article.lines.first.text.trim().toLowerCase() ==
            article.title.trim().toLowerCase();
    final bodyCount = skipDuplicateTitle
        ? (article.lines.length - 1).clamp(0, article.lines.length)
        : article.lines.length;

    return Center(
      key: ValueKey('article_reader_loaded_${article.id}_${widget.lang}'),
      child: MaxWidthBox(
        maxWidth: kSingleColumnReadingMaxWidth,
        child: AnimatedDefaultTextStyle(
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeInOutCubic,
          style: TextStyle(
            color: textColor,
            fontFamily: fontFamily,
            fontSize: appearance.fontSize,
            height: appearance.lineHeight,
            letterSpacing: appearance.letterSpacing,
            fontWeight: appearance.fontWeight,
            fontStyle: appearance.fontStyle,
          ),
          child: GestureDetector(
            behavior: HitTestBehavior.translucent,
            onTap: _selectedSentences.isNotEmpty ? _clearSelection : null,
            child: CustomScrollView(
              controller: _scrollController,
              physics: const BouncingScrollPhysics(),
              slivers: [
                SliverPadding(
                  padding: const EdgeInsets.fromLTRB(24, 24, 24, 0),
                  sliver: SliverToBoxAdapter(
                    child: _buildHeroHeader(
                      article,
                      tokens,
                      textColor,
                      mutedColor,
                      fontFamily,
                      appearance,
                      readingMinutes,
                    ),
                  ),
                ),
                if (bodyCount == 0)
                  SliverPadding(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 24,
                        vertical: 32,
                      ),
                    sliver: SliverToBoxAdapter(
                      child: Text(
                        'No article content available.',
                        style: TextStyle(color: mutedColor, fontSize: 15),
                      ),
                    ),
                  )
                else
                  SliverPadding(
                    padding: const EdgeInsets.symmetric(horizontal: 24),
                    sliver: SliverList(
                        delegate: SliverChildBuilderDelegate((
                          context,
                          builderIndex,
                        ) {
                          final lineIndex = skipDuplicateTitle
                              ? builderIndex + 1
                              : builderIndex;
                          final line = article.lines[lineIndex];
                          final lineTokens = _tokensForLine(
                            article,
                            lineIndex,
                            line.text,
                          );
                          final lineHighlights = _articleHighlights
                              .where(
                                (h) =>
                                  h.id.startsWith('article_range_') &&
                                    h.pageNumber == lineIndex + 1,
                              )
                              .toList(growable: false);

                          final selectedForLine = _selectedSentences.values
                              .where((s) => s.lineIndex == lineIndex)
                              .map((s) => s.range)
                              .toList(growable: false);
                          final hasNote = _articleNotes.keys.any(
                            (k) => k.startsWith(
                              'article:${widget.articleId}:${widget.lang}:$lineIndex:',
                            ),
                          );

                          final item = _ArticleLineItem(
                            key: builderIndex < 8
                                ? null
                                : ValueKey('article-line-$lineIndex'),
                            line: line,
                            lineIndex: lineIndex,
                            tokens: lineTokens,
                            highlights: lineHighlights,
                            textColor: textColor,
                            accentColor: tokens.accent,
                            surfaceBorder: appearance.surfaceBorder(tokens),
                            fontFamily: fontFamily,
                            appearance: appearance,
                            onScriptureTap: _openScriptureRef,
                            selectedSentences: selectedForLine,
                            hasNote: hasNote,
                            onSentenceTap: (range) =>
                                _toggleSentenceSelection(lineIndex, range),
                          );

                          if (builderIndex < 8) {
                            return AppStaggeredEntrance(
                              key: ValueKey('article-line-$lineIndex'),
                              index: builderIndex,
                              child: item,
                            );
                          }
                          return item;
                        }, childCount: bodyCount),
                    ),
                  ),
                SliverPadding(
                  padding: const EdgeInsets.fromLTRB(24, 16, 24, 64),
                  sliver: SliverToBoxAdapter(
                      child: _buildFooter(tokens, mutedColor, appearance, l10n),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildHeroHeader(
    ArticleData article,
    AppTokens tokens,
    Color textColor,
    Color mutedColor,
    String? fontFamily,
    ReaderAppearance appearance,
    int readingMinutes,
  ) {
    final date = formatWftwDate(article.date);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          article.title,
          style: TextStyle(
              color: textColor,
              fontFamily: fontFamily,
              fontSize: (appearance.fontSize * 1.45).clamp(22.0, 34.0),
              fontWeight: FontWeight.w700,
            height: 1.25,
          ),
        ),
      const SizedBox(height: 12),
        Wrap(
          spacing: 8,
          runSpacing: 4,
          children: [
            Text(
              article.author,
              style: TextStyle(color: mutedColor, fontSize: 13),
            ),
        if (date.isNotEmpty)
              Text(
                '•  $date',
                style: TextStyle(color: mutedColor, fontSize: 13),
              ),
          ],
        ),
      const SizedBox(height: 12),
      ArticleReaderActions(
          articleKey: _collectionKey,
          onAsk: () => AiSearchLauncher.launchArticles(
            context,
                  query: article.title,
                  explain: true,
                  articleUrls: [
                    GitHubDataService.languageArticlePublicUrl(
                widget.lang,
                article.id,
              ),
            ],
          ),
        ),
      const SizedBox(height: 18),
      Divider(color: appearance.surfaceBorder(tokens), height: 1),
      const SizedBox(height: 22),
      ],
    );
  }

  Widget _buildFooter(
    AppTokens tokens,
    Color mutedColor,
    ReaderAppearance appearance,
    AppLocalizations? l10n,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Divider(color: appearance.surfaceBorder(tokens), height: 1),
        const SizedBox(height: 16),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Flexible(
              child: Text(
                'End of article',
                style: TextStyle(
                  color: mutedColor,
                  fontSize: 13,
                  fontWeight: FontWeight.w500,
                ),
              ),
            ),
            TextButton.icon(
              onPressed: _shareArticle,
              icon: Icon(
                Icons.share_rounded,
                size: 16,
                color: tokens.accentText,
              ),
              label: Text(
                l10n?.share ?? 'Share',
                style: TextStyle(
                  color: tokens.accentText,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildSkeleton(AppTokens tokens) {
    // Do NOT attach _scrollController here so AnimatedSwitcher cross-fades cleanly.
    return Center(
      key: const ValueKey('article_reader_skeleton'),
      child: MaxWidthBox(
        maxWidth: kSingleColumnReadingMaxWidth,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(24, 24, 24, 48),
          children: [
            Container(
              height: 20,
              width: 140,
              decoration: BoxDecoration(
                color: tokens.surfaceVariant,
                borderRadius: BorderRadius.circular(10),
              ),
            ),
            const SizedBox(height: 14),
            Container(
              height: 26,
              width: double.infinity,
              decoration: BoxDecoration(
                color: tokens.surfaceVariant,
                borderRadius: BorderRadius.circular(8),
              ),
            ),
            const SizedBox(height: 10),
            Container(
              height: 14,
              width: 200,
              decoration: BoxDecoration(
                color: tokens.surfaceVariant,
                borderRadius: BorderRadius.circular(6),
              ),
            ),
            const SizedBox(height: 28),
            for (final factor in const [1.0, 0.94, 0.88, 1.0, 0.78, 0.92]) ...[
              FractionallySizedBox(
                alignment: Alignment.centerLeft,
                widthFactor: factor,
                child: Container(
                  height: 15,
                  margin: const EdgeInsets.only(bottom: 14),
                  decoration: BoxDecoration(
                    color: tokens.surfaceVariant,
                    borderRadius: BorderRadius.circular(6),
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// Renders one article line (heading, catchy quote callout, or body paragraph)
/// while owning its own [TapGestureRecognizer] lifecycle.
class _ArticleLineItem extends StatefulWidget {
  final ArticleLine line;
  final int lineIndex;
  final List<ScriptureSpanToken> tokens;
  final List<BookHighlight> highlights;
  final Color textColor;
  final Color accentColor;
  final Color surfaceBorder;
  final String? fontFamily;
  final ReaderAppearance appearance;
  final void Function(ParsedScriptureRef parsed, String refText) onScriptureTap;
  final List<TextRange> selectedSentences;
  final bool hasNote;
  final ValueChanged<TextRange> onSentenceTap;

  const _ArticleLineItem({
    super.key,
    required this.line,
    required this.lineIndex,
    required this.tokens,
    required this.highlights,
    required this.textColor,
    required this.accentColor,
    required this.surfaceBorder,
    required this.fontFamily,
    required this.appearance,
    required this.onScriptureTap,
    required this.selectedSentences,
    this.hasNote = false,
    required this.onSentenceTap,
  });

  @override
  State<_ArticleLineItem> createState() => _ArticleLineItemState();
}

class _ArticleLineItemState extends State<_ArticleLineItem> {
  final List<TapGestureRecognizer> _recognizers = [];

  @override
  void dispose() {
    _disposeRecognizers();
    super.dispose();
  }

  void _disposeRecognizers() {
    for (final r in _recognizers) {
      r.dispose();
    }
    _recognizers.clear();
  }

  TapGestureRecognizer _makeRecognizer(
    ParsedScriptureRef parsed,
    String refText,
  ) {
    final recognizer = TapGestureRecognizer()
      ..onTap = () => widget.onScriptureTap(parsed, refText);
    _recognizers.add(recognizer);
    return recognizer;
  }

  TapGestureRecognizer _makeSentenceRecognizer(TextRange range) {
    final recognizer = TapGestureRecognizer()
      ..onTap = () => widget.onSentenceTap(range);
    _recognizers.add(recognizer);
    return recognizer;
  }

  List<InlineSpan> _buildSpans({required bool isQuote}) {
    _disposeRecognizers();
    final isHeading = widget.line.isHeading;
    final appearance = widget.appearance;
    final baseStyle = TextStyle(
      color: widget.textColor,
      fontSize: isHeading ? appearance.fontSize * 1.25 : appearance.fontSize,
      height: isHeading ? 1.3 : appearance.lineHeight,
      letterSpacing: isHeading ? null : appearance.letterSpacing,
      fontFamily: widget.fontFamily,
      fontWeight: isHeading
          ? FontWeight.bold
          : (isQuote ? FontWeight.w500 : appearance.fontWeight),
      fontStyle: isQuote ? FontStyle.italic : appearance.fontStyle,
      decoration: appearance.textDecoration,
    );

    final spans = <InlineSpan>[];
    final protectedRanges = <TextRange>[];
    var refOffset = 0;
    for (final token in widget.tokens) {
      final refEnd = refOffset + token.text.length;
      if (token.isReference && token.ref != null) {
        protectedRanges.add(TextRange(start: refOffset, end: refEnd));
      }
      refOffset = refEnd;
    }
    final sentences = ReaderSentenceRanges.inText(
      widget.line.text,
      protectedRanges: protectedRanges,
    );
    var offset = 0;

    for (final token in widget.tokens) {
      final tokenStart = offset;
      final tokenEnd = tokenStart + token.text.length;
      final boundaries = <int>{tokenStart, tokenEnd};
      for (final h in widget.highlights) {
        if (h.startChar < tokenEnd && h.endChar > tokenStart) {
          boundaries.add(h.startChar.clamp(tokenStart, tokenEnd));
          boundaries.add(h.endChar.clamp(tokenStart, tokenEnd));
        }
      }
      for (final sentence in sentences) {
        if (sentence.start < tokenEnd && sentence.end > tokenStart) {
          boundaries.add(sentence.start.clamp(tokenStart, tokenEnd));
          boundaries.add(sentence.end.clamp(tokenStart, tokenEnd));
        }
      }
      final cuts = boundaries.toList()..sort();
      for (var i = 0; i + 1 < cuts.length; i++) {
        final start = cuts[i], end = cuts[i + 1];
        BookHighlight? highlight;
        for (final h in widget.highlights) {
          if (h.startChar <= start && h.endChar >= end) highlight = h;
        }
        final isReference = token.isReference && token.ref != null;
        final sentence = ReaderSentenceRanges.containing(sentences, start);
        var style = isReference
            ? baseStyle.copyWith(
                color: widget.accentColor,
                fontWeight: FontWeight.bold,
                decoration: TextDecoration.underline,
                decorationColor: widget.accentColor.withValues(alpha: 0.6),
              )
            : baseStyle;
        if (sentence != null && widget.selectedSentences.contains(sentence)) {
          style = style.copyWith(
            decoration: TextDecoration.underline,
            decorationStyle: TextDecorationStyle.dotted,
            decorationColor: widget.accentColor,
            decorationThickness: 1.5,
          );
        }
        if (highlight != null) {
          style = style.copyWith(backgroundColor: null);
        }
        spans.add(
          TextSpan(
          text: token.text.substring(start - tokenStart, end - tokenStart),
          style: style,
            recognizer: isReference
                ? _makeRecognizer(token.ref!, token.text)
                : sentence != null
                    ? _makeSentenceRecognizer(sentence)
                    : null,
          ),
        );
      }
      offset = tokenEnd;
    }
    return spans;
  }

  @override
  Widget build(BuildContext context) {
    final isQuote = widget.line.isQuoteOrHeuristic;
    final richText = Text.rich(
      TextSpan(children: _buildSpans(isQuote: isQuote)),
      style: widget.line.isHeading
          ? TextStyle(
              color: widget.textColor,
              fontSize: widget.appearance.fontSize * 1.25,
              fontWeight: FontWeight.bold,
              height: 1.3,
              fontFamily: widget.fontFamily,
            )
          : null,
    );

    final baseSelectionChild = TextRangeHighlightLayer(
      ranges: [
        for (final highlight in widget.highlights)
          TextRangePaint(
            TextRange(start: highlight.startChar, end: highlight.endChar),
            ReaderAppearance.highlightColorByIndex(highlight.color)
                .withValues(alpha: 0.38),
          ),
        for (final range in widget.selectedSentences)
          TextRangePaint(
            range,
            widget.accentColor.withValues(alpha: 0.13),
          ),
      ],
      child: richText,
    );
    final selectionChild = !widget.hasNote
        ? baseSelectionChild
        : Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(child: baseSelectionChild),
              Padding(
                padding: const EdgeInsets.only(left: 4, top: 4),
                child: Icon(
                  Icons.edit_note_rounded,
                  size: 16,
                  color: widget.accentColor,
                ),
              ),
            ],
          );

    if (widget.line.isHeading) {
      return Padding(
        padding: const EdgeInsets.only(top: 24, bottom: 12),
        child: Container(
          padding: const EdgeInsets.only(left: 12),
          decoration: BoxDecoration(
            border: Border(
              left: BorderSide(color: widget.accentColor, width: 3),
            ),
          ),
          child: selectionChild,
        ),
      );
    }

    if (isQuote) {
      return Padding(
        padding: const EdgeInsets.only(top: 4, bottom: 18),
        child: Container(
          padding: const EdgeInsets.fromLTRB(14, 14, 16, 14),
          decoration: BoxDecoration(
            color: widget.accentColor.withValues(alpha: 0.08),
            borderRadius: BorderRadius.circular(14),
            border: Border.all(
              color: widget.accentColor.withValues(alpha: 0.22),
            ),
          ),
          child: IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Container(
                  width: 3.5,
                  decoration: BoxDecoration(
                    color: widget.accentColor,
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      ExcludeSemantics(
                        child: Text(
                          '\u201C',
                          style: TextStyle(
                            color: widget.accentColor.withValues(alpha: 0.55),
                            fontSize: 30,
                            height: 0.9,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                      const SizedBox(width: 6),
                      Expanded(child: selectionChild),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    }

    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: selectionChild,
    );
  }
}
