import 'package:flutter/material.dart';

import '../../../core/config/app_config.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../models/video_search_models.dart';
import 'search_chip_button.dart';

/// Idle state showing quick topic suggestion chips from [AppConfig.defaultCategories].
class SearchIdleState extends StatelessWidget {
  final ValueChanged<String> onSelectTopic;

  const SearchIdleState({
    super.key,
    required this.onSelectTopic,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final topics = AppConfig.defaultCategories
        .where((c) => c.trim().isNotEmpty && c.trim().toLowerCase() != 'all')
        .toList(growable: false);

    return MaxWidthBox(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      child: SingleChildScrollView(
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 28),
          decoration: BoxDecoration(
            color: tokens.surface,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: tokens.surfaceBorder),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  color: tokens.surfaceVariant,
                  shape: BoxShape.circle,
                ),
                child: Icon(
                  Icons.search_rounded,
                  size: 24,
                  color: context.accent,
                ),
              ),
              const SizedBox(height: 14),
              Text(
                'Search videos & shorts',
                textAlign: TextAlign.center,
                style: theme.textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                  color: tokens.onSurface,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                'Find sermons, worship, teachings, or quick clips',
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: tokens.onSurfaceMuted,
                ),
              ),
              if (topics.isNotEmpty) ...[
                const SizedBox(height: 18),
                Wrap(
                  alignment: WrapAlignment.center,
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final topic in topics)
                      SearchChipButton(
                        useOnboardingStyle: true,
                        label: topic,
                        outlined: true,
                        onTap: () => onSelectTopic(topic),
                      ),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// Context-aware no-results view with `Try All` (when filtered) and `Clear search`.
class SearchNoResultsState extends StatelessWidget {
  final String query;
  final VideoSearchFilter activeFilter;
  final VoidCallback onTryAll;
  final VoidCallback onClear;

  const SearchNoResultsState({
    super.key,
    required this.query,
    required this.activeFilter,
    required this.onTryAll,
    required this.onClear,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final showTryAll = activeFilter != VideoSearchFilter.all;

    return MaxWidthBox(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      child: SingleChildScrollView(
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 28),
          decoration: BoxDecoration(
            color: tokens.surface,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: tokens.surfaceBorder),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  color: tokens.surfaceVariant,
                  shape: BoxShape.circle,
                ),
                child: Icon(
                  Icons.search_off_rounded,
                  size: 24,
                  color: tokens.onSurfaceMuted,
                ),
              ),
              const SizedBox(height: 14),
              Text(
                'No results for "$query"',
                textAlign: TextAlign.center,
                style: theme.textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                  color: tokens.onSurface,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                'Try different keywords or broaden your filter.',
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: tokens.onSurfaceMuted,
                ),
              ),
              const SizedBox(height: 16),
              Wrap(
                alignment: WrapAlignment.center,
                spacing: 8,
                runSpacing: 8,
                children: [
                  if (showTryAll)
                    SearchChipButton(
                      useOnboardingStyle: true,
                      label: 'Try All',
                      selected: true,
                      onTap: onTryAll,
                    ),
                  SearchChipButton(
                    useOnboardingStyle: true,
                    label: 'Clear search',
                    outlined: true,
                    onTap: onClear,
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Full-screen error state with a chip-styled Retry action.
class SearchErrorState extends StatelessWidget {
  final String message;
  final VoidCallback onRetry;

  const SearchErrorState({
    super.key,
    required this.message,
    required this.onRetry,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);

    return MaxWidthBox(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      child: SingleChildScrollView(
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 28),
          decoration: BoxDecoration(
            color: tokens.surface,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: tokens.surfaceBorder),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  color: tokens.surfaceVariant,
                  shape: BoxShape.circle,
                ),
                child: Icon(
                  Icons.wifi_off_rounded,
                  size: 24,
                  color: tokens.onSurfaceMuted,
                ),
              ),
              const SizedBox(height: 14),
              Text(
                message,
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: tokens.onSurface,
                ),
              ),
              const SizedBox(height: 16),
              SearchChipButton(
                useOnboardingStyle: true,
                label: 'Retry',
                icon: Icons.refresh_rounded,
                selected: true,
                onTap: onRetry,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
