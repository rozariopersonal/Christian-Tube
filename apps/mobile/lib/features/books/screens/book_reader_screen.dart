import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:share_plus/share_plus.dart';

import '../../../core/analytics/analytics_service.dart';
import '../../../core/link/deep_link_service.dart';
import '../../../../core/layout/adaptivity.dart';
import '../../../../core/layout/content_width.dart';
import '../../../../core/theme/app_tokens.dart';
import '../../bible/widgets/verse_action_bar.dart';
import '../controllers/book_reader_controller.dart';
import '../controllers/book_reader_view_coordinator.dart';
import '../models/book_highlight.dart';
import '../models/selected_book_sentence.dart';
import '../services/book_service.dart';
import '../services/book_paragraph_grouper.dart';
import '../services/reading_position_tracker.dart';
import '../services/scripture_ref_parser.dart';
import '../../engines/scripture/services/book_name_service.dart';
import '../../../../shared/ui/reader_appearance_sheet.dart';
import '../widgets/book_highlights_sheet.dart';
import '../widgets/book_toc_sheet.dart';
import '../widgets/book_virtual_scroll_content.dart';
import '../widgets/book_reader_zoom_canvas.dart';
import '../widgets/block_builder.dart';
import '../widgets/dual_page_spread_view.dart';
import '../widgets/mobile_page_view.dart';
import '../widgets/reader_appbar.dart';
import '../widgets/reader_navigation_bar.dart';
import '../widgets/scripture_verse_popup.dart';

/// Adaptive reading screen featuring:
/// - Horizontal swiping page view for mobile screens
/// - Side-by-side dual-page spread view for large screens (tablets/desktop)
/// - Continuous whole-book scroll (virtualized, on-demand chapters)
/// - Cross-device and cross-size exact line resumability
/// - Persists reading position to SQLite upon app close / backgrounding and after 5 minutes of idleness
/// - Typography controls (Serif/Sans, font size, line-height) and 4 reading themes
/// - Sentence tap selection + Bible-matched action bar (28 colors, notes, copy, share, Ask AI)
/// - Inline scripture link detection with popover previews
///
/// This screen is intentionally thin: behavioral state lives in
/// [BookReaderController], and all view-layer geometry (GlobalKeys,
/// PageController, selection recognizers, continuous scroll controllers) lives
/// in [BookReaderViewCoordinator]. This widget only assembles the two and their
/// sub-views.
class BookReaderScreen extends StatefulWidget {
  final String bookId;
  final int? initialPage;
  final int? initialLine;
  final int? highlightStartLine;
  final int? highlightEndLine;

  /// When true the reader renders the continuous whole-book scroll instead of
  /// the paged views. Now the default; pass `false` to force the legacy paged
  /// reader for a specific route.
  final bool useContinuous;

  const BookReaderScreen({
    super.key,
    required this.bookId,
    this.initialPage,
    this.initialLine,
    this.highlightStartLine,
    this.highlightEndLine,
    this.useContinuous = true,
  });

  @override
  State<BookReaderScreen> createState() => _BookReaderScreenState();
}

