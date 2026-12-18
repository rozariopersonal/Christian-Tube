import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/channel_selection_indicator.dart';
import '../../../shared/ui/language_meta.dart';
import '../../engines/scripture/models/bible_version_meta.dart';
import '../../engines/scripture/services/bible_download_manager.dart';
import '../controllers/language_bible_controller.dart';

class BibleSettingsList extends StatefulWidget {
  final LanguageBibleState state;
  final ValueChanged<String> onSelect;

  const BibleSettingsList({
    super.key,
    required this.state,
    required this.onSelect,
  });

  @override
  State<BibleSettingsList> createState() => _BibleSettingsListState();
}

class _BibleSettingsListState extends State<BibleSettingsList> {
  final Map<String, bool> _expanded = {};

  @override
  Widget build(BuildContext context) {
    final groups = groupBibleVersions(
      BibleDownloadManager.catalog,
      widget.state.preferences.languages,
    );
    final primary =
        widget.state.preferences.primaryBibleVersionId.toUpperCase();
    final text = Theme.of(context).textTheme;
    final tokens = context.tokens;
    return ListView(
      padding: EdgeInsets.fromLTRB(
        16,
        12,
        16,
        MediaQuery.paddingOf(context).bottom + 16,
      ),
      children: [
        Text('Primary Bible Version', style: text.titleMedium),
        const SizedBox(height: 4),
        Text(
          'Choose your default Bible translation for reading and study.',
          style: text.bodyMedium?.copyWith(color: tokens.onSurfaceMuted),
        ),
        if (groups.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 24),
            child: Text(
              'No Bible versions found for your selected languages.',
              style: text.bodyMedium?.copyWith(color: tokens.onSurfaceMuted),
            ),
          ),
        for (final group in groups.entries)
          _BibleLanguageGroup(
            key: PageStorageKey('bible-language-${group.key}'),
            code: group.key,
            expanded: _expanded.putIfAbsent(group.key,
                () => group.value.any((v) => v.id.toUpperCase() == primary)),
            onToggle: () => setState(
                () => _expanded[group.key] = !(_expanded[group.key] ?? false)),
            versions: group.value,
            primary: primary,
            onSelect: widget.state.saving ? null : widget.onSelect,
          ),
      ],
    );
  }
}

class _BibleLanguageGroup extends StatelessWidget {
  final String code;
  final bool expanded;
  final VoidCallback onToggle;
  final List<BibleVersionMeta> versions;
  final String primary;
  final ValueChanged<String>? onSelect;

  const _BibleLanguageGroup({
    super.key,
    required this.code,
    required this.expanded,
    required this.onToggle,
    required this.versions,
    required this.primary,
    required this.onSelect,
  });

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final tokens = context.tokens;
    final language = LanguageMeta.fromCode(code);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        InkWell(
          onTap: onToggle,
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 12),
            child: Row(
              children: [
                Expanded(
                  child: Text(language.englishName, style: text.titleMedium),
                ),
                Icon(
                  expanded
                      ? Icons.expand_less_rounded
                      : Icons.expand_more_rounded,
                  color: tokens.onSurfaceMuted,
                ),
              ],
            ),
          ),
        ),
        Divider(height: 1, color: tokens.surfaceBorder),
        if (expanded)
          for (final version in versions) ...[
            MergeSemantics(
              child: Semantics(
                checked: version.id.toUpperCase() == primary,
                child: InkWell(
                  onTap: onSelect == null ? null : () => onSelect!(version.id),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(version.id, style: text.titleMedium),
                              Text(
                                version.name,
                                style: text.bodyMedium?.copyWith(
                                  color: tokens.onSurfaceMuted,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 8),
                        ChannelSelectionIndicator(
                          selected: version.id.toUpperCase() == primary,
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
            Divider(height: 1, color: tokens.surfaceBorder),
          ],
      ],
    );
  }
}
