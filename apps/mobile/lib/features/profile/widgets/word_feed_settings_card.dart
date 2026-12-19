import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/app_choice_chip.dart';
import '../controllers/word_feed_settings_controller.dart';

class WordFeedSettingsCard extends StatelessWidget {
  final WordFeedSettingsController controller;
  const WordFeedSettingsCard({super.key, required this.controller});

  @override
  Widget build(BuildContext context) {
    final state = controller.state;
    final tokens = context.tokens;
    return Material(
      color: tokens.surface,
      shape: RoundedRectangleBorder(
        side: BorderSide(color: tokens.surfaceBorder),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (state.supported) ...[
              _SettingSwitch(
                icon: Icons.wallpaper_rounded,
                title: 'Fullscreen Lock-Screen Screensaver',
                subtitle:
                    'Show fullscreen Scripture cards when the locked screen wakes. Tap to unlock.',
                value: state.screensaver,
                onChanged: state.busy ? null : controller.setScreensaver,
              ),
              const Divider(),
              _SettingAction(
                icon: Icons.settings_display_rounded,
                title: 'Android Screen Saver Settings',
                subtitle:
                    'Choose "ChristianApp Scripture" for charging or docked mode.',
                onTap: controller.openDreamSettings,
              ),
              const Divider(),
            ],
            _SettingSwitch(
              icon: Icons.screen_lock_portrait_rounded,
              title: 'Display on Lock Screen',
              subtitle:
                  'Show ongoing scripture notifications matching your Word Feed filters.',
              value: state.notification,
              onChanged: state.busy
                  ? null
                  : (value) async {
                      final granted = await controller.setNotification(value);
                      if (!granted && value && context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content: const Text(
                              'Notification permission is required to display scriptures on your lock screen.',
                            ),
                            action: SnackBarAction(
                              label: 'Settings',
                              onPressed: controller.openNotificationSettings,
                            ),
                          ),
                        );
                      }
                    },
            ),
            if (state.notification) ...[
              const Divider(),
              Text(
                'Notification Rotation Frequency',
                style: Theme.of(context).textTheme.titleSmall,
              ),
              const SizedBox(height: 8),
              Text(
                'Changes apply to the lock-screen notification. Android may suspend periodic rotation when the app is inactive.',
                style: Theme.of(context)
                    .textTheme
                    .bodyMedium
                    ?.copyWith(color: tokens.onSurfaceMuted),
              ),
              const SizedBox(height: 12),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final option in const [
                    (15, '15m'),
                    (30, '30m'),
                    (60, '1 Hour'),
                    (120, '2 Hours'),
                    (240, '4 Hours'),
                    (0, 'Manual Only'),
                  ])
                    AppChoiceChip(
                      label: option.$2,
                      selected: state.interval == option.$1,
                      onSelected: (_) => controller.setInterval(option.$1),
                    ),
                ],
              ),
              const Divider(),
              _SettingAction(
                icon: Icons.refresh_rounded,
                title: 'Refresh Lock Screen Word Now',
                subtitle: 'Fetch and display a new passage immediately.',
                onTap: () async {
                  await controller.refresh();
                  if (context.mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(
                        content: Text('Lock screen card refreshed!'),
                      ),
                    );
                  }
                },
              ),
              const SizedBox(height: 12),
              Text(
                'Tip: On your lock screen, tap Next Word, Read Chapter, or Bookmark without unlocking your phone.',
                style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                      color: tokens.onSurfaceMuted,
                      fontStyle: FontStyle.italic,
                    ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _SettingSwitch extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;
  final bool value;
  final ValueChanged<bool>? onChanged;
  const _SettingSwitch({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.value,
    required this.onChanged,
  });

  @override
  Widget build(BuildContext context) => SwitchListTile(
        contentPadding: EdgeInsets.zero,
        secondary: _IconBadge(icon),
        title: Text(title, style: Theme.of(context).textTheme.titleMedium),
        subtitle: Text(subtitle),
        value: value,
        onChanged: onChanged,
      );
}

class _SettingAction extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;
  const _SettingAction({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) => ListTile(
        contentPadding: EdgeInsets.zero,
        leading: _IconBadge(icon),
        title: Text(title, style: Theme.of(context).textTheme.titleMedium),
        subtitle: Text(subtitle),
        trailing: const Icon(Icons.chevron_right_rounded),
        onTap: onTap,
      );
}

class _IconBadge extends StatelessWidget {
  final IconData icon;
  const _IconBadge(this.icon);

  @override
  Widget build(BuildContext context) => DecoratedBox(
        decoration: BoxDecoration(
          color: context.tokens.surfaceVariant,
          borderRadius: BorderRadius.circular(12),
        ),
        child: Padding(
          padding: const EdgeInsets.all(8),
          child: Icon(icon, color: context.tokens.accentText),
        ),
      );
}
