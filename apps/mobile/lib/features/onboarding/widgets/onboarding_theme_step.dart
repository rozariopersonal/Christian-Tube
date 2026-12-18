import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/color_utils.dart';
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
    final colorScheme = Theme.of(context).colorScheme;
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
          Row(
            children: [
              for (final entry in const [
                ('light', 'Light'),
                ('dark', 'Dark'),
                ('amoled', 'AMOLED'),
              ]) ...[
                Expanded(
                  child: _ModeButton(
                    label: entry.$2,
                    isSelected: themeMode == entry.$1,
                    onTap: () => onThemeModeChanged(entry.$1),
                  ),
                ),
                if (entry.$1 != 'amoled') const SizedBox(width: AppDimens.sm),
              ],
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
            children: AppColorTheme.values.map((theme) {
              final isSelected = theme == accentColor;
              return GestureDetector(
                onTap: () => onAccentChanged(theme),
                child: Tooltip(
                  message: theme.name,
                  child: Container(
                    width: 34,
                    height: 34,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: theme.color,
                      border: isSelected
                          ? Border.all(color: tokens.onSurface, width: 2.5)
                          : null,
                    ),
                    child: isSelected
                        ? Icon(
                            Icons.check_rounded,
                            size: 18,
                            color: contrastingForeground(
                              theme.color, tokens.scrim, tokens.onScrim,
                            ),
                          )
                        : null,
                  ),
                ),
              );
            }).toList(growable: false),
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
            children: OnboardingThemeStep._startTabs.map((tab) {
              final isSelected = defaultPage == tab.id;
              return ChoiceChip(
                selected: isSelected,
                showCheckmark: false,
                selectedColor: context.primary,
                backgroundColor: tokens.surfaceVariant,
                side: BorderSide(
                  color: isSelected ? context.primary : tokens.surfaceBorder,
                ),
                avatar: Icon(
                  tab.icon,
                  size: 16,
                  color: isSelected ? colorScheme.onPrimary : context.primary,
                ),
                label: Text(
                  tab.label,
                  style: textTheme.labelLarge?.copyWith(
                    color:
                        isSelected ? colorScheme.onPrimary : tokens.onSurface,
                  ),
                ),
                onSelected: (_) => onDefaultPageChanged(tab.id),
              );
            }).toList(growable: false),
          ),
        ],
      ),
    );
  }
}

class _ModeButton extends StatelessWidget {
  final String label;
  final bool isSelected;
  final VoidCallback onTap;

  const _ModeButton({
    required this.label,
    required this.isSelected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;

    return InkWell(
      borderRadius: BorderRadius.circular(AppDimens.radiusMd),
      onTap: onTap,
      child: Container(
        height: 40,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: isSelected ? context.primary : tokens.surfaceVariant,
          borderRadius: BorderRadius.circular(AppDimens.radiusMd),
          border: Border.all(
            color: isSelected ? context.primary : tokens.surfaceBorder,
          ),
        ),
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(
            label,
            style: textTheme.labelLarge?.copyWith(
              fontWeight: FontWeight.w700,
              color: isSelected ? colorScheme.onPrimary : tokens.onSurface,
            ),
          ),
        ),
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
          colors: [
            context.primary.withValues(alpha: 0.14),
            tokens.surface,
          ],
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
                  child: Icon(
                    activeTab.icon,
                    color: colorScheme.onPrimary,
                  ),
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
