import 'package:flutter/material.dart';

import '../../../core/layout/adaptivity.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import 'search_chip_button.dart';

enum SearchBulkAction { playNow, watchLater, createPlaylist }

/// Selection header strip showing `N selected`, `Select all` / `Deselect all`,
/// and `Cancel` chips.
class SearchSelectionHeader extends StatelessWidget {
  final int selectedCount;
  final bool allSelected;
  final VoidCallback onToggleSelectAll;
  final VoidCallback onCancel;

  const SearchSelectionHeader({
    super.key,
    required this.selectedCount,
    required this.allSelected,
    required this.onToggleSelectAll,
    required this.onCancel,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);

    return Container(
      decoration: BoxDecoration(
        color: tokens.surface,
        border: Border(
          bottom: BorderSide(color: tokens.surfaceBorder, width: 1),
        ),
      ),
      child: MaxWidthBox(
        heightFactor: 1.0,
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        child: Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 8,
          runSpacing: 8,
          children: [
            Text(
              '$selectedCount selected',
              style: theme.textTheme.bodyMedium?.copyWith(
                fontWeight: FontWeight.w700,
                color: tokens.onSurface,
              ),
            ),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                SearchChipButton(
                  useOnboardingStyle: true,
                  label: allSelected ? 'Deselect all' : 'Select all',
                  outlined: true,
                  onTap: onToggleSelectAll,
                ),
                SearchChipButton(
                  useOnboardingStyle: true,
                  label: 'Cancel',
                  onTap: onCancel,
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// Bottom action bar mounted in `Scaffold.bottomNavigationBar` during
/// Multi-Select Mode.
class SearchSelectionBar extends StatelessWidget {
  final int selectedCount;
  final SearchBulkAction? activeAction;
  final VoidCallback onPlayNow;
  final VoidCallback onWatchLater;
  final VoidCallback onCreatePlaylist;

  const SearchSelectionBar({
    super.key,
    required this.selectedCount,
    this.activeAction,
    required this.onPlayNow,
    required this.onWatchLater,
    required this.onCreatePlaylist,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final busy = activeAction != null;
    final enabled = selectedCount > 0 && !busy;

    return Container(
      decoration: BoxDecoration(
        color: tokens.surface,
        border: Border(
          top: BorderSide(color: tokens.surfaceBorder, width: 1),
        ),
      ),
      child: SafeArea(
        top: false,
        child: MaxWidthBox(
          heightFactor: 1.0,
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                SearchChipButton(
                  useOnboardingStyle: true,
                  label: 'Play Now',
                  icon: Icons.play_arrow_rounded,
                  selected: true,
                  enabled: enabled,
                  isLoading: activeAction == SearchBulkAction.playNow,
                  onTap: onPlayNow,
                ),
                const SizedBox(width: 8),
                SearchChipButton(
                  useOnboardingStyle: true,
                  label: 'Watch Later',
                  icon: Icons.watch_later_outlined,
                  outlined: true,
                  enabled: enabled,
                  isLoading: activeAction == SearchBulkAction.watchLater,
                  onTap: onWatchLater,
                ),
                const SizedBox(width: 8),
                SearchChipButton(
                  useOnboardingStyle: true,
                  label: 'Create Playlist',
                  icon: Icons.playlist_add_rounded,
                  outlined: true,
                  enabled: enabled,
                  isLoading: activeAction == SearchBulkAction.createPlaylist,
                  onTap: onCreatePlaylist,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Adaptive Create Playlist prompt (`AlertDialog` on `medium`/`expanded`,
/// scrollable bottom sheet on `compact` per `AGENTS.md` Rule 6).
///
/// Pre-fills [initialTitle] with all text selected on open so the user can
/// confirm immediately or replace it in one keystroke.
Future<String?> showCreatePlaylistPrompt(
  BuildContext context, {
  required String initialTitle,
  required int videoCount,
}) {
  final isCompact = ScreenClass.of(context).isCompact;
  if (isCompact) {
    return showAdaptiveBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      backgroundColor: context.tokens.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => _CreatePlaylistPromptBody(
        initialTitle: initialTitle,
        videoCount: videoCount,
        isDialog: false,
      ),
    );
  }

  return showDialog<String>(
    context: context,
    builder: (ctx) => Dialog(
      backgroundColor: ctx.tokens.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
      ),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420),
        child: _CreatePlaylistPromptBody(
          initialTitle: initialTitle,
          videoCount: videoCount,
          isDialog: true,
        ),
      ),
    ),
  );
}

class _CreatePlaylistPromptBody extends StatefulWidget {
  final String initialTitle;
  final int videoCount;
  final bool isDialog;

  const _CreatePlaylistPromptBody({
    required this.initialTitle,
    required this.videoCount,
    required this.isDialog,
  });

  @override
  State<_CreatePlaylistPromptBody> createState() =>
      _CreatePlaylistPromptBodyState();
}

class _CreatePlaylistPromptBodyState extends State<_CreatePlaylistPromptBody> {
  late final TextEditingController _controller;

  @override
  void initState() {
    super.initState();
    final seeded = widget.initialTitle.trim();
    final formatted = seeded.isEmpty
        ? ''
        : '${seeded[0].toUpperCase()}${seeded.substring(1)}';
    _controller = TextEditingController(text: formatted);
    if (formatted.isNotEmpty) {
      _controller.selection = TextSelection(
        baseOffset: 0,
        extentOffset: formatted.length,
      );
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _submit() {
    final name = _controller.text.trim();
    if (name.isEmpty) return;
    Navigator.of(context).pop(name);
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final bottomInset =
        widget.isDialog ? 0.0 : MediaQuery.viewInsetsOf(context).bottom;
    final countLabel =
        '${widget.videoCount} video${widget.videoCount == 1 ? '' : 's'} will be added to this playlist.';

    return SafeArea(
      top: false,
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(20, 16, 20, 20 + bottomInset),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (!widget.isDialog) ...[
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: tokens.onSurfaceDisabled.withValues(alpha: 0.4),
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              const SizedBox(height: 14),
            ],
            Text(
              'Create Playlist',
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
                color: tokens.onSurface,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              countLabel,
              style: theme.textTheme.bodySmall?.copyWith(
                color: tokens.onSurfaceMuted,
              ),
            ),
            const SizedBox(height: 14),
            TextField(
              controller: _controller,
              autofocus: true,
              textInputAction: TextInputAction.done,
              onSubmitted: (_) => _submit(),
              decoration: InputDecoration(
                hintText: 'Playlist name',
                filled: true,
                fillColor: tokens.surfaceVariant,
                contentPadding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 12,
                ),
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
                  borderSide: BorderSide(color: context.accent, width: 1.5),
                ),
              ),
            ),
            const SizedBox(height: 16),
            ValueListenableBuilder<TextEditingValue>(
              valueListenable: _controller,
              builder: (context, value, _) {
                final canSubmit = value.text.trim().isNotEmpty;
                return Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    SearchChipButton(
                      useOnboardingStyle: true,
                      label: 'Cancel',
                      onTap: () => Navigator.of(context).pop(),
                    ),
                    const SizedBox(width: 8),
                    SearchChipButton(
                      useOnboardingStyle: true,
                      label: 'Create',
                      selected: true,
                      enabled: canSubmit,
                      onTap: _submit,
                    ),
                  ],
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}