class _BookReaderScreenState extends State<BookReaderScreen>
    with WidgetsBindingObserver {
  late BookReaderController _controller;
  late BookReaderViewCoordinator _coordinator;
  final GlobalKey<ScaffoldState> _scaffoldKey = GlobalKey<ScaffoldState>();
  PersistentBottomSheetController? _selectionSheetController;
  bool _isPopping = false;
  final Set<int> _loadingHighlightPages = {};

  bool get _isDualPage => ScreenClass.of(context) == ScreenClass.expanded;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    // Prewarm localized book names so scripture references inside the book
    // (in any supported language) resolve to tappable verse popups.
    BookNameService().ensureLoaded().then((_) {
      ScriptureRefParser.refreshRuntimeBookNumbers();
    });
    _controller = BookReaderController(
      BookService.instance,
      widget.bookId,
      initialPage: widget.initialPage,
      initialLine: widget.initialLine,
      highlightStartLine: widget.highlightStartLine,
      useContinuous: widget.useContinuous,
    );
    _coordinator = BookReaderViewCoordinator(
      controller: _controller,
      isDualPage: () => _isDualPage,
      onNeedsBuild: () {
        if (mounted) setState(() {});
      },
      isAttached: () => mounted,
      onOpenScripture: (parsed, refText) {
        if (parsed != null) {
          ScriptureVersePopup.show(
            context,
            bookNumber: parsed.bookNumber,
            chapter: parsed.chapter,
            startVerse: parsed.startVerse,
            endVerse: parsed.endVerse,
            rawReference: refText,
            languageCode: _controller.state.book?.language ??
                _controller.appearance.languageCode,
          );
        }
      },
    );
    _controller.appearance.loadFromPrefs().then((_) {
      if (mounted) setState(() {});
    });
    _controller.pageLoader.onPageStateChanged = () {
      if (!mounted) return;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) setState(() {});
      });
    };
    _controller.pageLoader.onPageFetched = _coordinator.onPageFetched;
    _controller.addListener(_onControllerChanged);
    _controller.load();
    AnalyticsService.instance.trackFeatureAction(
      'books',
      'book_read',
      metadata: {'bookId': widget.bookId},
    );
  }

  void _onControllerChanged() {
    if (!mounted) return;
    _syncSelectionSheet(_controller.state);
    setState(() {});
    _coordinator.schedulePendingResumeIfReady();
  }

  void _syncSelectionSheet(BookReaderState s) {
    if (s.selection.isNotEmpty && _selectionSheetController == null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted || _selectionSheetController != null) return;
        if (_controller.state.selection.isEmpty) return;
        final sheet = _scaffoldKey.currentState?.showBottomSheet(
          (ctx) => ListenableBuilder(
            listenable: _controller,
            builder: (ctx, _) {
              final state = _controller.state;
              if (state.selection.isEmpty) {
                return const SizedBox.shrink();
              }
              return _buildSelectionBar(state);
            },
          ),
          backgroundColor: Colors.transparent,
          elevation: 0,
        );
        _selectionSheetController = sheet;
        sheet?.closed.whenComplete(() {
          if (_selectionSheetController != sheet) return;
          _selectionSheetController = null;
          if (mounted) _controller.clearSelection();
        });
      });
      WidgetsBinding.instance.scheduleFrame();
    } else if (s.selection.isEmpty && _selectionSheetController != null) {
      final sheet = _selectionSheetController;
      _selectionSheetController = null;
      sheet?.close();
    }
  }

  /// Single back path for the reader (system back, AppBar chevron and the
  /// "Go Back" error action funnel here): dismiss active selection or restore
  /// chrome first, then persist reading position and pop cleanly.
  Future<void> _handleBack(Object? result) async {
    if (_controller.state.selection.isNotEmpty) {
      _controller.clearSelection();
      return;
    }
    if (!_controller.state.showChrome) {
      _controller.toggleChrome();
      return;
    }
    if (_isPopping) return;
    _isPopping = true;
    try {
      await _controller.flushProgressToDb();
    } catch (e) {
      debugPrint('Error flushing reading progress: $e');
    } finally {
      if (mounted) {
        if (Navigator.of(context).canPop()) {
          Navigator.of(context).pop(result);
        } else {
          context.go('/books');
        }
      }
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    if (_controller.hasUnsavedProgress) {
      unawaited(_controller.flushProgressToDb());
    }
    _coordinator.dispose();
    _controller.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.inactive ||
        state == AppLifecycleState.detached) {
      _controller.flushProgressToDb();
    }
  }

  void _openToc(bool isExpanded) {
    final s = _controller.state;
    if (s.book == null) return;
    BookTocSheet.show(
      context,
      bookTitle: s.book!.title,
      chapters: s.chapters,
      currentPage: s.currentPage,
      showPageNumbers: isExpanded,
      onSelectPage: _coordinator.jumpToPage,
    );
  }

  Future<void> _openHighlights() async {
    final s = _controller.state;
    if (s.book == null) return;

    if (_controller.highlightCache(s.currentPage) == null) {
      await _controller.loadHighlightsForPage(s.currentPage);
      if (!mounted) return;
    }

    await BookHighlightsSheet.show(
      context,
      controller: _controller,
      bookId: s.book!.id,
      bookTitle: s.book!.title,
      onSelectPage: _coordinator.jumpToPage,
    );
    if (!mounted) return;
    await _controller.loadHighlightsForPage(_controller.state.currentPage);
    await _controller.loadBookNotes();
    if (mounted) setState(() {});
  }

  void _showAppearanceSheet(BuildContext context) {
    showReaderAppearanceSheet(context, _controller.appearance);
  }

  List<BookHighlight> _continuousHighlights(int page) {
    final cached = _controller.pageLoader.highlightCache(page);
    if (cached != null) return cached;
    if (_loadingHighlightPages.add(page)) {
      WidgetsBinding.instance.addPostFrameCallback((_) async {
        try {
          await _controller.loadHighlightsForPage(page);
          if (mounted) setState(() {});
        } finally {
          _loadingHighlightPages.remove(page);
        }
      });
    }
    return const [];
  }

  void _copySelectedSentences() {
    final s = _controller.state;
    if (s.selection.isEmpty) return;
    final count = s.selection.length;
    final text = s.selectedText();
    Clipboard.setData(ClipboardData(text: text)).then((_) {
      if (!mounted) return;
      _controller.clearSelection();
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
    final s = _controller.state;
    if (s.selection.isEmpty) return;
    final book = s.book;
    final first = s.orderedSelection.first;
    final text = s.selectedText();
    final title = book?.title.trim() ?? '';
    final link = DeepLinkService.book(
      book?.id ?? widget.bookId,
      page: first.pageNumber,
    );
    final header = title.isNotEmpty
        ? '$title (Page ${first.pageNumber})'
        : 'Page ${first.pageNumber}';
    final shareBody = text.isEmpty
        ? '$header\n\n$link'
        : '$header\n"$text"\n\n— ChristianApp Library\n$link';
    Share.share(shareBody);
    _controller.clearSelection();
  }

  Future<void> _saveNoteForSelection(
    SelectedBookSentence anchor,
    String text,
  ) async {
    try {
      await _controller.saveNoteForSentence(anchor, text);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              text.trim().isEmpty ? 'Note deleted' : 'Note saved',
            ),
            duration: const Duration(seconds: 1),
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

  Widget _buildSelectionBar(BookReaderState s) {
    final first = s.orderedSelection.first;
    return VerseActionBar(
      key: ValueKey((s.book?.id, first.key)),
      selectedCount: s.selection.length,
      selectionUnitLabel: 'sentence',
      verseReferenceLabel: s.selectionReferenceLabel(),
      initialNoteText: s.selectedNoteText,
      onCopy: _copySelectedSentences,
      onShare: _shareSelectedSentences,
      onNote: () {},
      onSaveNote: (text) => _saveNoteForSelection(first, text),
      onHighlightColor: _controller.applyHighlight,
      onRemoveHighlight: _controller.removeHighlight,
      currentColorIndex: s.highlightColorForSelection,
      hasHighlight: s.selectionHasHighlight,
      onClear: _controller.clearSelection,
    );
  }

  Widget _buildMobilePageView(AppTokens tokens) {
    return MobilePageView(
      tokens: tokens,
      controller: _controller,
      appearance: _controller.appearance,
      pageController: _coordinator.pageController,
      onToggleChrome: _controller.toggleChrome,
      onTriggerFetch: _coordinator.fetchPageLines,
      onRetry: _coordinator.invalidateAndRetry,
      buildBlock: _buildBlockWidget,
      onPageChanged: _coordinator.handlePageChanged,
    );
  }

  Widget _buildDualPageSpreadView(AppTokens tokens) {
    return DualPageSpreadView(
      tokens: tokens,
      controller: _controller,
      appearance: _controller.appearance,
      onTurnSpread: _coordinator.turnSpread,
      onToggleChrome: _controller.toggleChrome,
      onTriggerFetch: _coordinator.fetchPageLines,
      onRetry: _coordinator.invalidateAndRetry,
      buildBlock: _buildBlockWidget,
    );
  }

  Widget _buildContinuousContent(AppTokens tokens) {
    final s = _controller.state;
    final appearance = _controller.appearance;
    final index = _controller.lineIndex;
    if (s.book == null || index == null) {
      return Center(child: CircularProgressIndicator(color: tokens.accent));
    }
    return MaxWidthBox(
      maxWidth: kReadingMaxWidth,
      child: BookVirtualScrollContent(
        totalLines: s.book!.totalLines,
        totalChapters: s.chapters.length,
        index: index,
        isChapterLoaded: _controller.continuousStream.contains,
        chapterLines: _controller.continuousStream.bufferedLines,
        highlightCache: _continuousHighlights,
        appearance: appearance,
        tokens: tokens,
        textColor: appearance.textColor(tokens),
        itemScrollController: _coordinator.itemScrollController,
        itemPositionsListener: _coordinator.itemPositionsListener,
        makeRecognizer: _coordinator.createScriptureRecognizer,
        onTriggerFetch: _controller.fetchChapter,
        selectedSentencesForLine: s.selectedRangesForLine,
        onSentenceTap: _controller.toggleSentenceSelection,
        onClearSelection:
            s.selection.isNotEmpty ? _controller.clearSelection : null,
        hasNoteOnLine: _controller.hasNoteOnLine,
      ),
    );
  }

  Widget _buildBlockWidget(
    BookRenderBlock block,
    int pageNum,
    Color textColor,
    AppTokens tokens,
  ) {
    final appearance = _controller.appearance;
    final s = _controller.state;
    final pageHighlights =
        _controller.pageLoader.highlightCache(pageNum) ?? const [];
    final sourceLines = (_controller.pageCache(pageNum) ?? const [])
        .where(
          (line) =>
              line.lineNumber >= block.startLine &&
              line.lineNumber <= block.endLine,
        )
        .toList();
    final hasNote = List.generate(
      block.endLine - block.startLine + 1,
      (i) => block.startLine + i,
    ).any(_controller.hasNoteOnLine);
    return BookBlockWidget(
      block: block,
      pageNum: pageNum,
      bookId: s.book?.id ?? '',
      textColor: textColor,
      tokens: tokens,
      appearance: appearance,
      highlightStartLine: widget.highlightStartLine,
      highlightEndLine: widget.highlightEndLine,
      highlightCache: pageHighlights,
      sourceLines: sourceLines,
      resolveBlockKey: _coordinator.resolveBlockKey,
      makeRecognizer: _coordinator.createScriptureRecognizer,
      selectedSentences:
          s.selectedRangesForBlock(block.text, pageNum, sourceLines),
      onSentenceTap: _controller.toggleSentenceSelection,
      hasNote: hasNote,
    );
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final appearance = _controller.appearance;
    final s = _controller.state;
    final bgColor = appearance.background(tokens);
    final totalPages = ReadingPositionTracker.safeTotalPages(s.book);
    final continuous = _controller.useContinuous;
    final isDualPage = _isDualPage && !continuous;

    final validLeftPage = s.spreadLeftPage.clamp(1, totalPages);
    final rightPage =
        validLeftPage + 1 <= totalPages ? validLeftPage + 1 : null;

    return ListenableBuilder(
      listenable: appearance,
      builder: (context, _) {
        return PopScope(
          canPop: false,
          onPopInvokedWithResult: (didPop, result) {
            if (didPop) return;
            _handleBack(result);
          },
          child: Scaffold(
            key: _scaffoldKey,
            backgroundColor: bgColor,
            appBar: s.showChrome
                ? BookReaderAppBar(
                    controller: _controller,
                    tokens: tokens,
                    bgColor: bgColor,
                    isDualPage: isDualPage,
                    validLeftPage: validLeftPage,
                    rightPage: rightPage,
                    totalPages: totalPages,
                    onOpenToc: () => _openToc(isDualPage),
                    onOpenHighlights: _openHighlights,
                    onShowAppearance: () => _showAppearanceSheet(context),
                  )
                : null,
            body: s.isLoading
                ? Center(child: CircularProgressIndicator(color: tokens.accent))
                : s.book == null
                    ? Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                Icons.menu_book_rounded,
                                size: 48,
                                color: tokens.onSurfaceMuted
                                    .withValues(alpha: 0.6),
                              ),
                              const SizedBox(height: 16),
                              Text(
                                'Book not found',
                                style: TextStyle(
                                  color: tokens.onSurface,
                                  fontSize: 16,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                              const SizedBox(height: 8),
                              Text(
                                'This book could not be located in the catalog.',
                                style: TextStyle(
                                  color: tokens.onSurfaceMuted,
                                  fontSize: 13,
                                ),
                              ),
                              const SizedBox(height: 16),
                              FilledButton.tonalIcon(
                                icon: const Icon(
                                  Icons.local_library_outlined,
                                  size: 16,
                                ),
                                label: const Text('Return to Library'),
                                onPressed: () => _handleBack(null),
                              ),
                            ],
                          ),
                        ),
                      )
                    : Column(
                        children: [
                          Expanded(
                            child: BookReaderZoomCanvas(
                              controller: _coordinator.zoomController,
                              child: continuous
                                  ? _buildContinuousContent(tokens)
                                  : isDualPage
                                      ? _buildDualPageSpreadView(tokens)
                                      : _buildMobilePageView(tokens),
                            ),
                          ),
                        ],
                      ),
            bottomNavigationBar: s.showChrome && s.book != null
                ? ReaderNavigationBar(
                    controller: _controller,
                    tokens: tokens,
                    bgColor: bgColor,
                    isDualPage: isDualPage,
                    totalPages: totalPages,
                    validLeftPage: validLeftPage,
                    rightPage: rightPage,
                    onPrevious: () {
                      if (isDualPage) {
                        _coordinator.turnSpread(-2);
                      } else if (s.currentPage > 1) {
                        _coordinator.jumpToPage(s.currentPage - 1);
                      }
                    },
                    onNext: () {
                      if (isDualPage) {
                        _coordinator.turnSpread(2);
                      } else if (s.currentPage < totalPages) {
                        _coordinator.jumpToPage(s.currentPage + 1);
                      }
                    },
                  )
                : null,
          ),
        );
      },
    );
  }
}
