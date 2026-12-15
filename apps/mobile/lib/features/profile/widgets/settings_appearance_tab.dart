import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../core/theme/theme_service.dart';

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
            _SectionHeader(
              title: 'Color Theme & Accent',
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
                      'Choose an accent color for the entire interface:',
                      style: TextStyle(
                        fontSize: 13,
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                    const SizedBox(height: 14),
                    Wrap(
                      spacing: 12,
                      runSpacing: 12,
                      children: AppColorTheme.values.map((colTheme) {
                        final isSelected = currentColorTheme == colTheme;
                        return InkWell(
                          onTap: () => themeService.setColorTheme(colTheme),
                          borderRadius: BorderRadius.circular(12),
                          child: Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 8,
                            ),
                            decoration: BoxDecoration(
                              color: isSelected
                                  ? colTheme.color.withValues(alpha: 0.15)
                                  : tokens.surfaceVariant,
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(
                                color: isSelected
                                    ? colTheme.color
                                    : tokens.surfaceBorder,
                                width: isSelected ? 2 : 1,
                              ),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                CircleAvatar(
                                  radius: 9,
                                  backgroundColor: colTheme.color,
                                ),
                                const SizedBox(width: 8),
                                Text(
                                  colTheme.name,
                                  style: TextStyle(
                                    fontWeight: isSelected
                                        ? FontWeight.bold
                                        : FontWeight.normal,
                                    fontSize: 13,
                                    color: isSelected ? colTheme.color : null,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 12),
            _SectionHeader(
              title: 'Theme Mode',
              color: theme.colorScheme.primary,
            ),
            Card(
              margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
              child: Column(
                children: [
                  ListTile(
                    leading: const Icon(Icons.settings_brightness),
                    title: const Text('System Default'),
                    subtitle: const Text('Match device light/dark mode'),
                    trailing: themeService.themeMode == ThemeMode.system
                        ? Icon(Icons.check, color: theme.colorScheme.primary)
                        : null,
                    onTap: () => themeService.setThemeMode(ThemeMode.system),
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: const Icon(Icons.dark_mode_outlined),
                    title: const Text('Dark Mode'),
                    subtitle: const Text('Sleek dark theme for low light'),
                    trailing: themeService.themeMode == ThemeMode.dark
                        ? Icon(Icons.check, color: theme.colorScheme.primary)
                        : null,
                    onTap: () => themeService.setThemeMode(ThemeMode.dark),
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: const Icon(Icons.light_mode_outlined),
                    title: const Text('Light Mode'),
                    subtitle: const Text('Bright and clean theme'),
                    trailing: themeService.themeMode == ThemeMode.light
                        ? Icon(Icons.check, color: theme.colorScheme.primary)
                        : null,
                    onTap: () => themeService.setThemeMode(ThemeMode.light),
                  ),
                  const Divider(height: 1),
                  SwitchListTile(
                    secondary: const Icon(Icons.brightness_2_outlined),
                    title: const Text('Pure OLED Black'),
                    subtitle: const Text(
                      'Deep AMOLED black background in dark mode',
                    ),
                    value: themeService.isAmoled,
                    activeThumbColor: theme.colorScheme.primary,
                    onChanged: (val) => themeService.setAmoled(val),
                  ),
                ],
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
                        return ChoiceChip(
                          label: Text(font),
                          selected: isSelected,
                          selectedColor: theme.colorScheme.primary
                              .withValues(alpha: 0.2),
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
