import 'package:flutter/material.dart';
import '../../../../core/dimens.dart';
import '../../../../core/theme/app_tokens.dart';

/// Reusable language filter chips, `All` / `Saved` toggle pill, and contextual
/// 1-tap batch download/remove action strip for Downloads category tabs.
class CategoryLanguageBar extends StatelessWidget {
  final String categoryLabel;
  final List<String> languages;
  final String selectedLanguage;
  final ValueChanged<String> onLanguageSelected;
  final bool showSavedOnly;
  final ValueChanged<bool>? onSavedToggleChanged;
  final bool showSavedToggle;
  final int installedCount;
  final int totalCount;
  final bool isBatchDownloading;
  final bool canRemove;
  final VoidCallback? onDownloadBatch;
  final VoidCallback? onRemoveLanguage;

  const CategoryLanguageBar({
    super.key,
    required this.categoryLabel,
    required this.languages,
    required this.selectedLanguage,
    required this.onLanguageSelected,
    this.showSavedOnly = false,
    this.onSavedToggleChanged,
    this.showSavedToggle = true,
    required this.installedCount,
    required this.totalCount,
    this.isBatchDownloading = false,
    this.canRemove = true,
    this.onDownloadBatch,
    this.onRemoveLanguage,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;
    final filterOptions = <String>[
      'All',
      ...languages.where((lang) => lang != 'All'),
    ];
    final isAllSelected = selectedLanguage == 'All';
    final scopeTitle =
        isAllSelected ? 'All $categoryLabel' : '$selectedLanguage $categoryLabel';
    final remainingCount = (totalCount - installedCount).clamp(0, totalCount);
    final downloadButtonLabel =
        isAllSelected ? 'Download All' : 'Download $selectedLanguage';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        // Row 1: Horizontally scrollable language chips + All/Saved toggle pill
        Row(
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            Expanded(
              child: SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    for (var i = 0; i < filterOptions.length; i++) ...[
                      if (i > 0) const SizedBox(width: AppDimens.sm),
                      ChoiceChip(
                        label: Text(filterOptions[i]),
                        selected: selectedLanguage == filterOptions[i],
                        onSelected: (_) => onLanguageSelected(filterOptions[i]),
                        selectedColor: tokens.accent.withValues(alpha: 0.16),
                        side: BorderSide(
                          color: selectedLanguage == filterOptions[i]
                              ? tokens.accent.withValues(alpha: 0.5)
                              : tokens.surfaceBorder,
                        ),
                        labelStyle: textTheme.labelLarge?.copyWith(
                          color: selectedLanguage == filterOptions[i]
                              ? tokens.accent
                              : tokens.onSurfaceMuted,
                          fontWeight: selectedLanguage == filterOptions[i]
                              ? FontWeight.w700
                              : FontWeight.w500,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
            if (showSavedToggle && onSavedToggleChanged != null) ...[
              const SizedBox(width: AppDimens.sm),
              _SavedTogglePill(
                showSavedOnly: showSavedOnly,
                onChanged: onSavedToggleChanged!,
              ),
            ],
          ],
        ),
        const SizedBox(height: AppDimens.md),

        // Row 2: Contextual 1-tap language action strip
        Container(
          padding: const EdgeInsets.all(AppDimens.md),
          decoration: BoxDecoration(
            color: tokens.surfaceVariant,
            borderRadius: BorderRadius.circular(AppDimens.radiusMd),
            border: Border.all(color: tokens.surfaceBorder),
          ),
          child: Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: AppDimens.md,
            runSpacing: AppDimens.sm,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    scopeTitle,
                    style: textTheme.titleSmall?.copyWith(
                      color: tokens.onSurface,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: AppDimens.xs / 2),
                  Text(
                    '$installedCount/$totalCount offline',
                    style: textTheme.bodyMedium?.copyWith(
                      color: tokens.onSurfaceMuted,
                    ),
                  ),
                ],
              ),
              Wrap(
                spacing: AppDimens.sm,
                runSpacing: AppDimens.xs,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  if (canRemove && !isAllSelected && onRemoveLanguage != null)
                    OutlinedButton(
                      onPressed: isBatchDownloading ? null : onRemoveLanguage,
                      style: OutlinedButton.styleFrom(
                        shape: const StadiumBorder(),
                        tapTargetSize: MaterialTapTargetSize.padded,
                      ),
                      child: Text('Remove $selectedLanguage'),
                    ),
                  if (isBatchDownloading)
                    FilledButton(
                      onPressed: null,
                      style: FilledButton.styleFrom(
                        shape: const StadiumBorder(),
                        tapTargetSize: MaterialTapTargetSize.padded,
                      ),
                      child: const Text('Downloading…'),
                    )
                  else if (totalCount > 0 && remainingCount == 0)
                    DecoratedBox(
                      decoration: BoxDecoration(
                        color: tokens.accent.withValues(alpha: 0.12),
                        borderRadius:
                            BorderRadius.circular(AppDimens.radiusPill),
                        border: Border.all(
                          color: tokens.accent.withValues(alpha: 0.35),
                        ),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: AppDimens.md,
                          vertical: AppDimens.sm,
                        ),
                        child: Text(
                          'All Offline ✓',
                          style: textTheme.labelLarge?.copyWith(
                            color: tokens.accent,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    )
                  else if (totalCount > 0)
                    FilledButton(
                      onPressed: onDownloadBatch,
                      style: FilledButton.styleFrom(
                        shape: const StadiumBorder(),
                        tapTargetSize: MaterialTapTargetSize.padded,
                      ),
                      child: Text(downloadButtonLabel),
                    ),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _SavedTogglePill extends StatelessWidget {
  final bool showSavedOnly;
  final ValueChanged<bool> onChanged;

  const _SavedTogglePill({
    required this.showSavedOnly,
    required this.onChanged,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;

    return DecoratedBox(
      decoration: BoxDecoration(
        color: tokens.surfaceVariant,
        borderRadius: BorderRadius.circular(AppDimens.radiusPill),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Padding(
        padding: const EdgeInsets.all(2),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            _SegmentButton(
              label: 'All',
              selected: !showSavedOnly,
              onTap: () => onChanged(false),
            ),
            _SegmentButton(
              label: 'Saved',
              selected: showSavedOnly,
              onTap: () => onChanged(true),
            ),
          ],
        ),
      ),
    );
  }
}

class _SegmentButton extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _SegmentButton({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;

    return Material(
      color: selected ? tokens.accent.withValues(alpha: 0.16) : tokens.surfaceVariant,
      borderRadius: BorderRadius.circular(AppDimens.radiusPill),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(AppDimens.radiusPill),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 40),
          child: Center(
            child: Padding(
              padding: const EdgeInsets.symmetric(
                horizontal: AppDimens.md,
                vertical: AppDimens.xs,
              ),
              child: Text(
                label,
                style: textTheme.labelLarge?.copyWith(
                  color: selected ? tokens.accent : tokens.onSurfaceMuted,
                  fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
