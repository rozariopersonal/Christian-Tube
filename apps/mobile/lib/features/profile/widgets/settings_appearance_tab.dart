import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/app_choice_chip.dart';
import '../../../core/theme/theme_service.dart';
import '../../../shared/ui/widgets/appearance_settings_list.dart';

/// Appearance customization tab: accent color, theme mode, OLED black, and font.
class SettingsAppearanceTab extends StatelessWidget {
  final ThemeService themeService;

  const SettingsAppearanceTab({super.key, required this.themeService});

  static const List<String> _fonts = [
    'Inter',
    'Outfit',
    'Roboto',
    'Poppins',
    'Nunito',
    'Playfair Display',
  ];

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    return AnimatedBuilder(
      animation: themeService,
      builder: (context, _) {
        final currentColorTheme = themeService.colorTheme;
        final currentFont = themeService.fontFamily;

        return ListView(
          padding: EdgeInsets.fromLTRB(
            0,
            12,
            0,
            MediaQuery.paddingOf(context).bottom + 24,
          ),
          children: [
            _SectionHeader(title: 'Color Theme & Accent', color: theme.colorScheme.primary),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: AppearanceSettingsList(
                includeSystem: true,
                systemAmoled: themeService.isAmoled,
                onSystemAmoledChanged: themeService.setAmoled,
                mode: themeService.isAmoled &&
                        themeService.themeMode == ThemeMode.dark
                    ? 'amoled'
                    : themeService.themeMode.name,
                accent: currentColorTheme,
                onAccentChanged: themeService.setColorTheme,
                onModeChanged: (mode) async {
                  if (mode != 'system') await themeService.setAmoled(mode == 'amoled');
                  await themeService.setThemeMode(
                    mode == 'system'
                        ? ThemeMode.system
                        : mode == 'light'
                            ? ThemeMode.light
                            : ThemeMode.dark,
                  );
                },
              ),
            ),
            const SizedBox(height: 12),
            _SectionHeader(
              title: 'Typography & Font Style',
              color: theme.colorScheme.primary,
            ),
            Card(
              margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Select a font family for the app:',
                      style: TextStyle(
                        fontSize: 13,
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: _fonts.map((font) {
                        final isSelected = currentFont == font;
                        return AppChoiceChip(
                          label: font,
                          selected: isSelected,
                          onSelected: (_) => themeService.setFontFamily(font),
                        );
                      }).toList(),
                    ),
                  ],
                ),
              ),
            ),
          ],
        );
      },
    );
  }
}

class _SectionHeader extends StatelessWidget {
  final String title;
  final Color color;

  const _SectionHeader({required this.title, required this.color});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
      child: Text(
        title,
        style: TextStyle(
          fontWeight: FontWeight.bold,
          fontSize: 13,
          color: color,
        ),
      ),
    );
  }
}
