import 'package:flutter/material.dart';

import '../../../core/services/user_preference_service.dart';
import '../../auth/auth_service.dart';
import '../controllers/language_bible_controller.dart';
import 'bible_settings_list.dart';
import 'language_settings_list.dart';

class LanguageBibleContent extends StatefulWidget {
  final UserPreferenceService preferenceService;
  final AuthService? authService;
  final bool showBible;
  final ValueChanged<bool>? onSavingChanged;

  const LanguageBibleContent({
    super.key,
    required this.preferenceService,
    this.authService,
    required this.showBible,
    this.onSavingChanged,
  });

  @override
  State<LanguageBibleContent> createState() => _LanguageBibleContentState();
}

class _LanguageBibleContentState extends State<LanguageBibleContent> {
  late final LanguageBibleController controller;

  @override
  void initState() {
    super.initState();
    controller = LanguageBibleController(
      widget.preferenceService,
      auth: widget.authService,
    );
    controller.addListener(_onChanged);
  }

  bool _wasSaving = false;
  void _onChanged() {
    if (_wasSaving != controller.state.saving) {
      _wasSaving = controller.state.saving;
      widget.onSavingChanged?.call(_wasSaving);
    }
  }

  Future<void> _handle(Future<PreferenceSaveResult> result) async {
    final outcome = await result;
    if (!mounted || outcome == PreferenceSaveResult.unchanged) return;
    final message = switch (outcome) {
      PreferenceSaveResult.saved => 'Preferences saved & synchronized!',
      PreferenceSaveResult.lastLanguage => 'At least one language is required',
      PreferenceSaveResult.failed =>
        'Could not save preferences. Please try again.',
      PreferenceSaveResult.unchanged => '',
    };
    ScaffoldMessenger.of(context).clearSnackBars();
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message), duration: const Duration(seconds: 1)),
    );
  }

  @override
  void dispose() {
    controller.removeListener(_onChanged);
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) => controller.state.loading
          ? const Center(child: CircularProgressIndicator())
          : widget.showBible
              ? BibleSettingsList(
                  state: controller.state,
                  onSelect: (id) => _handle(controller.selectBible(id)),
                )
              : LanguageSettingsList(
                  state: controller.state,
                  onSearch: controller.search,
                  onToggle: (code) => _handle(controller.toggleLanguage(code)),
                ),
    );
  }
}
