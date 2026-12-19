import 'package:flutter/material.dart';

import '../../core/theme/app_tokens.dart';
import '../../features/engines/scripture/models/bible_version_meta.dart';
import 'bible_version_native_names.dart';
import 'channel_selection_indicator.dart';
import '../services/bible_language_codes.dart';
import 'pill_search_field.dart';
import 'app_choice_chip.dart';

/// Filters the catalog to global language preferences, retaining the active version.
class BibleTranslationCatalog {
  static List<BibleVersionMeta> visible(
    Iterable<BibleVersionMeta> catalog,
    Iterable<String> languages,
    String activeId,
  ) {
    final codes = languages.map(canonicalBibleLanguage).toSet();
    final seen = <String>{};
    return catalog.where((v) {
      final id = v.id.toUpperCase();
      return (codes.contains(canonicalBibleLanguage(v.languageCode)) ||
              id == activeId.toUpperCase()) &&
          seen.add(id);
    }).toList();
  }

  static bool matches(BibleVersionMeta v, String query) {
    final q = query.trim().toLowerCase();
    final native = BibleVersionNativeNames.getNativeScript(
      v.id,
      language: v.language,
      languageCode: v.languageCode,
    );
    return [
      v.id,
      v.name,
      v.language,
      v.languageCode,
      native,
    ].any((s) => s.toLowerCase().contains(q));
  }
}

/// Shared single-selection list for the Profile page and reader sheet.
class BibleTranslationList extends StatefulWidget {
  const BibleTranslationList({
    super.key,
    required this.catalog,
    required this.languages,
    required this.activeId,
    required this.onSelect,
    this.frequentIds = const [],
    this.enabled,
    this.disabledLabel,
    this.embedded = false,
  });

  final List<BibleVersionMeta> catalog;
  final List<String> languages;
  final String activeId;
  final ValueChanged<String> onSelect;
  final List<String> frequentIds;
  final bool Function(String)? enabled;
  final String? Function(String)? disabledLabel;

  /// Allow the parent scroll view to handle scrolling in a page.
  final bool embedded;

  @override
  State<BibleTranslationList> createState() => _BibleTranslationListState();
}

class _BibleTranslationListState extends State<BibleTranslationList> {
  String _query = '';
  final Map<String, bool> _expanded = {};

  bool _selected(String id) =>
      id.toUpperCase() == widget.activeId.toUpperCase();

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final visible = BibleTranslationCatalog.visible(
      widget.catalog,
      widget.languages,
      widget.activeId,
    );
    final matches = visible
        .where((v) => BibleTranslationCatalog.matches(v, _query))
        .toList();
    final groups = <String, List<BibleVersionMeta>>{};
    for (final v in matches) {
      groups.putIfAbsent(v.language, () => []).add(v);
    }
    final languages = groups.keys.toList()..sort();
    final byId = {for (final v in visible) v.id.toUpperCase(): v};
    final frequent = <BibleVersionMeta>[];
    final seen = <String>{};
    for (final id in widget.frequentIds) {
      final key = id.toUpperCase();
      if (byId.containsKey(key) && seen.add(key)) frequent.add(byId[key]!);
    }
    final search = PillSearchField(
      hintText: 'Search translation, code, or language...',
      onChanged: (value) => setState(() {
        _query = value.trim();
        _expanded.clear();
      }),
    );
    final results = ListView(
      primary: false,
      shrinkWrap: widget.embedded,
      physics: widget.embedded ? const NeverScrollableScrollPhysics() : null,
      children: [
        if (_query.isEmpty && frequent.isNotEmpty) ...[
          Text(
            'Frequently used',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (final v in frequent) ...[
                  AppChoiceChip(
                    label: v.id,
                    selected: _selected(v.id),
                    showCheckmark: false,
                    onSelected: widget.enabled?.call(v.id) == false
                        ? null
                        : (_) => widget.onSelect(v.id),
                  ),
                  const SizedBox(width: 8),
                ],
              ],
            ),
          ),
        ],
        if (matches.isEmpty)
          Padding(
            padding: const EdgeInsets.all(24),
            child: Text(
              'No matching translations',
              style: Theme.of(context)
                  .textTheme
                  .bodyMedium
                  ?.copyWith(color: tokens.onSurfaceMuted),
            ),
          ),
        for (final language in languages) ...[
          Builder(
            builder: (context) {
              final versions = groups[language]!;
              final expanded = _expanded[language] ??
                  (_query.isNotEmpty || versions.any((v) => _selected(v.id)));
              return Column(
                children: [
                  Semantics(
                    button: true,
                    expanded: expanded,
                    child: InkWell(
                      onTap: () =>
                          setState(() => _expanded[language] = !expanded),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        child: Row(
                          children: [
                            Expanded(
                              child: Text(
                                language,
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                            ),
                            Icon(
                              expanded ? Icons.expand_less : Icons.expand_more,
                              color: tokens.onSurfaceMuted,
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                  if (expanded)
                    for (final v
                        in (versions..sort((a, b) => a.name.compareTo(b.name))))
                      BibleVersionSelectionRow(
                        version: v,
                        selected: _selected(v.id),
                        enabled: widget.enabled?.call(v.id) ?? true,
                        disabledLabel: widget.disabledLabel?.call(v.id),
                        onTap: () => widget.onSelect(v.id),
                      ),
                ],
              );
            },
          ),
        ],
      ],
    );
    return Column(
      children: [
        search,
        const SizedBox(height: 8),
        if (widget.embedded) results else Expanded(child: results),
      ],
    );
  }
}

class BibleVersionSelectionRow extends StatelessWidget {
  const BibleVersionSelectionRow({
    super.key,
    required this.version,
    required this.selected,
    required this.enabled,
    this.disabledLabel,
    required this.onTap,
  });
  final BibleVersionMeta version;
  final bool selected;
  final bool enabled;
  final String? disabledLabel;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final text = Theme.of(context).textTheme;
    return MergeSemantics(
      child: Semantics(
        checked: selected,
        child: InkWell(
          onTap: enabled ? onTap : null,
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 12),
            child: Row(children: [
              Expanded(
                  child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(version.name,
                      style: text.titleMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                        color: enabled
                            ? tokens.onSurface
                            : tokens.onSurfaceDisabled,
                      )),
                  const SizedBox(height: 2),
                  Wrap(
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 8,
                      children: [
                        Text(version.language,
                            style: text.bodyMedium
                                ?.copyWith(color: tokens.onSurfaceMuted)),
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 8, vertical: 2),
                          decoration: BoxDecoration(
                            color: tokens.accent.withValues(alpha: 0.14),
                            borderRadius: BorderRadius.circular(16),
                          ),
                          child: Text(version.id,
                              style: text.labelMedium?.copyWith(
                                  color: tokens.accentText,
                                  fontWeight: FontWeight.w700)),
                        ),
                      ]),
                  if (disabledLabel != null)
                    Text(disabledLabel!,
                        style: text.bodyMedium
                            ?.copyWith(color: tokens.onSurfaceMuted)),
                ],
              )),
              const SizedBox(width: 8),
              ChannelSelectionIndicator(selected: selected),
            ]),
          ),
        ),
      ),
    );
  }
}
