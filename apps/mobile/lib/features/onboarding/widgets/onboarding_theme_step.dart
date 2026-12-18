import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/color_utils.dart';
import '../../../shared/ui/app_choice_chip.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/theme/theme_service.dart';

/// Step 6: Theme Mode (Light/Dark/AMOLED), 7 AppColorTheme swatches,
/// Start Page (`Videos` / `Bible` / `Audio`), and live theme preview.
class OnboardingThemeStep extends StatelessWidget {
  final String themeMode;
  final AppColorTheme accentColor;
  final String defaultPage;
  final ValueChanged<String> onThemeModeChanged;
  final ValueChanged<AppColorTheme> onAccentChanged;
  final ValueChanged<String> onDefaultPageChanged;

  const OnboardingThemeStep({
    super.key,
    required this.themeMode,
    required this.accentColor,
    required this.defaultPage,
    required this.onThemeModeChanged,
    required this.onAccentChanged,
    required this.onDefaultPageChanged,
  });

  static const List<({String id, String label, IconData icon})> _startTabs = [
    (id: 'feed', label: 'Videos', icon: Icons.play_arrow_rounded),
    (id: 'bible', label: 'Bible', icon: Icons.menu_book_rounded),
    (id: 'audio', label: 'Audio', icon: Icons.headphones_rounded),
  ];

  @override
  Widget build(BuildContext context) {
    final screenClass = ScreenClass.of(context);
    final controls = _ThemeControlsCard(
      themeMode: themeMode,
      accentColor: accentColor,
      defaultPage: defaultPage,
      onThemeModeChanged: onThemeModeChanged,
      onAccentChanged: onAccentChanged,
      onDefaultPageChanged: onDefaultPageChanged,
    );
    final preview = _LiveThemePreviewCard(
      themeMode: themeMode,
      accentColor: accentColor,
      defaultPage: defaultPage,
    );

    if (screenClass == ScreenClass.medium) {
      return Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(flex: 7, child: controls),
          const SizedBox(width: AppDimens.lg),
          Expanded(flex: 5, child: preview),
        ],
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        preview,
        const SizedBox(height: AppDimens.md),
        controls,
      ],
    );
  }
}

class _ThemeControlsCard extends StatelessWidget {
  final String themeMode;
  final AppColorTheme accentColor;
  final String defaultPage;
  final ValueChanged<String> onThemeModeChanged;
  final ValueChanged<AppColorTheme> onAccentChanged;
  final ValueChanged<String> onDefaultPageChanged;

