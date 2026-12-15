import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show ScrollDirection;
import 'package:flutter/services.dart';
import 'package:scrollable_positioned_list/scrollable_positioned_list.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../engines/scripture/services/bible_download_manager.dart';
import '../../engines/scripture/services/book_name_service.dart';
import '../../engines/scripture/services/online_bible_service.dart';
import '../models/bible_verse.dart';
import '../services/bible_chapter_stream.dart';
import '../widgets/verse_item.dart';
import '../controllers/bible_controller.dart';
import '../../../shared/services/reader_appearance.dart';
import '../../../core/services/bottom_bar_visibility_service.dart';

class BibleContent extends StatelessWidget {
  const BibleContent({
    super.key,
    required this.controller,
    required this.itemScrollController,
    required this.itemPositionsListener,
    required this.onVerseTap,
    required this.onCopy,
    required this.onShare,
    required this.onBookmark,
    this.onHighlight,
    this.onNote,
    required this.onClear,
    required this.onOpenStudyPage,
    required this.onPushManager,
    required this.onRedownloadDefault,
    this.anchorLink,
    this.anchorKey,
  });

  final BibleController controller;
  final ItemScrollController itemScrollController;
  final ItemPositionsListener itemPositionsListener;
  final void Function(int verseNumber, {String? book, int? chapter}) onVerseTap;
  final VoidCallback onCopy;
  final VoidCallback onShare;
  final VoidCallback onBookmark;
  final VoidCallback? onHighlight;
  final VoidCallback? onNote;
  final VoidCallback onClear;
  final void Function(int verseNumber, {int initialTab, String? book, int? chapter}) onOpenStudyPage;
  final VoidCallback onPushManager;
  final VoidCallback onRedownloadDefault;
  final LayerLink? anchorLink;
  final GlobalKey? anchorKey;

