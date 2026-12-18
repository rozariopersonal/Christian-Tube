import 'package:flutter/material.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/theme/theme_service.dart';
import '../widgets/settings_appearance_tab.dart';

class ProfileAppearanceScreen extends StatelessWidget {
  final ThemeService themeService;
  const ProfileAppearanceScreen({super.key, required this.themeService});
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      automaticallyImplyLeading: false,
      title: const Text('Appearance'),
    ),
    body: MaxWidthBox(child: SettingsAppearanceTab(themeService: themeService)),
  );
}
