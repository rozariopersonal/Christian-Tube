import 'package:flutter/material.dart';

import '../../../core/services/user_preference_service.dart';
import '../screens/app_settings_screen.dart';
import '../screens/word_feed_settings_screen.dart';

/// Compatibility content for the legacy settings hub.
class SettingsAppTab extends StatelessWidget {
  final String version;
  final UserPreferenceService? preferenceService;
  const SettingsAppTab({
    super.key,
    required this.version,
    this.preferenceService,
  });

  @override
  Widget build(BuildContext context) => ListView(
    children: [
      AppSettingsContent(preferenceService: preferenceService, embedded: true),
      const WordFeedSettingsContent(embedded: true),
    ],
  );
}
