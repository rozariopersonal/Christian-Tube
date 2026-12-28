import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/theme/highlight_palette.dart';
import '../../../shared/services/highlight_usage_service.dart';

/// Docked bottom-sheet verse action bar for the Bible reader.
///
/// Default state:
/// - Drag handle + verse reference header
/// - Color swatch row (most-used colors first + 3 stacked mini-dots to expand
///   into a horizontally scrollable 28-color palette)
/// - Action tiles (Save, Note, Copy, Share, Study)
///
/// Note state (when tapping Note):
/// - Replaces the sheet content with an inline note editor (auto-focused).
class VerseActionBar extends StatefulWidget {
  const VerseActionBar({
    super.key,
    this.selectedCount = 1,
    this.verseReferenceLabel,
    this.selectionUnitLabel = 'verse',
    this.selectionUnitPluralLabel,
    this.selectionTitle,
    this.initialNoteText,
    required this.onCopy,
    required this.onShare,
    this.onBookmark,
    required this.onNote,
    required this.onHighlightColor,
    this.onSaveNote,
    this.onRemoveHighlight,
    this.onClear,
    this.onStudy,
    this.onAskAi,
    this.currentColorIndex,
    this.hasHighlight = false,
    this.isBookmarked = false,
    this.expandBelow = false,
  });

  final int selectedCount;
  final String? verseReferenceLabel;
  final String selectionUnitLabel;
  final String? selectionUnitPluralLabel;
  final String? selectionTitle;
  final String? initialNoteText;
  final VoidCallback onCopy;
  final VoidCallback onShare;
  final VoidCallback? onBookmark;
  final VoidCallback onNote;
  final ValueChanged<int> onHighlightColor;
  final ValueChanged<String>? onSaveNote;
  final VoidCallback? onRemoveHighlight;
  final VoidCallback? onClear;
  final VoidCallback? onStudy;
  final VoidCallback? onAskAi;
  final int? currentColorIndex;
  final bool hasHighlight;
  final bool isBookmarked;
  final bool expandBelow;

  static const bookmarkKey = Key('verse_bar_bookmark');
  static const shareKey = Key('verse_bar_share');
  static const studyKey = Key('verse_bar_study');
  static const askAiKey = Key('verse_bar_ask_ai');
  static const noteKey = Key('verse_bar_note');
  static const copyKey = Key('verse_bar_copy');
  static const colorScrollKey = Key('verse_bar_color_scroll');
  static Key colorDotKey(int colorIndex) => Key('verse_bar_color_$colorIndex');
  static const cancelNoteKey = Key('verse_bar_cancel_note');
  static const saveNoteKey = Key('verse_bar_save_note');

  @override
  State<VerseActionBar> createState() => _VerseActionBarState();
}

class _VerseActionBarState extends State<VerseActionBar> {
  bool _editingNote = false;
  late List<int> _orderedColors;
  late TextEditingController _noteController;
  final FocusNode _noteFocusNode = FocusNode();
  final ScrollController _colorScrollController = ScrollController();

  @override
  void initState() {
    super.initState();
    _orderedColors = HighlightUsageService.instance.topColors(
      HighlightPalette.count,
    );
    _noteController = TextEditingController(text: widget.initialNoteText ?? '');
    _scheduleScrollToSelected(animate: false);
  }

