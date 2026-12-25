import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show ScrollDirection;
import 'package:flutter/services.dart';
import 'package:scrollable_positioned_list/scrollable_positioned_list.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../engines/scripture/services/bible_download_manager.dart';
import '../../engines/scripture/services/book_name_service.dart';
import '../../../shared/ui/bible_version_picker_sheet.dart';
import '../models/bible_verse.dart';
import '../services/bible_chapter_stream.dart';
import '../widgets/verse_item.dart';
import '../controllers/bible_audio_controller.dart';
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
    final version = s.selectedVersion;
    final downloads = controller.downloadManager;
    if (s.isLoading) {
      final id = version?.shortname;
      final transferring = id != null && downloads.isDownloading(id);
      final preparing = id != null && downloads.isPreparing(id);
      final progress = id != null && !downloads.isIndeterminate(id)
          ? downloads.getProgress(id)
          : null;
      return _ReaderStatus(
        message: preparing
            ? 'Preparing ${version!.name}…'
            : transferring
                ? 'Downloading ${version!.name}…'
                : 'Loading Bible…',
        progress: transferring && !preparing
            ? LinearProgressIndicator(value: progress)
            : const CircularProgressIndicator(),
      );
    }
    if (version == null) {
      return _ReaderStatus(
        message: 'Choose a Bible translation to start reading.',
        actions: [
          FilledButton(
            onPressed: () => BibleVersionPickerSheet.show(
              context,
              activeVersionId: '',
              onSelectVersion: controller.selectVersionById,
              onOpenManager: onPushManager,
            ),
            child: const Text('Choose translation'),
          ),
        ],
      );
    }
    if (s.chapterEmpty || s.totalRows == 0) {
      return _ChapterEmptyState(
        controller: controller,
        onRedownloadDefault: onRedownloadDefault,
      );
    }
    final verseIndex = s.index;
    final itemCount = s.totalRows;
    final isWholeBible = verseIndex != null;
    final reader = MaxWidthBox(
      maxWidth: kReadingMaxWidth,
      child: GestureDetector(
        behavior: HitTestBehavior.translucent,
        onTap: () {
          if (s.selection.isNotEmpty) {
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
          key: ValueKey((version.shortname, isWholeBible)),
          initialScrollIndex: controller.initialReaderRow.clamp(0, itemCount - 1),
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
                      ChapterCopyrightFooter(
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
                    ChapterCopyrightFooter(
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
    final preparing = controller.preparingVersion;
    final switchError = controller.versionSwitchError;
    if (preparing == null && switchError == null) return reader;
    return Column(children: [
      if (preparing != null) const LinearProgressIndicator(),
      Semantics(
        liveRegion: true,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          child: Text(preparing == null ? switchError! : 'Opening ${preparing.name}…'),
        ),
      ),
      Expanded(child: reader),
    ]);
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
    final bn = controller.bookNumber(book);
    final cid = bibleChapterId(bn, chapter);
    final crossRefs = s.loadedCrossRefs[cid]?[verse.number] ??
        (isCurrentCh ? (s.chapterCrossRefs[verse.number] ?? const []) : const []);
    final backgrounds = s.loadedBackgrounds[cid]?[verse.number] ??
        (isCurrentCh ? (s.chapterBackgrounds[verse.number] ?? const []) : const []);

    final target = (book: book, chapter: chapter, number: verse.number);
    final isVerseSelected = s.selection.containsKey(target);
    final isActionAnchor = target == s.selectionAnchor;

    return ListenableBuilder(
      listenable: BibleAudioController.instance,
      builder: (context, _) {
        final audioState = BibleAudioController.instance.state;
        final isAudioHighlighted = audioState.activeVerseNumber == verse.number &&
            audioState.activeBookNumber == bn &&
            audioState.activeChapter == chapter;

        final item = VerseItem(
          verse: verse,
          isSelected: isVerseSelected,
          isHighlighted:
              (isCurrentCh && s.highlightedVerse == verse.number) ||
                  isAudioHighlighted,
          highlightColorIndex: s.verseHighlights[highlightKey],
          hasNote: s.verseNotes.contains(highlightKey),
          appearance: controller.appearance,
          onVerseTap: () =>
              onVerseTap(verse.number, book: book, chapter: chapter),
          crossReferences: crossRefs,
          backgroundNotes: backgrounds,
          resolvedTexts: isCurrentCh ? s.crossRefTexts : const {},
          selectedCount: s.selection.length,
          onCopy: onCopy,
          onShare: onShare,
          onBookmark: onBookmark,
          onClear: onClear,
          onOpenStudyPage: (initialTab) => onOpenStudyPage(
            verse.number,
            initialTab: initialTab,
            book: book,
            chapter: chapter,
          ),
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
      },
    );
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

class _ReaderStatus extends StatelessWidget {
  const _ReaderStatus({
    required this.message,
    this.detail,
    this.progress,
    this.actions = const [],
  });

  final String message;
  final String? detail;
  final Widget? progress;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) => Center(
    child: SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 440),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (progress != null) ...[progress!, const SizedBox(height: 16)],
            Semantics(liveRegion: true, child: Text(message, textAlign: TextAlign.center)),
            if (detail != null) ...[
              const SizedBox(height: 8),
              Text(detail!, textAlign: TextAlign.center),
            ],
            if (actions.isNotEmpty) ...[
              const SizedBox(height: 16),
              Wrap(spacing: 8, runSpacing: 8, alignment: WrapAlignment.center, children: actions),
            ],
          ],
        ),
      ),
    ),
  );
}

class _ChapterEmptyState extends StatelessWidget {
  const _ChapterEmptyState({required this.controller, required this.onRedownloadDefault});

  final BibleController controller;
  final VoidCallback onRedownloadDefault;

  @override
  Widget build(BuildContext context) {
    final version = controller.selectedVersion!;
    final id = version.shortname;
    final downloads = controller.downloadManager;
    final canDownload = BibleDownloadManager.canDownload(BibleDownloadManager.getMeta(id));
    final local = downloads.isInstalled(id);
    final chapter = '${controller.displayBookName(controller.currentBook)} ${controller.currentChapter}';
    if (controller.downloadFailed) {
      return _ReaderStatus(
        message: 'Could not download ${version.name}.',
        detail: 'Try the download again, or read online without downloading.',
        actions: [
          FilledButton(onPressed: controller.retryCurrentChapter, child: const Text('Retry download')),
          TextButton(onPressed: controller.readSelectedVersionOnline, child: const Text('Read online')),
        ],
      );
    }
    return _ReaderStatus(
      message: local ? 'No verses found for $chapter.' : 'Could not load $chapter.',
      detail: local
          ? 'This chapter is missing from the offline copy. You can try reading it online.'
          : 'Check your internet connection and try again.',
      actions: [
        FilledButton(onPressed: controller.retryCurrentChapter, child: const Text('Retry chapter')),
        if (local && canDownload)
          TextButton(onPressed: controller.readSelectedVersionOnline, child: const Text('Read online')),
        if (canDownload)
          TextButton(
            onPressed: onRedownloadDefault,
            child: Text(local ? 'Repair offline copy' : 'Download for offline'),
          ),
      ],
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

/// Opens the attribution for the current translation from the chapter footer.
class ChapterCopyrightFooter extends StatelessWidget {
  const ChapterCopyrightFooter({
    super.key,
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
    showAdaptiveBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: tokens.surface,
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