  @override
  Widget build(BuildContext context) {
    final s = controller.state;
    if (s.isLoading) return const Center(child: CircularProgressIndicator());
    if (s.versions.isEmpty) return _EmptyState(onPushManager: onPushManager);
    if (s.chapterEmpty || s.totalRows == 0) {
      return _ChapterEmptyState(
        controller: controller,
        onRedownloadDefault: onRedownloadDefault,
      );
    }
    final verseIndex = s.index;
    final itemCount = s.totalRows;
    final isWholeBible = verseIndex != null;
    return MaxWidthBox(
      maxWidth: kReadingMaxWidth,
      child: GestureDetector(
        behavior: HitTestBehavior.translucent,
        onTap: () {
          if (s.selectedVerses.isNotEmpty) {
            onClear();
          }
        },
        child: NotificationListener<ScrollNotification>(
          onNotification: (notification) {
            if (notification is ScrollStartNotification &&
                notification.dragDetails != null) {
              SystemChannels.textInput.invokeMethod('TextInput.hide');
              // Selection persists across scrolls and is never auto-cleared.
            }
            if (notification is ScrollUpdateNotification &&
                notification.dragDetails != null &&
                notification.scrollDelta != null) {
              if (notification.scrollDelta! > 2) {
                BottomBarVisibilityService.instance.hideBibleNav();
              } else if (notification.scrollDelta! < -2) {
                BottomBarVisibilityService.instance.showBibleNav();
              }
            } else if (notification is UserScrollNotification) {
              if (notification.direction == ScrollDirection.reverse) {
                BottomBarVisibilityService.instance.hideBibleNav();
              } else if (notification.direction == ScrollDirection.forward) {
                BottomBarVisibilityService.instance.showBibleNav();
              }
            }
            return false;
          },
          child: ScrollablePositionedList.builder(
          itemScrollController: itemScrollController,
          itemPositionsListener: itemPositionsListener,
          itemCount: itemCount,
          minCacheExtent: 300,
          padding: const EdgeInsets.only(top: 16, bottom: 24),
          itemBuilder: (context, index) {
              if (index < 0 || index >= itemCount) return const SizedBox.shrink();
              if (!isWholeBible) {
                if (index >= s.verses.length) return const SizedBox.shrink();
                final verse = s.verses[index];
                final verseWidget = _VerseRow(
                  verse: verse,
                  book: controller.currentBook,
                  chapter: controller.currentChapter,
                  controller: controller,
                  onVerseTap: onVerseTap,
                  onCopy: onCopy,
                  onShare: onShare,
                  onBookmark: onBookmark,
                  onHighlight: onHighlight,
                  onNote: onNote,
                  onClear: onClear,
                  onOpenStudyPage: onOpenStudyPage,
                  anchorLink: anchorLink,
                  anchorKey: anchorKey,
                );
                final isChapterStart = index == 0 || verse.number == 1;
                final isChapterEnd = index == s.verses.length - 1;
                final versionId = controller.selectedVersion?.shortname;
                if (!isChapterStart && !isChapterEnd) {
                  return verseWidget;
                }
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (isChapterStart)
                      _ChapterHeader(
                        chapter: controller.currentChapter,
                        appearance: controller.appearance,
                        bookName: controller.displayBookName(controller.currentBook),
                        isBookStart: controller.currentChapter == 1,
                      ),
                    verseWidget,
                    if (isChapterEnd && versionId != null)
                      _ChapterCopyrightFooter(
                        versionId: versionId,
                        appearance: controller.appearance,
                      ),
                  ],
                );
              }
              final ref = verseIndex.rowToReference(index);
              final rows =
                  s.loadedChapters[bibleChapterId(ref.bookNumber, ref.chapter)];
              if (rows == null) {
                controller.ensureChapterVisible(ref.bookNumber, ref.chapter);
                if (ref.verse == 1) {
                  final bookName = BookNameService.englishNameFor(ref.bookNumber);
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      _ChapterHeader(
                        chapter: ref.chapter,
                        appearance: controller.appearance,
                        bookName: controller.displayBookName(bookName),
                        chapterTitle: controller.displayChapterTitle(ref.chapter),
                        isBookStart: ref.chapter == 1,
                      ),
                      _PlaceholderRow(
                        key: ValueKey('ph-${ref.bookNumber}-${ref.chapter}-${ref.verse}'),
                        appearance: controller.appearance,
                      ),
                    ],
                  );
                }
                return _PlaceholderRow(
                  key: ValueKey('ph-${ref.bookNumber}-${ref.chapter}-${ref.verse}'),
                  appearance: controller.appearance,
                );
              }

              // Locate the matching verse. Combined verses render once at their
              // starting verse number; secondary verses covered by the span
              // shrink to avoid repeating the paragraph.
              BibleVerse? matchedVerse;
              for (final v in rows) {
                if (v.number == ref.verse) {
                  matchedVerse = v;
                  break;
                }
              }
              final bookName = BookNameService.englishNameFor(ref.bookNumber);
              if (matchedVerse == null) {
                if (ref.verse == 1) {
                  return _ChapterHeader(
                    chapter: ref.chapter,
                    appearance: controller.appearance,
                    bookName: controller.displayBookName(bookName),
                    chapterTitle: controller.displayChapterTitle(ref.chapter),
                    isBookStart: ref.chapter == 1,
                  );
                }
                return const SizedBox.shrink();
              }

              final verseWidget = _VerseRow(
                verse: matchedVerse,
                book: bookName,
                chapter: ref.chapter,
                controller: controller,
                onVerseTap: (v, {book, chapter}) {
                  if (controller.currentBook != bookName ||
                      controller.currentChapter != ref.chapter) {
                    controller.updateVisibleChapter(
                      ref.bookNumber,
                      ref.chapter,
                      verse: v,
                    );
                  }
                  onVerseTap(v, book: book ?? bookName, chapter: chapter ?? ref.chapter);
                },
                onCopy: onCopy,
                onShare: onShare,
                onBookmark: onBookmark,
                onHighlight: onHighlight,
                onNote: onNote,
                onClear: onClear,
                onOpenStudyPage: onOpenStudyPage,
                anchorLink: anchorLink,
                anchorKey: anchorKey,
              );
              final isChapterStart = ref.verse == 1;
              final isChapterEnd =
                  rows.isNotEmpty && matchedVerse.number == rows.last.number;
              final versionId = controller.selectedVersion?.shortname;
              if (!isChapterStart && !isChapterEnd) {
                return verseWidget;
              }
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (isChapterStart)
                    _ChapterHeader(
                      chapter: ref.chapter,
                      appearance: controller.appearance,
                      bookName: controller.displayBookName(bookName),
                      isBookStart: ref.chapter == 1,
                    ),
                  verseWidget,
                  if (isChapterEnd && versionId != null)
                    _ChapterCopyrightFooter(
                      versionId: versionId,
                      appearance: controller.appearance,
                    ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }
}

class _VerseRow extends StatelessWidget {
  const _VerseRow({
    required this.verse,
    required this.book,
    required this.chapter,
    required this.controller,
    required this.onVerseTap,
    required this.onCopy,
    required this.onShare,
    required this.onBookmark,
    this.onHighlight,
    this.onNote,
    required this.onClear,
    required this.onOpenStudyPage,
    this.anchorLink,
    this.anchorKey,
  });

  final BibleVerse verse;
  final String book;
  final int chapter;
  final BibleController controller;
  final void Function(int verseNumber, {String? book, int? chapter}) onVerseTap;
  final VoidCallback onCopy;
  final VoidCallback onShare;
  final VoidCallback onBookmark;
  final VoidCallback? onHighlight;
  final VoidCallback? onNote;
  final VoidCallback onClear;
  final void Function(int verseNumber, {int initialTab, String? book, int? chapter}) onOpenStudyPage;
  final LayerLink? anchorLink;
  final GlobalKey? anchorKey;

  @override
  Widget build(BuildContext context) {
    final s = controller.state;
    final highlightKey =
        BibleControllerState.verseHighlightKey(
      book,
      chapter,
      verse.number,
    );
    final isCurrentCh =
        book == controller.currentBook && chapter == controller.currentChapter;
    final isSelectedCh = (s.selectedBook != null && s.selectedChapter != null)
        ? (book == s.selectedBook && chapter == s.selectedChapter)
        : (book == controller.currentBook && chapter == controller.currentChapter);
    final bn = controller.bookNumber(book);
    final cid = bibleChapterId(bn, chapter);
    final crossRefs = s.loadedCrossRefs[cid]?[verse.number] ??
        (isCurrentCh ? (s.chapterCrossRefs[verse.number] ?? const []) : const []);
    final backgrounds = s.loadedBackgrounds[cid]?[verse.number] ??
        (isCurrentCh ? (s.chapterBackgrounds[verse.number] ?? const []) : const []);

    final isVerseSelected = isSelectedCh && s.selectedVerses.contains(verse.number);
    final isActionAnchor = isVerseSelected &&
        s.selectedVerses.isNotEmpty &&
        s.selectedVerses.last == verse.number;

    final item = VerseItem(
      verse: verse,
      isSelected: isVerseSelected,
      isHighlighted: isCurrentCh && s.highlightedVerse == verse.number,
      highlightColorIndex: s.verseHighlights[highlightKey],
      hasNote: s.verseNotes.contains(highlightKey),
      appearance: controller.appearance,
      onVerseTap: () => onVerseTap(verse.number, book: book, chapter: chapter),
      crossReferences: crossRefs,
      backgroundNotes: backgrounds,
      resolvedTexts: isCurrentCh ? s.crossRefTexts : const {},
      selectedCount: isSelectedCh ? s.selectedVerses.length : 0,
      onCopy: onCopy,
      onShare: onShare,
      onBookmark: onBookmark,
      onClear: onClear,
      onOpenStudyPage: (initialTab) =>
          onOpenStudyPage(verse.number, initialTab: initialTab, book: book, chapter: chapter),
      bookNumber: bn,
      chapter: chapter,
      dropCapChapterNumber: verse.number == 1 ? chapter : null,
    );

    if (isActionAnchor && anchorLink != null) {
      return CompositedTransformTarget(
        link: anchorLink!,
        child: KeyedSubtree(
          key: anchorKey,
          child: item,
        ),
      );
    }
    return item;
  }
}

class _PlaceholderRow extends StatelessWidget {
  const _PlaceholderRow({
    super.key,
    required this.appearance,
  });

  final ReaderAppearance appearance;

  @override
  Widget build(BuildContext context) {
    final fill = appearance.surfaceVariant(context.tokens);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            height: 14,
            width: double.infinity,
            decoration: BoxDecoration(
              color: fill,
              borderRadius: BorderRadius.circular(4),
            ),
          ),
          const SizedBox(height: 8),
          FractionallySizedBox(
            widthFactor: 0.7,
            child: Container(
              height: 14,
              decoration: BoxDecoration(
                color: fill,
                borderRadius: BorderRadius.circular(4),
              ),
            ),
          ),
          const SizedBox(height: 8),
          FractionallySizedBox(
            widthFactor: 0.45,
            child: Container(
              height: 14,
              decoration: BoxDecoration(
                color: fill,
                borderRadius: BorderRadius.circular(4),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _EmptyState extends StatelessWidget {
  const _EmptyState({required this.onPushManager});
  final VoidCallback onPushManager;

  @override
  Widget build(BuildContext context) {
    final dm = BibleDownloadManager();
    final isDownloading = dm.isDownloading(BibleDownloadManager.defaultVersionId);
    final indeterminate = dm.isIndeterminate(BibleDownloadManager.defaultVersionId);
    final progress = dm.getProgress(BibleDownloadManager.defaultVersionId);

    if (isDownloading) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 32),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(4),
                  child: LinearProgressIndicator(
                    value: indeterminate ? null : progress,
                    minHeight: 4,
                  ),
                ),
              ),
              const SizedBox(height: 12),
              Text(
                'Downloading the Tamil Bible (${BibleDownloadManager.defaultVersionId})…',
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                indeterminate ? 'Downloading…' : '${(progress * 100).toStringAsFixed(0)}%',
                style: TextStyle(
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                  fontSize: 12,
                ),
              ),
            ],
          ),
        ),
      );
    }

    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              'No Bibles installed yet.',
              style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
            ),
            const SizedBox(height: 6),
            Text(
              'Download one from the Bible Translations page.',
              textAlign: TextAlign.center,
              style: TextStyle(color: Theme.of(context).colorScheme.onSurface),
            ),
            const SizedBox(height: 16),
            OutlinedButton.icon(
              onPressed: onPushManager,
              icon: const Icon(Icons.download_rounded, size: 18),
              label: const Text('Manage Bibles'),
            ),
          ],
        ),
      ),
    );
  }
}

