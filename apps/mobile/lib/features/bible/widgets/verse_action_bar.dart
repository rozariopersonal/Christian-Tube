import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../core/theme/highlight_palette.dart';
import '../../../shared/services/highlight_usage_service.dart';

/// Docked bottom-sheet verse action bar for the Bible reader.
///
/// Compact state:
/// - Drag handle + verse reference header
/// - Row 1: Full-width color pill (most-used colors first + 3 stacked mini-dots
///   to expand into a horizontally scrollable 28-color palette with a sticky
///   close button on the right)
/// - Row 2: Action cards (Save, Note, Copy, Share, Study)
///
/// Expanded state (drag/tap handle or tap Note):
/// - Hides colors and action cards
/// - Shows editable Notes field (auto-focused when opened via Note) and
///   Verse Study Links.
class VerseActionBar extends StatefulWidget {
  const VerseActionBar({
    super.key,
    this.selectedCount = 1,
    this.verseReferenceLabel,
    this.initialNoteText,
    this.crossRefCount = 0,
    required this.onCopy,
    required this.onShare,
    required this.onBookmark,
    required this.onNote,
    required this.onHighlightColor,
    this.onSaveNote,
    this.onOpenCrossRefs,
    this.onRemoveHighlight,
    this.onClear,
    this.onStudy,
    this.currentColorIndex,
    this.hasHighlight = false,
    this.isBookmarked = false,
    this.expandBelow = false,
  });

  final int selectedCount;
  final String? verseReferenceLabel;
  final String? initialNoteText;
  final int crossRefCount;
  final VoidCallback onCopy;
  final VoidCallback onShare;
  final VoidCallback onBookmark;
  final VoidCallback onNote;
  final ValueChanged<int> onHighlightColor;
  final ValueChanged<String>? onSaveNote;
  final VoidCallback? onOpenCrossRefs;
  final VoidCallback? onRemoveHighlight;
  final VoidCallback? onClear;
  final VoidCallback? onStudy;
  final int? currentColorIndex;
  final bool hasHighlight;
  final bool isBookmarked;
  final bool expandBelow;

  static const bookmarkKey = Key('verse_bar_bookmark');
  static const shareKey = Key('verse_bar_share');
  static const studyKey = Key('verse_bar_study');
  static const noteKey = Key('verse_bar_note');
  static const copyKey = Key('verse_bar_copy');
  static const expandPaletteKey = Key('verse_bar_expand_palette');
  static const closePaletteKey = Key('verse_bar_close_palette');
  static const relatedTabKey = Key('verse_bar_related_tab');
  static const savedTabKey = Key('verse_bar_saved_tab');
  static const swipeUpHintKey = Key('verse_bar_swipe_up_hint');

  @override
  State<VerseActionBar> createState() => _VerseActionBarState();
}

class _VerseActionBarState extends State<VerseActionBar> {
  bool _paletteExpanded = false;
  bool _sheetExpanded = false;
  int _expandedTabIndex = 0; // 0 = Related, 1 = Saved
  late List<int> _orderedColors;
  late TextEditingController _noteController;
  final FocusNode _noteFocusNode = FocusNode();

  @override
  void initState() {
    super.initState();
    _orderedColors =
        HighlightUsageService.instance.topColors(HighlightPalette.count);
    _noteController = TextEditingController(text: widget.initialNoteText ?? '');
  }

