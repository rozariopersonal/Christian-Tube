import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/theme/theme_service.dart';
import '../../../shared/ui/widgets/appearance_settings_list.dart';

class OnboardingThemeStep extends StatelessWidget {
  const OnboardingThemeStep({
    super.key,
    required this.themeMode,
    required this.accentColor,
    required this.defaultPage,
    required this.onThemeModeChanged,
    required this.onAccentChanged,
    required this.onDefaultPageChanged,
  });

  final String themeMode;
  final AppColorTheme accentColor;
  final String defaultPage;
  final ValueChanged<String> onThemeModeChanged;
  final ValueChanged<AppColorTheme> onAccentChanged;
  final ValueChanged<String> onDefaultPageChanged;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('Theme',
            style: text.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
        Text('Choose how the app looks.',
            style: text.bodyMedium
                ?.copyWith(color: context.tokens.onSurfaceMuted)),
        const SizedBox(height: AppDimens.md),
        AppearanceSettingsList(
          mode: themeMode,
          accent: accentColor,
          onModeChanged: onThemeModeChanged,
          onAccentChanged: onAccentChanged,
        ),
      ],
    );
  }
}