class _ChapterEmptyState extends StatelessWidget {
  const _ChapterEmptyState({
    required this.controller,
    required this.onRedownloadDefault,
  });

  final BibleController controller;
  final VoidCallback onRedownloadDefault;

  @override
  Widget build(BuildContext context) {
    final dm = BibleDownloadManager();
    final versionId =
        controller.selectedVersion?.shortname ?? BibleDownloadManager.defaultVersionId;
    final isOnline = OnlineBibleService.isOnlineVersion(versionId);
    if (!isOnline && dm.isDownloading(versionId)) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 32),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const CircularProgressIndicator(),
              const SizedBox(height: 16),
              Text(
                'Downloading Bible translation...',
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                ),
              ),
            ],
          ),
        ),
      );
    }
    final bookLabel = controller.displayBookName(controller.currentBook);
    final chapterLabel = bookLabel.isNotEmpty
        ? '$bookLabel ${controller.currentChapter}'
        : controller.displayChapterTitle(controller.currentChapter);
    final detailMessage = isOnline
        ? 'Could not load this online translation. Please check your internet connection and try again.'
        : 'The offline copy of this translation may be incomplete.';
    final buttonLabel = isOnline
        ? 'Retry $versionId'
        : (versionId == BibleDownloadManager.defaultVersionId
            ? 'Re-download Tamil Bible'
            : 'Re-download $versionId');
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.menu_book_outlined, size: 40,
                color: Theme.of(context).colorScheme.onSurfaceVariant),
            const SizedBox(height: 12),
            Text(
              'No verses found for $chapterLabel.',
              textAlign: TextAlign.center,
              style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
            ),
            const SizedBox(height: 6),
            Text(
              detailMessage,
              textAlign: TextAlign.center,
              style: TextStyle(color: Theme.of(context).colorScheme.onSurface),
            ),
            const SizedBox(height: 16),
            OutlinedButton.icon(
              onPressed: isOnline ? controller.retryCurrentChapter : onRedownloadDefault,
              icon: const Icon(Icons.refresh_rounded, size: 18),
              label: Text(buttonLabel),
            ),
          ],
        ),
      ),
    );
  }
}

