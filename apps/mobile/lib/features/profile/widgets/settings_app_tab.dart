import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:permission_handler/permission_handler.dart';

import '../../../core/config/app_config.dart';
import '../../../core/engines/active_engine.g.dart';
import '../../../core/services/lockscreen_screensaver_service.dart';
import '../../../core/services/lockscreen_word_feed_service.dart';
import '../../../core/services/user_preference_service.dart';
import '../../../core/theme/app_tokens.dart';
import '../../help/controllers/help_tour_controller.dart';
import '../../help/l10n/help_strings.dart';
import '../../help/l10n/help_strings_resolver.dart';
import '../../help/models/tour_models.dart';
import '../../update/update_service.dart';

/// App & system settings tab: default start page, lock screen feed, onboarding, updates.
class SettingsAppTab extends StatefulWidget {
  final String version;
  final UserPreferenceService? preferenceService;

  const SettingsAppTab({
    super.key,
    required this.version,
    this.preferenceService,
  });

  @override
  State<SettingsAppTab> createState() => _SettingsAppTabState();
}

class _SettingsAppTabState extends State<SettingsAppTab>
    with WidgetsBindingObserver {
  bool _pendingOverlayEnable = false;

  UserPreferenceService get _prefService =>
      widget.preferenceService ?? UserPreferenceService.instance;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _pendingOverlayEnable) {
      _pendingOverlayEnable = false;
      _enableScreensaverIfPermitted();
    }
  }

  Future<void> _enableScreensaverIfPermitted() async {
    final service = LockScreenScreensaverService.instance;
    if (await service.canDrawOverlays()) {
      await service.setEnabled(true);
    }
  }

  Future<void> _confirmResetTours(
    BuildContext context,
    HelpStrings strings,
  ) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(strings.resetDialogTitle),
        content: SingleChildScrollView(
          child: Text(strings.resetDialogBody),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: Text(strings.cancelLabel),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text(strings.resetDialogConfirmLabel),
          ),
        ],
      ),
    );
    if (confirmed != true || !context.mounted) return;
    await HelpTourController.instance.resetAll();
    if (!context.mounted) return;
    context.go('/feed');
    WidgetsBinding.instance.addPostFrameCallback((_) {
      HelpTourController.instance.startTour(TourId.appOverview);
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    return ListView(
      padding: EdgeInsets.fromLTRB(
        0,
        12,
        0,
        MediaQuery.paddingOf(context).bottom + 24,
      ),
      children: [
        _SectionHeader(
          title: 'Default Page on Open',
          color: theme.colorScheme.primary,
        ),
        ListenableBuilder(
          listenable: _prefService,
          builder: (context, _) {
            final currentDefault = _prefService.preferences.defaultPage;
            final isChristianTube = AppConfig.instanceId != 'centum_academy';
            final options = <({String id, String label, IconData icon})>[
              (id: 'feed', label: 'Videos', icon: Icons.home_rounded),
              (id: 'shorts', label: 'Shorts', icon: Icons.smart_display_rounded),
              if (isChristianTube)
                (id: 'bible', label: 'Bible', icon: Icons.menu_book_rounded),
              if (isChristianTube)
                (
                  id: 'library',
                  label: 'Library',
                  icon: Icons.auto_stories_rounded,
                ),
              if (kMicroFeedEnabled)
                (id: 'words', label: 'Words', icon: Icons.auto_awesome_rounded),
              if (isChristianTube)
                (id: 'audio', label: 'Audio', icon: Icons.headphones_rounded),
            ];
            return Card(
              margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Choose which page opens first when you launch the app:',
                      style: TextStyle(
                        fontSize: 13,
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: options.map((opt) {
                        final isSelected = currentDefault == opt.id ||
                            (opt.id == 'library' && currentDefault == 'books');
                        return ChoiceChip(
                          avatar: Icon(
                            opt.icon,
                            size: 18,
                            color: isSelected
                                ? theme.colorScheme.primary
                                : tokens.onSurfaceMuted,
                          ),
                          label: Text(opt.label),
                          selected: isSelected,
                          selectedColor: theme.colorScheme.primary
                              .withValues(alpha: 0.2),
                          onSelected: (_) => _prefService.setDefaultPage(opt.id),
                        );
                      }).toList(),
                    ),
                  ],
                ),
              ),
            );
          },
        ),
        const SizedBox(height: 12),
        _SectionHeader(
          title: 'Lock Screen Word Feed',
          color: theme.colorScheme.primary,
        ),
        ListenableBuilder(
          listenable: Listenable.merge([
            LockScreenWordFeedService.instance,
            LockScreenScreensaverService.instance,
            _prefService,
          ]),
          builder: (context, _) {
            final lockService = LockScreenWordFeedService.instance;
            final screensaverService = LockScreenScreensaverService.instance;
            final isEnabled = lockService.isEnabled;
            final interval = lockService.intervalMinutes;

            return Card(
              margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (screensaverService.isSupported) ...[
                    SwitchListTile(
                      secondary: Icon(
                        Icons.wallpaper_rounded,
                        color: screensaverService.isEnabled
                            ? theme.colorScheme.primary
                            : null,
                      ),
                      title: const Text(
                        'Fullscreen Lock-Screen Screensaver',
                        style: TextStyle(fontWeight: FontWeight.bold),
                      ),
                      subtitle: const Text(
                        'Show fullscreen Scripture cards on your lock screen regardless of charging state (tap to unlock)',
                      ),
                      value: screensaverService.isEnabled,
                      activeThumbColor: theme.colorScheme.primary,
                      onChanged: (val) async {
                        if (val && !(await screensaverService.canDrawOverlays())) {
                          _pendingOverlayEnable = true;
                          await screensaverService.requestOverlayPermission();
                          return;
                        }
                        await screensaverService.setEnabled(val);
                      },
                    ),
                    const Divider(height: 1),
                    ListTile(
                      leading: const Icon(Icons.settings_display_rounded),
                      title: const Text('Android Screen Saver Settings'),
                      subtitle: const Text(
                        'Choose "ChristianApp Scripture" for charging/docked mode',
                      ),
                      trailing: const Icon(Icons.open_in_new_rounded, size: 18),
                      onTap: () => screensaverService.openDreamSettings(),
                    ),
                    const Divider(height: 1),
                  ],
                  SwitchListTile(
                    secondary: Icon(
                      Icons.screen_lock_portrait_rounded,
                      color: isEnabled ? theme.colorScheme.primary : null,
                    ),
                    title: const Text(
                      'Display on Lock Screen',
                      style: TextStyle(fontWeight: FontWeight.bold),
                    ),
                    subtitle: const Text(
                      'Show ongoing scripture cards on your lock screen matching active Word Feed filters',
                    ),
                    value: isEnabled,
                    activeThumbColor: theme.colorScheme.primary,
                    onChanged: (val) async {
                      if (val) {
                        final granted =
                            await lockService.checkAndRequestPermission();
                        if (!granted) {
                          if (context.mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(
                                content: const Text(
                                  'Notification permission is required to display scriptures on your lock screen.',
                                ),
                                action: SnackBarAction(
                                  label: 'Settings',
                                  onPressed: () => openAppSettings(),
                                ),
                              ),
                            );
                          }
                          return;
                        }
                      }
                      await _prefService.savePreferences(
                        _prefService.preferences.copyWith(
                          lockScreenWordFeedEnabled: val,
                          lockScreenRefreshIntervalMinutes: interval,
                        ),
                      );
                    },
                  ),
                  if (isEnabled) ...[
                    const Divider(height: 1),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                      child: Text(
                        'Rotation Frequency:',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: tokens.onSurfaceMuted,
                        ),
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 6,
                      ),
                      child: Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          {'min': 15, 'label': '15m'},
                          {'min': 30, 'label': '30m'},
                          {'min': 60, 'label': '1 Hour'},
                          {'min': 120, 'label': '2 Hours'},
                          {'min': 240, 'label': '4 Hours'},
                          {'min': 0, 'label': 'Manual Only'},
                        ].map((opt) {
                          final mins = opt['min'] as int;
                          final label = opt['label'] as String;
                          final isSelected = interval == mins;
                          return ChoiceChip(
                            label: Text(label),
                            selected: isSelected,
                            selectedColor: theme.colorScheme.primary
                                .withValues(alpha: 0.2),
                            onSelected: (_) async {
                              await lockService.setIntervalMinutes(mins);
                              await _prefService.savePreferences(
                                _prefService.preferences.copyWith(
                                  lockScreenRefreshIntervalMinutes: mins,
                                ),
                              );
                            },
                          );
                        }).toList(),
                      ),
                    ),
                    ListTile(
                      leading: Icon(
                        Icons.refresh_rounded,
                        color: theme.colorScheme.primary,
                      ),
                      title: const Text('Refresh Lock Screen Word Now'),
                      subtitle: const Text(
                        'Fetch and display a new passage immediately',
                      ),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () async {
                        await lockService.rotateNextWord();
                        if (context.mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(
                              content: Text('Lock screen card refreshed!'),
                              duration: Duration(seconds: 2),
                            ),
                          );
                        }
                      },
                    ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 4, 16, 14),
                      child: Text(
                        'Tip: On your lock screen, you can tap "Next Word", "Read Chapter", or "Bookmark" directly without unlocking your phone.',
                        style: TextStyle(
                          fontSize: 13,
                          fontStyle: FontStyle.italic,
                          color: tokens.onSurfaceMuted,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            );
          },
        ),
        const SizedBox(height: 12),
        _SectionHeader(
          title: 'Setup & Updates',
          color: theme.colorScheme.primary,
        ),
        ListenableBuilder(
          listenable: HelpTourController.instance,
          builder: (context, _) {
            final helpStrings = HelpStringsResolver.of(
              context,
              overrideLangCode: HelpTourController.instance.state.langOverride,
            );
            return Card(
              margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
              child: Column(
                children: [
                  ListTile(
                    leading: Icon(
                      Icons.help_outline_rounded,
                      color: theme.colorScheme.primary,
                    ),
                    title: Text(helpStrings.helpTitle),
                    subtitle: Text(helpStrings.helpSubtitle),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => context.push('/help'),
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: Icon(
                      Icons.replay_rounded,
                      color: theme.colorScheme.primary,
                    ),
                    title: Text(helpStrings.replayTourTitle),
                    subtitle: Text(helpStrings.replayTourSubtitle),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => _confirmResetTours(context, helpStrings),
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: Icon(
                      Icons.auto_awesome_rounded,
                      color: theme.colorScheme.primary,
                    ),
                    title: const Text('Re-run Onboarding Setup'),
                    subtitle:
                        const Text('Launch guided initial configuration wizard'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => context.push('/onboarding'),
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: const Icon(Icons.system_update_rounded),
                    title: const Text('Check for Updates'),
                    subtitle: Text('Current version: v${widget.version}'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () async {
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(
                          content: Text('Checking for new releases...'),
                        ),
                      );
                      Map<String, dynamic>? update;
                      try {
                        update = await UpdateService.checkForUpdate();
                      } catch (_) {
                        if (!context.mounted) return;
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(
                            content: Text(
                              'Could not check for updates. Please try again.',
                            ),
                          ),
                        );
                        return;
                      }
                      if (!context.mounted) return;
                      if (update != null) {
                        UpdateService.showUpdatePopup(context, update);
                      } else {
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content:
                                const Text('You are on the latest version!'),
                            backgroundColor: theme.colorScheme.tertiary,
                          ),
                        );
                      }
                    },
                  ),
                ],
              ),
            );
          },
        ),
      ],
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
