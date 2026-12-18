import 'package:flutter/material.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/services/user_preference_service.dart';
import '../../auth/auth_service.dart';
import '../widgets/language_bible_content.dart';

class LanguageSettingsScreen extends StatelessWidget {
  final AuthService? authService;
  final UserPreferenceService? preferenceService;

  const LanguageSettingsScreen({
    super.key,
    this.authService,
    this.preferenceService,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        automaticallyImplyLeading: false,
        title: const Text('Language'),
      ),
      body: MaxWidthBox(
        child: LanguageBibleContent(
          preferenceService:
              preferenceService ?? UserPreferenceService.instance,
          authService: authService,
          showBible: false,
        ),
      ),
    );
  }
}