  @override
  void didUpdateWidget(covariant VerseActionBar oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.initialNoteText != widget.initialNoteText &&
        !_noteFocusNode.hasFocus) {
      _noteController.text = widget.initialNoteText ?? '';
    }
    final refChanged =
        oldWidget.verseReferenceLabel != widget.verseReferenceLabel;
    if (refChanged) {
      _orderedColors = HighlightUsageService.instance.topColors(
        HighlightPalette.count,
      );
    }
    if (refChanged ||
        oldWidget.hasHighlight != widget.hasHighlight ||
        oldWidget.currentColorIndex != widget.currentColorIndex) {
      _scheduleScrollToSelected(animate: true);
    }
  }

  @override
  void dispose() {
    _colorScrollController.dispose();
    _noteController.dispose();
    _noteFocusNode.dispose();
    super.dispose();
  }

  void _scheduleScrollToSelected({required bool animate}) {
    if (!widget.hasHighlight || widget.currentColorIndex == null) return;
    final listIndex = _orderedColors.indexOf(widget.currentColorIndex!);
    if (listIndex < 0) return;

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_colorScrollController.hasClients) return;
      final position = _colorScrollController.position;
      const itemExtent = 50.0; // 48px touch target + 2px spacing
      final itemCenter = listIndex * itemExtent + AppDimens.minTouchTarget / 2;
      final target = (itemCenter - position.viewportDimension / 2).clamp(
        0.0,
        position.maxScrollExtent,
      );
      if (animate) {
        _colorScrollController.animateTo(
          target,
          duration: const Duration(milliseconds: 260),
          curve: Curves.easeOutCubic,
        );
      } else {
        _colorScrollController.jumpTo(target);
      }
    });
  }

  void _openNoteEditor() {
    if (widget.onSaveNote == null) {
      widget.onNote();
      return;
    }
    setState(() {
      _editingNote = true;
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) {
        _noteFocusNode.requestFocus();
      }
    });
  }

  void _closeNoteEditor() {
    _noteFocusNode.unfocus();
    setState(() {
      _editingNote = false;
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
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: AppDimens.md),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 640),
          child: Material(
            color: tokens.surface,
            elevation: 10,
            shadowColor: tokens.scrim.withValues(alpha: 0.18),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(AppDimens.radiusPill),
              side: BorderSide(color: tokens.surfaceBorder),
            ),
            clipBehavior: Clip.antiAlias,
            child: SafeArea(
              top: false,
              child: AnimatedSize(
                duration: const Duration(milliseconds: 260),
                curve: Curves.easeOutCubic,
                alignment: Alignment.topCenter,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      GestureDetector(
                        behavior: HitTestBehavior.opaque,
                        onVerticalDragEnd: (details) {
                          final v = details.primaryVelocity ?? 0;
                          if (v > 150) {
                            if (_editingNote) {
                              _closeNoteEditor();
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
                        padding: const EdgeInsets.fromLTRB(2, 0, 2, 12),
                        child: Row(
                          children: [
                            Container(
                              width: 36,
                              height: 36,
                              decoration: BoxDecoration(
                                color: tokens.accent.withValues(alpha: 0.12),
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Icon(
                                Icons.auto_awesome_rounded,
                                size: 19,
                                color: tokens.accentText,
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    widget.selectionTitle ??
                                        (widget.selectedCount == 1
                                            ? 'Selected ${widget.selectionUnitLabel}'
                                            : 'Selected ${widget.selectionUnitPluralLabel ?? '${widget.selectionUnitLabel}s'}'),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: Theme.of(context)
                                        .textTheme
                                        .labelLarge
                                        ?.copyWith(
                                          color: tokens.onSurface,
                                          fontWeight: FontWeight.w700,
                                        ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    headerText,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: Theme.of(context)
                                        .textTheme
                                        .labelSmall
                                        ?.copyWith(
                                          color: tokens.onSurfaceMuted,
                                        ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                      AnimatedSwitcher(
                        duration: const Duration(milliseconds: 200),
                        switchInCurve: Curves.easeOutCubic,
                        switchOutCurve: Curves.easeInCubic,
                        child: _editingNote
                            ? _buildNoteEditor(context, tokens)
                            : Column(
                                key: const ValueKey('verse_bar_actions_view'),
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  _buildColorRow(tokens),
                                  const SizedBox(height: 14),
                                  _buildActionsRow(context, tokens),
                                ],
                              ),
                      ),
                    ],
                  ),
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

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        children: [
          if (showClear) ...[
            _ClearSwatchButton(
              onTap: widget.onRemoveHighlight!,
              tokens: tokens,
            ),
            const SizedBox(width: 10),
          ],
          Expanded(
            child: Container(
              height: 48,
              decoration: BoxDecoration(
                color: tokens.surfaceVariant.withValues(alpha: 0.58),
                border: Border.all(color: tokens.surfaceBorder),
                borderRadius: BorderRadius.circular(16),
              ),
              child: Row(
                children: [
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 8),
                    child: Icon(
                      Icons.palette_outlined,
                      size: 18,
                      color: tokens.onSurfaceMuted,
                    ),
                  ),
                  Container(width: 1, height: 24, color: tokens.surfaceBorder),
                  Expanded(
                    child: SingleChildScrollView(
                      key: VerseActionBar.colorScrollKey,
                      controller: _colorScrollController,
                      scrollDirection: Axis.horizontal,
                      child: Row(
                        children: [
                          for (int i = 0; i < _orderedColors.length; i++) ...[
                            if (i > 0) const SizedBox(width: 2),
                            _ColorDot(
                              key: VerseActionBar.colorDotKey(
                                _orderedColors[i],
                              ),
                              color: HighlightPalette.colorFor(
                                _orderedColors[i],
                              ),
                              isActive: widget.hasHighlight &&
                                  widget.currentColorIndex == _orderedColors[i],
                              onTap: () =>
                                  widget.onHighlightColor(_orderedColors[i]),
                              accentColor: tokens.accent,
                              onColor: HighlightPalette.onColorFor(
                                _orderedColors[i],
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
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
            if (widget.onAskAi != null) ...[
              _ActionCard(
                key: VerseActionBar.askAiKey,
                icon: Icons.auto_awesome_rounded,
                label: 'Ask AI',
                isActive: true,
                onTap: widget.onAskAi!,
                tokens: tokens,
              ),
              const SizedBox(width: 8),
            ],
            if (widget.onBookmark != null) ...[
              _ActionCard(
                key: VerseActionBar.bookmarkKey,
                icon: widget.isBookmarked
                    ? Icons.bookmark_rounded
                    : Icons.bookmark_add_outlined,
                label: widget.isBookmarked ? 'Saved' : 'Save',
                isActive: widget.isBookmarked,
                onTap: widget.onBookmark!,
                tokens: tokens,
              ),
              const SizedBox(width: 8),
            ],
            _ActionCard(
              key: VerseActionBar.noteKey,
              icon: Icons.edit_note_rounded,
              label: 'Note',
              onTap: _openNoteEditor,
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

  Widget _buildNoteEditor(BuildContext context, AppTokens tokens) {
    final textTheme = Theme.of(context).textTheme;
    return Column(
      key: const ValueKey('verse_bar_note_editor'),
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                'YOUR NOTE',
                style: textTheme.labelSmall?.copyWith(
                  color: tokens.onSurfaceMuted,
                  fontWeight: FontWeight.w600,
                  letterSpacing: 0.5,
                ),
              ),
            ),
            TextButton(
              key: VerseActionBar.cancelNoteKey,
              onPressed: _closeNoteEditor,
              style: TextButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 10),
                minimumSize: const Size(0, 32),
              ),
              child: Text(
                'Cancel',
                style: TextStyle(
                  color: tokens.onSurfaceMuted,
                  fontWeight: FontWeight.w500,
                  fontSize: 13,
                ),
              ),
            ),
            TextButton(
              key: VerseActionBar.saveNoteKey,
              onPressed: () {
                widget.onSaveNote?.call(_noteController.text);
                _closeNoteEditor();
              },
              style: TextButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 10),
                minimumSize: const Size(0, 32),
              ),
              child: Text(
                'Save Note',
                style: TextStyle(
                  color: tokens.accentText,
                  fontWeight: FontWeight.w600,
                  fontSize: 13,
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 6),
        TextField(
          controller: _noteController,
          focusNode: _noteFocusNode,
          minLines: 3,
          maxLines: 5,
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
      ],
    );
  }
}

class _ColorDot extends StatelessWidget {
  const _ColorDot({
    super.key,
    required this.color,
    required this.isActive,
    required this.onTap,
    required this.accentColor,
    required this.onColor,
  });

  final Color color;
  final bool isActive;
  final VoidCallback onTap;
  final Color accentColor;
  final Color onColor;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: SizedBox(
        width: AppDimens.minTouchTarget,
        height: AppDimens.minTouchTarget,
        child: Center(
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 150),
            width: isActive ? 27 : 24,
            height: isActive ? 27 : 24,
            decoration: BoxDecoration(
              color: color,
              shape: BoxShape.circle,
              border: Border.all(
                color: isActive
                    ? accentColor
                    : accentColor.withValues(alpha: 0.24),
                width: isActive ? 2 : 1,
              ),
            ),
            child: isActive
                ? Icon(Icons.check_rounded, size: 15, color: onColor)
                : null,
          ),
        ),
      ),
    );
  }
}

class _ClearSwatchButton extends StatelessWidget {
  const _ClearSwatchButton({required this.onTap, required this.tokens});

  final VoidCallback onTap;
  final AppTokens tokens;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: SizedBox(
        width: AppDimens.minTouchTarget,
        height: AppDimens.minTouchTarget,
        child: Center(
          child: Container(
            width: 28,
            height: 28,
            decoration: BoxDecoration(
              color: tokens.surfaceVariant,
              shape: BoxShape.circle,
            ),
            child: Icon(Icons.close_rounded, size: 18, color: tokens.onSurface),
          ),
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
      borderRadius: BorderRadius.circular(15),
      onTap: onTap,
      child: SizedBox(
        width: 60,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            AnimatedContainer(
              duration: const Duration(milliseconds: 150),
              width: 40,
              height: 40,
              decoration: BoxDecoration(
                color: isActive
                    ? tokens.accent.withValues(alpha: 0.14)
                    : tokens.surfaceVariant.withValues(alpha: 0.72),
                borderRadius: BorderRadius.circular(13),
              ),
              child: Icon(icon, size: 20, color: fg),
            ),
            const SizedBox(height: 5),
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
