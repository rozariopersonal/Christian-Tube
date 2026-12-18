import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/bible_translation_list.dart';
import '../../engines/scripture/services/bible_download_manager.dart';
import '../controllers/language_bible_controller.dart';

class BibleSettingsList extends StatelessWidget {
  final LanguageBibleState state;
  final ValueChanged<String> onSelect;

  const BibleSettingsList(
      {super.key, required this.state, required this.onSelect});

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Padding(
      padding: EdgeInsets.fromLTRB(
          16, 12, 16, MediaQuery.paddingOf(context).bottom + 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Primary Bible Version', style: text.titleMedium),
          const SizedBox(height: 4),
          Text('Choose your default Bible translation for reading and study.',
              style: text.bodyMedium
                  ?.copyWith(color: context.tokens.onSurfaceMuted)),
          const SizedBox(height: 12),
          Expanded(
              child: BibleTranslationList(
            catalog: BibleDownloadManager.catalog,
            languages: state.preferences.languages,
            activeId: state.preferences.primaryBibleVersionId,
            enabled: (_) => !state.saving,
            onSelect: onSelect,
          )),
        ],
      ),
    );
  }
}
