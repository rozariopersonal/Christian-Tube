import 'package:flutter/material.dart';
import '../../../../core/dimens.dart';
import '../../../../core/theme/app_tokens.dart';

/// Reusable empty state card for search and filter results in Downloads tabs.
class DownloadEmptyState extends StatelessWidget {
  final String title;
  final String subtitle;
  final VoidCallback? onResetFilters;
  final String resetLabel;
  final IconData icon;

  const DownloadEmptyState({
    super.key,
    this.title = 'No items found',
    this.subtitle = 'Try adjusting your search query or filter.',
    this.onResetFilters,
    this.resetLabel = 'Show All',
    this.icon = Icons.search_off_rounded,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;

    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppDimens.lg,
        vertical: AppDimens.xl,
      ),
      child: Center(
        child: Container(
          width: double.infinity,
          padding: const EdgeInsets.all(AppDimens.xl),
          decoration: BoxDecoration(
            color: tokens.surface,
            borderRadius: BorderRadius.circular(AppDimens.radiusLg),
            border: Border.all(color: tokens.surfaceBorder),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                icon,
                size: 48,
                color: tokens.onSurfaceMuted.withValues(alpha: 0.6),
              ),
              const SizedBox(height: AppDimens.md),
              Text(
                title,
                textAlign: TextAlign.center,
                style: textTheme.titleMedium?.copyWith(
                  color: tokens.onSurface,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: AppDimens.xs),
              Text(
                subtitle,
                textAlign: TextAlign.center,
                style: textTheme.bodyMedium?.copyWith(
                  color: tokens.onSurfaceMuted,
                ),
              ),
              if (onResetFilters != null) ...[
                const SizedBox(height: AppDimens.lg),
                OutlinedButton(
                  onPressed: onResetFilters,
                  style: OutlinedButton.styleFrom(
                    shape: const StadiumBorder(),
                    tapTargetSize: MaterialTapTargetSize.padded,
                  ),
                  child: Text(resetLabel),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
