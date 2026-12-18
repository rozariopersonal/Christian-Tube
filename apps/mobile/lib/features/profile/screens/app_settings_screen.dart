import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/engines/active_engine.g.dart';
import '../../../core/services/user_preference_service.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/app_choice_chip.dart';
import '../../help/controllers/help_tour_controller.dart';
import '../../help/l10n/help_strings.dart';
import '../../help/l10n/help_strings_resolver.dart';
import '../../help/models/tour_models.dart';
import '../widgets/settings_section_header.dart';

class AppSettingsScreen extends StatelessWidget {
  final UserPreferenceService? preferenceService;
  const AppSettingsScreen({super.key, this.preferenceService});

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: const Text('App settings'),
          automaticallyImplyLeading: false,
        ),
        body: AppSettingsContent(preferenceService: preferenceService),
      );
}

class AppSettingsContent extends StatelessWidget {
  final UserPreferenceService? preferenceService;
  final bool embedded;
  const AppSettingsContent({
    super.key,
    this.preferenceService,
    this.embedded = false,
  });

  Future<void> _confirmResetTours(
    BuildContext context,
    HelpStrings strings,
  ) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(strings.resetDialogTitle),
        content: SingleChildScrollView(child: Text(strings.resetDialogBody)),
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
    final tokens = context.tokens;
    final prefService = preferenceService ?? UserPreferenceService.instance;
    return MaxWidthBox(
      child: ListView(
        shrinkWrap: embedded,
        primary: false,
        physics: embedded ? const NeverScrollableScrollPhysics() : null,
        padding: EdgeInsets.only(
          bottom: MediaQuery.paddingOf(context).bottom + 24,
        ),
        children: [
          const SettingsSectionHeader(title: 'Default Page on Open'),
          ListenableBuilder(
            listenable: prefService,
            builder: (context, _) {
              final currentDefault = prefService.preferences.defaultPage;
              final options = <({String id, String label, IconData icon})>[
                (id: 'feed', label: 'Videos', icon: Icons.home_rounded),
                (
                  id: 'shorts',
                  label: 'Shorts',
                  icon: Icons.smart_display_rounded,
                ),
                (id: 'bible', label: 'Bible', icon: Icons.menu_book_rounded),
                (
                  id: 'library',
                  label: 'Library',
                  icon: Icons.auto_stories_rounded,
                ),
                if (kMicroFeedEnabled)
                  (
                    id: 'words',
                    label: 'Words',
                    icon: Icons.auto_awesome_rounded,
                  ),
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
                              (opt.id == 'library' &&
                                  currentDefault == 'books');
                          return AppChoiceChip(
                            icon: opt.icon,
                            showCheckmark: false,
                            label: opt.label,
                            selected: isSelected,
                            onSelected: (_) =>
                                prefService.setDefaultPage(opt.id),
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
          const SettingsSectionHeader(title: 'Setup'),
          ListenableBuilder(
            listenable: HelpTourController.instance,
            builder: (context, _) {
              final helpStrings = HelpStringsResolver.of(
                context,
                overrideLangCode:
                    HelpTourController.instance.state.langOverride,
              );
              return Card(
                margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                child: Column(
                  children: [
                    ListTile(
                      leading: const Icon(Icons.replay_rounded),
                      title: Text(helpStrings.replayTourTitle),
                      subtitle: Text(helpStrings.replayTourSubtitle),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => _confirmResetTours(context, helpStrings),
                    ),
                    const Divider(height: 1),
                    ListTile(
                      leading: const Icon(Icons.auto_awesome_rounded),
                      title: const Text('Re-run Onboarding Setup'),
                      subtitle: const Text(
                        'Launch guided initial configuration wizard',
                      ),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => context.push('/onboarding'),
                    ),
                  ],
                ),
              );
            },
          ),
        ],
      ),
    );
  }
}
