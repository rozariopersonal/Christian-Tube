import 'package:flutter/material.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/services/reader_appearance.dart';
import '../controllers/bible_controller.dart';

class BibleBottomNav extends StatelessWidget {
  const BibleBottomNav({
    super.key,
    required this.controller,
    required this.onShowBookChapterSelector,
    required this.onCopy,
    required this.onShare,
    required this.onBookmark,
    required this.onHighlight,
    required this.onNote,
    required this.onClear,
    required this.onStudy,
  });

  final BibleController controller;
  final VoidCallback onShowBookChapterSelector;
  final VoidCallback onCopy;
  final VoidCallback onShare;
  final VoidCallback onBookmark;
  final VoidCallback onHighlight;
  final VoidCallback onNote;
  final VoidCallback onClear;
  final VoidCallback? onStudy;

  @override
  Widget build(BuildContext context) {
    final s = controller.state;
    final appearance = controller.appearance;

    return _ChapterNav(
      appearance: appearance,
      canFetchPrev: s.canFetchPrev,
      canFetchNext: s.canFetchNext,
      onPrev: controller.fetchPrevChapter,
      onNext: controller.fetchNextChapter,
      onShowBookChapterSelector: onShowBookChapterSelector,
      currentBookLabel: '${controller.displayBookName(controller.currentBook)} '
          '${controller.currentChapter}',
    );
  }
}

class _ChapterNav extends StatelessWidget {
  const _ChapterNav({
    required this.appearance,
    required this.canFetchPrev,
    required this.canFetchNext,
    required this.onPrev,
    required this.onNext,
    required this.onShowBookChapterSelector,
    required this.currentBookLabel,
  });

  final ReaderAppearance appearance;
  final bool canFetchPrev;
  final bool canFetchNext;
  final VoidCallback onPrev;
  final VoidCallback onNext;
  final VoidCallback onShowBookChapterSelector;
  final String currentBookLabel;

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textCol = appearance.textColor(tokens);
    final mutedCol = appearance.mutedTextColor(tokens);
    final disabledCol = mutedCol.withValues(alpha: 0.35);

    return Container(
      width: double.infinity,
      decoration: BoxDecoration(
        color: appearance.surface(tokens),
        boxShadow: [
          BoxShadow(
            color: tokens.scrim.withValues(alpha: 0.08),
            blurRadius: 8,
            offset: const Offset(0, -2),
          ),
        ],
      ),
      child: SafeArea(
        top: false,
        child: SizedBox(
          height: 48,
          child: Material(
            color: Colors.transparent,
            child: Row(
              children: [
                Semantics(
                  label: 'Previous chapter',
                  button: true,
                  child: IconButton(
                    onPressed: canFetchPrev ? onPrev : null,
                    tooltip: 'Previous chapter',
                    icon: const Icon(Icons.chevron_left_rounded, size: 26),
                    color: canFetchPrev ? mutedCol : disabledCol,
                    padding: EdgeInsets.zero,
                    constraints:
                        const BoxConstraints.tightFor(width: 52, height: 48),
                  ),
                ),
                Expanded(
                  child: Semantics(
                    label: 'Book and chapter selector: $currentBookLabel',
                    button: true,
                    child: InkWell(
                      onTap: onShowBookChapterSelector,
                      child: SizedBox(
                        height: 48,
                        child: Center(
                          child: Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 8),
                            child: FittedBox(
                              fit: BoxFit.scaleDown,
                              child: Text(
                                currentBookLabel,
                                style: TextStyle(
                                  color: textCol,
                                  fontWeight: FontWeight.w600,
                                  fontSize: 15,
                                  letterSpacing: -0.2,
                                ),
                                maxLines: 1,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
                Semantics(
                  label: 'Next chapter',
                  button: true,
                  child: IconButton(
                    onPressed: canFetchNext ? onNext : null,
                    tooltip: 'Next chapter',
                    icon: const Icon(Icons.chevron_right_rounded, size: 26),
                    color: canFetchNext ? mutedCol : disabledCol,
                    padding: EdgeInsets.zero,
                    constraints:
                        const BoxConstraints.tightFor(width: 52, height: 48),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