  const _ThemeControlsCard({
    required this.themeMode,
    required this.accentColor,
    required this.defaultPage,
    required this.onThemeModeChanged,
    required this.onAccentChanged,
    required this.onDefaultPageChanged,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;

    return Container(
      padding: const EdgeInsets.all(AppDimens.lg),
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(AppDimens.radiusLg),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Theme & Start Page',
            style: textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.w700,
              color: tokens.onSurface,
            ),
          ),
          const SizedBox(height: AppDimens.xs),
          Text(
            'Customize how the app looks and which tab opens first.',
            style: textTheme.bodyMedium?.copyWith(
              fontSize: 13,
              color: tokens.onSurfaceMuted,
            ),
          ),
          const SizedBox(height: AppDimens.md),
          Text(
            'Theme Mode',
            style: textTheme.labelMedium?.copyWith(
              fontWeight: FontWeight.w700,
              color: tokens.onSurfaceMuted,
            ),
          ),
          const SizedBox(height: AppDimens.sm),
          Wrap(
            spacing: AppDimens.sm,
            runSpacing: AppDimens.sm,
            children: [
              for (final entry in const [
                ('light', 'Light'),
                ('dark', 'Dark'),
                ('amoled', 'AMOLED'),
              ])
                AppChoiceChip(
                  label: entry.$2,
                  selected: themeMode == entry.$1,
                  onSelected: (_) => onThemeModeChanged(entry.$1),
                ),
            ],
          ),
          const SizedBox(height: AppDimens.lg),
          Text(
            'Accent Color (${accentColor.name})',
            style: textTheme.labelMedium?.copyWith(
              fontWeight: FontWeight.w700,
              color: tokens.onSurfaceMuted,
            ),
          ),
          const SizedBox(height: AppDimens.sm),
          Wrap(
            spacing: AppDimens.sm + 2,
            runSpacing: AppDimens.sm,
            children: AppColorTheme.values
                .map((theme) {
                  final selectionColor =
                      theme == AppColorTheme.youtubeBlack && context.isDark
                      ? tokens.onSurface
                      : theme.color;
                  return AppChoiceChip(
                    label: theme.name,
                    selected: theme == accentColor,
                    selectionColor: selectionColor,
                    selectionBorderColor: accessibleSelectionOutline(
                      selectionColor,
                      surface: tokens.surface,
                      foreground: tokens.onSurface,
                    ),
                    showCheckmark: false,
                    avatar: Container(
                      width: 18,
                      height: 18,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: theme.color,
                        border: Border.all(color: tokens.onSurfaceMuted),
                      ),
                    ),
                    onSelected: (_) => onAccentChanged(theme),
                  );
                })
                .toList(growable: false),
          ),
          const SizedBox(height: AppDimens.lg),
          Text(
            'Start Exploring On',
            style: textTheme.labelMedium?.copyWith(
              fontWeight: FontWeight.w700,
              color: tokens.onSurfaceMuted,
            ),
          ),
          const SizedBox(height: AppDimens.sm),
          Wrap(
            spacing: AppDimens.sm,
            runSpacing: AppDimens.sm,
            children: OnboardingThemeStep._startTabs
                .map((tab) {
                  final isSelected = defaultPage == tab.id;
                  return AppChoiceChip(
                    label: tab.label,
                    icon: tab.icon,
                    selected: isSelected,
                    showCheckmark: false,
                    onSelected: (_) => onDefaultPageChanged(tab.id),
                  );
                })
                .toList(growable: false),
          ),
        ],
      ),
    );
  }
}

class _LiveThemePreviewCard extends StatelessWidget {
  final String themeMode;
  final AppColorTheme accentColor;
  final String defaultPage;

  const _LiveThemePreviewCard({
    required this.themeMode,
    required this.accentColor,
    required this.defaultPage,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final activeTab = OnboardingThemeStep._startTabs.firstWhere(
      (t) => t.id == defaultPage,
      orElse: () => OnboardingThemeStep._startTabs.first,
    );

    return Container(
      padding: const EdgeInsets.all(AppDimens.lg),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [context.primary.withValues(alpha: 0.14), tokens.surface],
        ),
        borderRadius: BorderRadius.circular(AppDimens.radiusLg),
        border: Border.all(color: context.primary.withValues(alpha: 0.35)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Flexible(
                child: Text(
                  'Live Theme Preview',
                  overflow: TextOverflow.ellipsis,
                  style: textTheme.labelMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: context.primary,
                  ),
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: AppDimens.sm,
                  vertical: 2,
                ),
                decoration: BoxDecoration(
                  color: tokens.surface,
                  borderRadius: BorderRadius.circular(AppDimens.radiusPill),
                ),
                child: Text(
                  themeMode.toUpperCase(),
                  style: textTheme.bodySmall?.copyWith(
                    color: tokens.onSurfaceMuted,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: AppDimens.md),
          Container(
            padding: const EdgeInsets.all(AppDimens.md),
            decoration: BoxDecoration(
              color: tokens.surface,
              borderRadius: BorderRadius.circular(AppDimens.radiusMd),
              border: Border.all(color: tokens.surfaceBorder),
            ),
            child: Row(
              children: [
                Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: context.primary,
                    borderRadius: BorderRadius.circular(AppDimens.radiusMd),
                  ),
                  child: Icon(activeTab.icon, color: colorScheme.onPrimary),
                ),
                const SizedBox(width: AppDimens.md),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${activeTab.label} Home',
                        overflow: TextOverflow.ellipsis,
                        style: textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                          color: tokens.onSurface,
                        ),
                      ),
                      Text(
                        '${accentColor.name} accent applied',
                        overflow: TextOverflow.ellipsis,
                        style: textTheme.bodySmall?.copyWith(
                          color: tokens.onSurfaceMuted,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
