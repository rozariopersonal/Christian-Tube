import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../core/theme/theme_service.dart';
import '../channel_selection_indicator.dart';

/// Controlled appearance controls shared by setup and Profile settings.
class AppearanceSettingsList extends StatelessWidget {
  const AppearanceSettingsList({
    super.key,
    required this.mode,
    required this.accent,
    required this.onModeChanged,
    required this.onAccentChanged,
    this.includeSystem = false,
    this.systemAmoled = false,
    this.onSystemAmoledChanged,
  });

  final String mode;
  final AppColorTheme accent;
  final ValueChanged<String> onModeChanged;
  final ValueChanged<AppColorTheme> onAccentChanged;
  final bool includeSystem;
  final bool systemAmoled;
  final ValueChanged<bool>? onSystemAmoledChanged;

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final text = Theme.of(context).textTheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('Theme Mode', style: text.titleMedium),
        for (final entry in [
          if (includeSystem) ('system', 'System Default'),
          ('light', 'Light'),
          ('dark', 'Dark'),
          ('amoled', 'AMOLED'),
        ]) ...[
          _row(context, entry.$2, mode == entry.$1,
              () => onModeChanged(entry.$1)),
          Divider(height: 1, color: tokens.surfaceBorder),
        ],
        if (includeSystem && mode == 'system' && onSystemAmoledChanged != null)
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Pure OLED Black'),
            subtitle: const Text('Deep AMOLED black background in dark mode'),
            value: systemAmoled,
            onChanged: onSystemAmoledChanged,
          ),
        const SizedBox(height: 16),
        Text('Accent Color', style: text.titleMedium),
        for (final color in AppColorTheme.values) ...[
          _row(context, color.name, accent == color,
              () => onAccentChanged(color),
              leading: CircleAvatar(radius: 14, backgroundColor: color.color)),
          Divider(height: 1, color: tokens.surfaceBorder),
        ],
      ],
    );
  }

  Widget _row(
      BuildContext context, String label, bool selected, VoidCallback onTap,
      {Widget? leading}) {
    return Semantics(
      selected: selected,
      child: ListTile(
        contentPadding: EdgeInsets.zero,
        leading: leading,
        title: Text(label, style: Theme.of(context).textTheme.titleMedium),
        trailing: ChannelSelectionIndicator(selected: selected),
        onTap: onTap,
      ),
    );
  }
}