  @override
  void didUpdateWidget(covariant VerseActionBar oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.initialNoteText != widget.initialNoteText &&
        !_noteFocusNode.hasFocus) {
      _noteController.text = widget.initialNoteText ?? '';
    }
    if (oldWidget.verseReferenceLabel != widget.verseReferenceLabel) {
      _orderedColors =
          HighlightUsageService.instance.topColors(HighlightPalette.count);
    }
  }

  @override
  void dispose() {
    _noteController.dispose();
    _noteFocusNode.dispose();
    super.dispose();
  }

  void _toggleSheet([bool? forceOpen]) {
    setState(() {
      _sheetExpanded = forceOpen ?? !_sheetExpanded;
    });
  }

  void _openNoteExpanded() {
    if (widget.onSaveNote == null) {
      widget.onNote();
      return;
    }
    setState(() {
      _sheetExpanded = true;
      _expandedTabIndex = 1; // Saved tab
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) {
        _noteFocusNode.requestFocus();
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    if (widget.selectedCount == 0) return const SizedBox.shrink();
    final tokens = context.tokens;
    final headerText = widget.verseReferenceLabel ??
        '${widget.selectedCount} ${widget.selectedCount == 1 ? 'verse' : 'verses'} selected';

    return Center(
      heightFactor: 1.0,
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 640),
        child: Material(
          color: tokens.surface,
          elevation: 8,
          shadowColor: tokens.scrim.withValues(alpha: 0.16),
          borderRadius: const BorderRadius.vertical(top: Radius.circular(22)),
          child: SafeArea(
            top: false,
            child: AnimatedSize(
              duration: const Duration(milliseconds: 260),
              curve: Curves.easeOutCubic,
              alignment: Alignment.topCenter,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTap: () => _toggleSheet(),
                      onVerticalDragEnd: (details) {
                        final v = details.primaryVelocity ?? 0;
                        if (v < -150) {
                          _toggleSheet(true);
                        } else if (v > 150) {
                          if (_sheetExpanded) {
                            _toggleSheet(false);
                          } else {
                            widget.onClear?.call();
                          }
                        }
                      },
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 6),
                        child: Center(
                          child: Container(
                            width: 36,
                            height: 4,
                            decoration: BoxDecoration(
                              color: tokens.surfaceBorder,
                              borderRadius: BorderRadius.circular(2),
                            ),
                          ),
                        ),
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.only(top: 2, bottom: 12),
                      child: Text(
                        headerText,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(
                              color: tokens.onSurface,
                              fontWeight: FontWeight.w600,
                              fontSize: 13,
                            ),
                      ),
                    ),
                    _buildColorRow(tokens),
                    const SizedBox(height: 14),
                    _buildActionsRow(context, tokens),
                    const SizedBox(height: 10),
                    InkWell(
                      key: VerseActionBar.swipeUpHintKey,
                      borderRadius: BorderRadius.circular(12),
                      onTap: () => _toggleSheet(),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 12, vertical: 4),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              _sheetExpanded
                                  ? Icons.keyboard_arrow_down_rounded
                                  : Icons.keyboard_arrow_up_rounded,
                              size: 16,
                              color: tokens.onSurfaceMuted,
                            ),
                            const SizedBox(width: 2),
                            Flexible(
                              child: Text(
                                _sheetExpanded
                                    ? 'Swipe down'
                                    : 'Swipe up for more',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: Theme.of(context)
                                    .textTheme
                                    .bodySmall
                                    ?.copyWith(
                                      color: tokens.onSurfaceMuted,
                                      fontSize: 12,
                                      fontWeight: FontWeight.w500,
                                    ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    if (_sheetExpanded) ...[
                      const SizedBox(height: 12),
                      ConstrainedBox(
                        constraints: BoxConstraints(
                          maxHeight:
                              MediaQuery.sizeOf(context).height * 0.42,
                        ),
                        child: SingleChildScrollView(
                          child: _buildExpandedDetails(context, tokens),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildColorRow(AppTokens tokens) {
    final showClear = widget.hasHighlight && widget.onRemoveHighlight != null;
    final quickCount = showClear ? 5 : 6;
    final quickIndices = _orderedColors.take(quickCount).toList();
    final miniIndices = _orderedColors.skip(quickCount).take(3).toList();

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: AnimatedSwitcher(
        duration: const Duration(milliseconds: 200),
        child: _paletteExpanded
            ? Row(
                key: const ValueKey('expanded_palette'),
                children: [
                  Expanded(
                    child: SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(
                        children: [
                          if (widget.hasHighlight &&
                              widget.onRemoveHighlight != null) ...[
                            _ClearSwatchButton(
                              onTap: widget.onRemoveHighlight!,
                              tokens: tokens,
                            ),
                            const SizedBox(width: 10),
                          ],
                          for (int i = 0; i < _orderedColors.length; i++) ...[
                            if (i > 0) const SizedBox(width: 10),
                            _ColorDot(
                              color: HighlightPalette.colorFor(
                                _orderedColors[i],
                              ),
                              isActive: widget.hasHighlight &&
                                  widget.currentColorIndex ==
                                      _orderedColors[i],
                              onTap: () => widget
                                  .onHighlightColor(_orderedColors[i]),
                              accentColor: tokens.accent,
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  InkWell(
                    key: VerseActionBar.closePaletteKey,
                    borderRadius: BorderRadius.circular(999),
                    onTap: () => setState(() => _paletteExpanded = false),
                    child: Container(
                      width: 34,
                      height: 34,
                      decoration: BoxDecoration(
                        color: tokens.onSurface,
                        shape: BoxShape.circle,
                      ),
                      child: Icon(
                        Icons.close_rounded,
                        size: 18,
                        color: tokens.surface,
                      ),
                    ),
                  ),
                ],
              )
            : Row(
                key: const ValueKey('compact_palette'),
                children: [
                  Expanded(
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        if (showClear)
                          _ClearSwatchButton(
                            onTap: widget.onRemoveHighlight!,
                            tokens: tokens,
                          ),
                        for (int i = 0; i < quickIndices.length; i++)
                          _ColorDot(
                            color: HighlightPalette.colorFor(quickIndices[i]),
                            isActive: widget.hasHighlight &&
                                widget.currentColorIndex == quickIndices[i],
                            onTap: () =>
                                widget.onHighlightColor(quickIndices[i]),
                            accentColor: tokens.accent,
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 10),
                  InkWell(
                    key: VerseActionBar.expandPaletteKey,
                    borderRadius: BorderRadius.circular(14),
                    onTap: () => setState(() => _paletteExpanded = true),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 4,
                        vertical: 6,
                      ),
                      child: SizedBox(
                        width: 34,
                        height: 20,
                        child: Stack(
                          children: [
                            for (int i = 0; i < miniIndices.length; i++)
                              Positioned(
                                left: i * 9.0,
                                top: 2,
                                child: Container(
                                  width: 16,
                                  height: 16,
                                  decoration: BoxDecoration(
                                    color: HighlightPalette.colorFor(
                                      miniIndices[i],
                                    ),
                                    shape: BoxShape.circle,
                                    border: Border.all(
                                      color: tokens.surface,
                                      width: 1.5,
                                    ),
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ],
              ),
      ),
    );
  }

  Widget _buildActionsRow(BuildContext context, AppTokens tokens) {
    return SizedBox(
      width: double.infinity,
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(
          children: [
            _ActionCard(
              key: VerseActionBar.bookmarkKey,
              icon: widget.isBookmarked
                  ? Icons.bookmark_rounded
                  : Icons.bookmark_add_outlined,
              label: widget.isBookmarked ? 'Saved' : 'Save',
              isActive: widget.isBookmarked,
              onTap: widget.onBookmark,
              tokens: tokens,
            ),
            const SizedBox(width: 8),
            _ActionCard(
              key: VerseActionBar.noteKey,
              icon: Icons.edit_note_rounded,
              label: 'Note',
              onTap: _openNoteExpanded,
              tokens: tokens,
            ),
            const SizedBox(width: 8),
            _ActionCard(
              key: VerseActionBar.copyKey,
              icon: Icons.copy_rounded,
              label: 'Copy',
              onTap: widget.onCopy,
              tokens: tokens,
            ),
            const SizedBox(width: 8),
            _ActionCard(
              key: VerseActionBar.shareKey,
              icon: Icons.ios_share_rounded,
              label: 'Share',
              onTap: widget.onShare,
              tokens: tokens,
            ),
            if (widget.onStudy != null) ...[
              const SizedBox(width: 8),
              _ActionCard(
                key: VerseActionBar.studyKey,
                icon: Icons.auto_stories_outlined,
                label: 'Study',
                onTap: widget.onStudy!,
                tokens: tokens,
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildExpandedDetails(BuildContext context, AppTokens tokens) {
    final textTheme = Theme.of(context).textTheme;
    return Column(
      key: const ValueKey('expanded_details'),
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Center(
          child: Container(
            padding: const EdgeInsets.all(3),
            decoration: BoxDecoration(
              color: tokens.surfaceVariant,
              borderRadius: BorderRadius.circular(999),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                _SheetSegmentTab(
                  key: VerseActionBar.relatedTabKey,
                  label: 'Related',
                  isActive: _expandedTabIndex == 0,
                  onTap: () => setState(() => _expandedTabIndex = 0),
                  tokens: tokens,
                ),
                _SheetSegmentTab(
                  key: VerseActionBar.savedTabKey,
                  label: 'Saved',
                  isActive: _expandedTabIndex == 1,
                  onTap: () => setState(() => _expandedTabIndex = 1),
                  tokens: tokens,
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),
        AnimatedSwitcher(
          duration: const Duration(milliseconds: 180),
          child: _expandedTabIndex == 0
              ? _buildRelatedTab(textTheme, tokens)
              : _buildSavedTab(textTheme, tokens),
        ),
      ],
    );
  }

  Widget _buildRelatedTab(TextTheme textTheme, AppTokens tokens) {
    return Column(
      key: const ValueKey('related_tab_panel'),
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'VERSE STUDY LINKS',
          style: textTheme.labelSmall?.copyWith(
            color: tokens.onSurfaceMuted,
            fontWeight: FontWeight.w600,
            letterSpacing: 0.5,
          ),
        ),
        const SizedBox(height: 8),
        if (widget.onOpenCrossRefs != null)
          _StudyLinkTile(
            label: widget.crossRefCount > 0
                ? 'Cross References (${widget.crossRefCount})'
                : 'Cross References',
            onTap: widget.onOpenCrossRefs!,
            tokens: tokens,
          ),
        if (widget.onOpenCrossRefs != null && widget.onStudy != null)
          const SizedBox(height: 8),
        if (widget.onStudy != null)
          _StudyLinkTile(
            label: 'Open Verse Study & Commentary',
            onTap: widget.onStudy!,
            tokens: tokens,
          ),
        if (widget.onOpenCrossRefs == null && widget.onStudy == null)
          Text(
            'Tap Study to explore cross references and commentary.',
            style: textTheme.bodySmall?.copyWith(color: tokens.onSurfaceMuted),
          ),
      ],
    );
  }

  Widget _buildSavedTab(TextTheme textTheme, AppTokens tokens) {
    return Column(
      key: const ValueKey('saved_tab_panel'),
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              'YOUR NOTE',
              style: textTheme.labelSmall?.copyWith(
                color: tokens.onSurfaceMuted,
                fontWeight: FontWeight.w600,
                letterSpacing: 0.5,
              ),
            ),
            if (widget.onSaveNote != null)
              TextButton(
                onPressed: () {
                  widget.onSaveNote!(_noteController.text);
                  _noteFocusNode.unfocus();
                },
                style: TextButton.styleFrom(
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  minimumSize: const Size(0, 32),
                ),
                child: Text(
                  'Save Note',
                  style: TextStyle(
                    color: tokens.accent,
                    fontWeight: FontWeight.w600,
                    fontSize: 13,
                  ),
                ),
              ),
          ],
        ),
        const SizedBox(height: 4),
        TextField(
          controller: _noteController,
          focusNode: _noteFocusNode,
          minLines: 2,
          maxLines: 4,
          style: textTheme.bodyMedium?.copyWith(
            color: tokens.onSurface,
            height: 1.45,
          ),
          decoration: InputDecoration(
            hintText: 'Write a note...',
            hintStyle: TextStyle(color: tokens.onSurfaceMuted),
            filled: true,
            fillColor: tokens.surfaceVariant,
            contentPadding: const EdgeInsets.all(12),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(12),
              borderSide: BorderSide(color: tokens.surfaceBorder),
            ),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(12),
              borderSide: BorderSide(color: tokens.surfaceBorder),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(12),
              borderSide: BorderSide(color: tokens.accent, width: 1.5),
            ),
          ),
        ),
        const SizedBox(height: 10),
        InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: widget.onBookmark,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            decoration: BoxDecoration(
              color: tokens.surfaceVariant,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: tokens.surfaceBorder),
            ),
            child: Row(
              children: [
                Icon(
                  widget.isBookmarked
                      ? Icons.bookmark_rounded
                      : Icons.bookmark_add_outlined,
                  size: 18,
                  color: widget.isBookmarked
                      ? tokens.accent
                      : tokens.onSurfaceMuted,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Bookmark',
                    style: textTheme.bodySmall?.copyWith(
                      color: tokens.onSurface,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                Text(
                  widget.isBookmarked ? 'Saved' : 'Save Verse',
                  style: textTheme.bodySmall?.copyWith(
                    color: tokens.accent,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _ColorDot extends StatelessWidget {
  const _ColorDot({
    required this.color,
    required this.isActive,
    required this.onTap,
    required this.accentColor,
  });

  final Color color;
  final bool isActive;
  final VoidCallback onTap;
  final Color accentColor;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: 34,
        height: 34,
        decoration: BoxDecoration(
          color: color,
          shape: BoxShape.circle,
          border: isActive ? Border.all(color: accentColor, width: 2.5) : null,
        ),
      ),
    );
  }
}

class _ClearSwatchButton extends StatelessWidget {
  const _ClearSwatchButton({
    required this.onTap,
    required this.tokens,
  });

  final VoidCallback onTap;
  final AppTokens tokens;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: 34,
        height: 34,
        decoration: BoxDecoration(
          color: tokens.surfaceVariant,
          shape: BoxShape.circle,
        ),
        child: Icon(
          Icons.close_rounded,
          size: 18,
          color: tokens.onSurface,
        ),
      ),
    );
  }
}

class _ActionCard extends StatelessWidget {
  const _ActionCard({
    super.key,
    required this.icon,
    required this.label,
    required this.onTap,
    required this.tokens,
    this.isActive = false,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final AppTokens tokens;
  final bool isActive;

  @override
  Widget build(BuildContext context) {
    final fg = isActive ? tokens.accent : tokens.onSurface;
    return InkWell(
      borderRadius: BorderRadius.circular(14),
      onTap: onTap,
      child: SizedBox(
        width: 58,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 48,
              height: 48,
              decoration: BoxDecoration(
                color: isActive
                    ? tokens.accent.withValues(alpha: 0.14)
                    : tokens.surfaceVariant,
                borderRadius: BorderRadius.circular(14),
              ),
              child: Icon(icon, size: 22, color: fg),
            ),
            const SizedBox(height: 6),
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: Theme.of(context).textTheme.labelSmall?.copyWith(
                    color: fg,
                    fontWeight: FontWeight.w500,
                    fontSize: 11.5,
                  ),
            ),
          ],
        ),
      ),
    );
  }
}

class _StudyLinkTile extends StatelessWidget {
  const _StudyLinkTile({
    required this.label,
    required this.onTap,
    required this.tokens,
  });

  final String label;
  final VoidCallback onTap;
  final AppTokens tokens;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: tokens.surfaceVariant,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Flexible(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                        color: tokens.onSurface,
                        fontWeight: FontWeight.w500,
                        fontSize: 13,
                      ),
                ),
              ),
              Icon(
                Icons.chevron_right_rounded,
                size: 18,
                color: tokens.onSurfaceMuted,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SheetSegmentTab extends StatelessWidget {
  const _SheetSegmentTab({
    super.key,
    required this.label,
    required this.isActive,
    required this.onTap,
    required this.tokens,
  });

  final String label;
  final bool isActive;
  final VoidCallback onTap;
  final AppTokens tokens;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 6),
        decoration: BoxDecoration(
          color: isActive ? tokens.surface : Colors.transparent,
          borderRadius: BorderRadius.circular(999),
          boxShadow: isActive
              ? [
                  BoxShadow(
                    color: tokens.scrim.withValues(alpha: 0.08),
                    blurRadius: 4,
                    offset: const Offset(0, 1),
                  ),
                ]
              : null,
        ),
        child: Text(
          label,
          style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: isActive ? tokens.onSurface : tokens.onSurfaceMuted,
                fontWeight: FontWeight.w600,
                fontSize: 12.5,
              ),
        ),
      ),
    );
  }
}