class _ChapterHeader extends StatelessWidget {
  const _ChapterHeader({
    required this.chapter,
    required this.appearance,
    this.bookName,
    this.chapterTitle,
    this.isBookStart = false,
  });

  final int chapter;
  final ReaderAppearance appearance;
  final String? bookName;
  final String? chapterTitle;
  final bool isBookStart;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final hasBookName = bookName != null && bookName!.isNotEmpty;

    if (!isBookStart || !hasBookName) {
      return const SizedBox(height: 20);
    }

    return Padding(
      padding: const EdgeInsets.only(
        top: 20.0,
        bottom: 14.0,
        left: 16.0,
        right: 16.0,
      ),
      child: Text(
        bookName!,
        style: theme.textTheme.headlineSmall?.copyWith(
          fontWeight: FontWeight.bold,
          color: appearance.textColor(tokens),
          letterSpacing: 0.3,
        ),
        textAlign: TextAlign.center,
      ),
    );
  }
}

class _ChapterCopyrightFooter extends StatelessWidget {
  const _ChapterCopyrightFooter({
    required this.versionId,
    required this.appearance,
  });

  final String versionId;
  final ReaderAppearance appearance;

  @override
  Widget build(BuildContext context) {
    final meta = BibleDownloadManager.getMeta(versionId);
    final notice = (meta.attributionText != null &&
            meta.attributionText!.trim().isNotEmpty)
        ? meta.attributionText!.trim()
        : '${meta.name} (${meta.license})';
    final tokens = context.tokens;

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 20, 16, 12),
      child: Center(
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            borderRadius: BorderRadius.circular(999),
            onTap: () => _showCopyrightSheet(context, meta.name, notice),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
              decoration: BoxDecoration(
                color: tokens.surfaceVariant.withValues(alpha: 0.65),
                borderRadius: BorderRadius.circular(999),
                border: Border.all(
                  color: tokens.surfaceBorder.withValues(alpha: 0.75),
                  width: 1,
                ),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Flexible(
                    child: Text(
                      notice,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: appearance
                                .mutedTextColor(tokens)
                                .withValues(alpha: 0.82),
                            fontSize: 13,
                            height: 1.3,
                          ),
                    ),
                  ),
                  const SizedBox(width: 4),
                  Icon(
                    Icons.chevron_right_rounded,
                    size: 16,
                    color: appearance
                        .mutedTextColor(tokens)
                        .withValues(alpha: 0.72),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  void _showCopyrightSheet(
    BuildContext context,
    String versionName,
    String notice,
  ) {
    final tokens = context.tokens;
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: tokens.surface,
      constraints: const BoxConstraints(maxWidth: 640),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (sheetContext) {
        final sheetTokens = sheetContext.tokens;
        final textTheme = Theme.of(sheetContext).textTheme;
        return SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 36,
                  height: 4,
                  margin: const EdgeInsets.only(bottom: 16),
                  decoration: BoxDecoration(
                    color: sheetTokens.surfaceBorder,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              Text(
                versionName,
                style: textTheme.titleMedium?.copyWith(
                  color: sheetTokens.onSurface,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 10),
              Text(
                notice,
                style: textTheme.bodyMedium?.copyWith(
                  color: sheetTokens.onSurfaceMuted,
                  height: 1.5,
                ),
              ),
              const SizedBox(height: 18),
              Center(
                child: FilledButton.tonal(
                  onPressed: () => Navigator.of(sheetContext).pop(),
                  style: FilledButton.styleFrom(
                    shape: const StadiumBorder(),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 24,
                      vertical: 10,
                    ),
                  ),
                  child: const Text('Close'),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

