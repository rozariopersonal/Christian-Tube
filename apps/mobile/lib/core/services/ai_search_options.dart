import 'package:flutter/material.dart';
import '../../shared/ui/pill_search_field.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../shared/services/library_languages_controller.dart';
import '../../shared/ui/language_meta.dart';
import '../../shared/ui/language_selection_row.dart';
import '../../shared/ui/glass_dialog_frame.dart';
import '../dimens.dart';
import '../layout/content_width.dart';
export '../../features/profile/widgets/ask_ai_settings_page.dart';
import 'reading_languages.dart';

enum AskAiTarget {
  bible('Verse', Icons.menu_book_outlined),
  video('Videos', Icons.play_circle_outline),
  moments('Moments', Icons.timelapse_rounded);

  const AskAiTarget(this.label, this.icon);
  final String label;
  final IconData icon;

  static AskAiTarget fromQuery(String? value) =>
      values.where((target) => target.name == value).firstOrNull ?? bible;
}

enum AskAiDetail {
  quickSummary('Quick summary'),
  detailed('Detailed');

  const AskAiDetail(this.label);
  final String label;
}

typedef VideoAskAiChoice = ({
  bool article,
  String? language,
  AskAiDetail detail,
});

class AskAiOptions {
  const AskAiOptions({required this.languageCode, required this.detail});

  static const path = '/profile/ask-ai';
  static const _languageKey = 'ask_ai_language_v1';
  static const sourceLanguage = 'source';
  static const _askLanguagesKey = 'ask_ai_recent_languages_v1';
  static const _customPrefix = 'name:';

  static String? languageLabel(String? code) {
    if (code == null || code == sourceLanguage) return null;
    if (code.startsWith(_customPrefix)) {
      return normalizeReadingLanguage(code.substring(_customPrefix.length));
    }
    return LanguageMeta.supportedLanguages[code]?.englishName;
  }

  static String _languageCode(String label) {
    if (label == sourceLanguage) return sourceLanguage;
    for (final entry in LanguageMeta.supportedLanguages.entries) {
      if (entry.key != 'all' &&
          entry.value.englishName.toLowerCase() == label.toLowerCase()) {
        return entry.key;
      }
    }
    return '$_customPrefix$label';
  }

  static Future<void> saveLanguage(SharedPreferences prefs, String code) async {
    if (!await prefs.setString(_languageKey, code)) {
      throw StateError('Could not save Ask AI response language');
    }
    final name = languageLabel(code);
    if (name != null) {
      await prefs.setStringList(
        _askLanguagesKey,
        readingLanguageHistory([
          name,
          ...?prefs.getStringList(_askLanguagesKey),
        ]),
      );
    }
  }

  static Future<String?> _chooseResponseLanguage(
    BuildContext context, {
    required String title,
    String? current,
  }) async {
    var history = <String>[];
    final currentName = languageLabel(current);
    try {
      final prefs = await SharedPreferences.getInstance();
      history = readingLanguageHistory([
        if (currentName != null) currentName,
        ...?prefs.getStringList(_askLanguagesKey),
      ]);
    } catch (_) {
      // Search works even if local preferences are unavailable.
    }
    if (!context.mounted) return null;
    final selected = await _showResponseLanguagePicker(
      context,
      history: history,
      title: title,
      initialSelection:
          current == sourceLanguage ? sourceLanguage : currentName,
    );
    return selected == null ? null : _languageCode(selected);
  }

  static String detailKey(AskAiTarget target) =>
      'ask_ai_detail_v1_${target.name}';

  final String? languageCode;
  final AskAiDetail detail;
  String? get responseLanguage => languageLabel(languageCode);

  static String? readLanguage(SharedPreferences prefs) {
    final stored = prefs.getString(_languageKey);
    return stored == sourceLanguage ||
            (stored != 'all' && languageLabel(stored) != null)
        ? stored
        : null;
  }

  static AskAiDetail readDetail(SharedPreferences prefs, AskAiTarget target) {
    final stored = prefs.getString(detailKey(target));
    return AskAiDetail.values
            .where((mode) => mode.name == stored)
            .firstOrNull ??
        AskAiDetail.detailed;
  }

  static Future<AskAiOptions> load(AskAiTarget target) async {
    final prefs = await SharedPreferences.getInstance();
    return AskAiOptions(
      languageCode: readLanguage(prefs),
      detail: readDetail(prefs, target),
    );
  }

  static const _readingLanguagesKey = 'read_video_languages_v1';
  static const _videoLanguageKey = 'ask_ai_video_language_v1';

  static Future<VideoAskAiChoice?> chooseVideo(BuildContext context) async {
    SharedPreferences? prefs;
    String? selected;
    var history = <String>[];
    var readHistory = <String>[];
    var preferred = LibraryLanguagesController.instance.state.selectedLanguages;
    try {
      prefs = await SharedPreferences.getInstance();
      final videoCode = prefs.getString(_videoLanguageKey);
      final code =
          videoCode == sourceLanguage || languageLabel(videoCode) != null
              ? videoCode
              : readLanguage(prefs);
      selected = code == sourceLanguage ? sourceLanguage : languageLabel(code);
      history = readingLanguageHistory(
        prefs.getStringList(_askLanguagesKey) ?? [],
      );
      readHistory = readingLanguageHistory(
        prefs.getStringList(_readingLanguagesKey) ?? [],
      );
      preferred =
          (prefs.getStringList('library_languages') ?? preferred.toList())
              .toSet();
    } catch (_) {
      // A one-time selection still works without saved preferences.
    }
    final preferredNames = [
      for (final code in preferred.map(LanguageMeta.canonicalCode))
        if (code != 'all' && code.isNotEmpty)
          LanguageMeta.fromCode(code).englishName,
    ];
    selected ??= readHistory.firstOrNull ?? preferredNames.firstOrNull;
    final names = <String, String>{};
    for (final name in [
      'English',
      ...preferredNames,
      if (selected != null) selected,
      ...history,
      ...readHistory,
    ]) {
      if (name != sourceLanguage) {
        names.putIfAbsent(name.toLowerCase(), () => name);
      }
    }
    if (!context.mounted) return null;
    final choice = await showDialog<VideoAskAiChoice>(
      context: context,
      builder: (_) => _VideoAskAiDialog(
        initial: selected,
        languages: names.values.toList(),
      ),
    );
    if (choice == null) return null;
    try {
      if (prefs != null) {
        final language = choice.language;
        // Video choices are independent of the shared Verse/Moments setting.
        await prefs.setString(
          _videoLanguageKey,
          language == null ? sourceLanguage : _languageCode(language),
        );
        if (choice.article && language != null) {
          await prefs.setStringList(
            _readingLanguagesKey,
            readingLanguageHistory([language, ...readHistory]),
          );
        }
      }
    } catch (_) {
      // Do not block the requested action when saving locally fails.
    }
    return choice;
  }

  static Future<AskAiOptions?> choose(
    BuildContext context,
    AskAiTarget target,
  ) async {
    AskAiOptions current;
    try {
      current = await load(target);
    } catch (_) {
      current = const AskAiOptions(
        languageCode: null,
        detail: AskAiDetail.detailed,
      );
    }
    if (!context.mounted) return null;
    if (current.languageCode != null) return current;
    final language = await _chooseResponseLanguage(
      context,
      title: 'Ask AI · ${target.label}',
    );
    if (language == null) return null;
    try {
      final prefs = await SharedPreferences.getInstance();
      await saveLanguage(prefs, language);
    } catch (_) {
      // The current request can still use the selected language.
    }
    return AskAiOptions(languageCode: language, detail: current.detail);
  }
}

class _VideoAskAiDialog extends StatefulWidget {
  const _VideoAskAiDialog({required this.initial, required this.languages});

  final String? initial;
  final List<String> languages;

  @override
  State<_VideoAskAiDialog> createState() => _VideoAskAiDialogState();
}

class _VideoAskAiDialogState extends State<_VideoAskAiDialog> {
  late String? _selected = widget.initial;
  bool _picking = false;

  Future<void> _pick() async {
    if (_picking) return;
    setState(() => _picking = true);
    final language = await _showResponseLanguagePicker(
      context,
      history: widget.languages,
      title: 'Response language',
      initialSelection: _selected,
    );
    if (!mounted) return;
    setState(() {
      _picking = false;
      if (language != null) _selected = language;
    });
  }

  void _launch(bool article) {
    final selected = _selected;
    if (_picking || selected == null) return;
    Navigator.of(context).pop<VideoAskAiChoice>((
      article: article,
      language: selected == AskAiOptions.sourceLanguage ? null : selected,
      detail: AskAiDetail.detailed,
    ));
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return GlassDialogFrame(
      child: SingleChildScrollView(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              children: [
                Expanded(
                  child: GlassDialogHeader(
                    title: 'Ask AI',
                    subtitle: '',
                    icon: Icons.auto_awesome_rounded,
                    iconColor: scheme.primary,
                    badgeColor: scheme.primary.withValues(alpha: 0.14),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.only(right: AppDimens.md),
                  child: IconButton(
                    tooltip: 'Close Ask AI',
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close_rounded),
                  ),
                ),
              ],
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text('Response language', style: theme.textTheme.labelLarge),
                  const SizedBox(height: AppDimens.sm),
                  FilledButton.tonal(
                    key: const ValueKey('video-ai-language-dropdown'),
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(0, AppDimens.minTouchTarget),
                      backgroundColor: scheme.secondaryContainer,
                      foregroundColor: scheme.onSecondaryContainer,
                    ),
                    onPressed: _picking ? null : _pick,
                    child: Row(
                      children: [
                        const Icon(Icons.language_rounded, size: 18),
                        const SizedBox(width: AppDimens.sm),
                        Expanded(
                          child: Text(
                            _selected == AskAiOptions.sourceLanguage
                                ? 'Match the source'
                                : _selected ?? 'Choose a language',
                          ),
                        ),
                        const Icon(Icons.keyboard_arrow_down_rounded),
                      ],
                    ),
                  ),
                  const SizedBox(height: AppDimens.lg),
                  for (final action in [
                    (true, 'Read full message'),
                    (false, 'Give me detailed analysis'),
                  ]) ...[
                    FilledButton(
                      style: FilledButton.styleFrom(
                        minimumSize: const Size(0, AppDimens.minTouchTarget),
                      ),
                      onPressed: _picking || _selected == null
                          ? null
                          : () => _launch(action.$1),
                      child: Text(action.$2, textAlign: TextAlign.center),
                    ),
                    if (action.$1) const SizedBox(height: AppDimens.sm),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

Future<String?> _showResponseLanguagePicker(
  BuildContext context, {
  required List<String> history,
  required String title,
  String? initialSelection,
}) {
  final preferred =
      LibraryLanguagesController.instance.state.selectedLanguages;
  return showAdaptiveBottomSheet<String>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => _ResponseLanguageSheet(
      title: title,
      initialSelection: initialSelection,
      pinned: [
        'English',
        for (final code in preferred.map(LanguageMeta.canonicalCode))
          if (code.isNotEmpty && code != 'all')
            LanguageMeta.fromCode(code).englishName,
        if (initialSelection != null &&
            initialSelection != AskAiOptions.sourceLanguage)
          initialSelection,
        ...history,
      ],
    ),
  );
}

class _ResponseLanguageSheet extends StatefulWidget {
  const _ResponseLanguageSheet({
    required this.title,
    required this.initialSelection,
    required this.pinned,
  });

  final String title;
  final String? initialSelection;
  final List<String> pinned;

  @override
  State<_ResponseLanguageSheet> createState() => _ResponseLanguageSheetState();
}

class _ResponseLanguageSheetState extends State<_ResponseLanguageSheet> {
  final _scroll = ScrollController();
  late final List<LanguageMeta> _catalog;
  late List<LanguageMeta> _matches;
  String _query = '';
  String _input = '';

  @override
  void initState() {
    super.initState();
    final byName = <String, LanguageMeta>{
      for (final language in readingLanguages)
        language.name.toLowerCase(): LanguageMeta(
          code: '',
          englishName: language.name,
          nativeName: language.nativeName,
        ),
      for (final language in LanguageMeta.supportedLanguages.values)
        if (language.code != 'all')
          language.englishName.toLowerCase(): language,
    };
    final ordered = <String, LanguageMeta>{
      for (final name in widget.pinned)
        name.toLowerCase(): byName[name.toLowerCase()] ??
            LanguageMeta(code: '', englishName: name, nativeName: ''),
    };
    for (final entry in byName.entries) {
      ordered.putIfAbsent(entry.key, () => entry.value);
    }
    _catalog = ordered.values.toList(growable: false);
    _matches = _catalog;
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  void _search(String value) {
    final query = value.trim().toLowerCase();
    if (_input == value) return;
    setState(() {
      _input = value;
      _query = query;
      _matches = query.isEmpty
          ? _catalog
          : _catalog.where((language) {
              return language.englishName.toLowerCase().contains(query) ||
                  language.nativeName.toLowerCase().contains(query);
            }).toList(growable: false);
    });
    if (_scroll.hasClients) _scroll.jumpTo(0);
  }

  Widget _row(LanguageMeta language, {String? value}) {
    final selection = value ?? language.englishName;
    return LanguageSelectionRow(
      key: ValueKey('read-language-$selection'),
      language: language,
      selected: widget.initialSelection == selection,
      enabled: true,
      singleSelect: true,
      onTap: () => Navigator.of(context).pop(selection),
    );
  }

  @override
  Widget build(BuildContext context) {
    final custom = normalizeReadingLanguage(_input);
    final showCustom = custom != null &&
        !_matches.any((language) =>
            language.englishName.toLowerCase() == _query ||
            language.nativeName.toLowerCase() == _query);
    final showSource = _query.isEmpty;
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;
    return Padding(
      padding: EdgeInsets.only(bottom: bottomInset),
      child: FractionallySizedBox(
        heightFactor: 0.9,
        child: SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppDimens.lg),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        widget.title,
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                    ),
                    IconButton(
                      tooltip: 'Close language picker',
                      onPressed: () => Navigator.of(context).pop(),
                      icon: const Icon(Icons.close_rounded),
                    ),
                  ],
                ),
                PillSearchField(
                  textFieldKey: const ValueKey('ask-language-search'),
                  maxLength: 60,
                  hintText: 'Search or type a language',
                  onChanged: _search,
                ),
                const SizedBox(height: AppDimens.sm),
                Expanded(
                  child: Scrollbar(
                    controller: _scroll,
                    child: ListView.separated(
                      controller: _scroll,
                      keyboardDismissBehavior:
                          ScrollViewKeyboardDismissBehavior.manual,
                      itemCount: _matches.length +
                          (showSource ? 1 : 0) +
                          (showCustom || _matches.isEmpty ? 1 : 0),
                      separatorBuilder: (context, index) => const Divider(height: 1),
                      itemBuilder: (context, index) {
                        if (showSource && index == 0) {
                          return _row(
                            const LanguageMeta(
                              code: '',
                              englishName: 'Match the source',
                              nativeName: '',
                            ),
                            value: AskAiOptions.sourceLanguage,
                          );
                        }
                        final matchIndex = index - (showSource ? 1 : 0);
                        if (matchIndex < _matches.length) {
                          return _row(_matches[matchIndex]);
                        }
                        if (showCustom) {
                          return _row(
                            LanguageMeta(
                              code: '',
                              englishName: 'Use “$custom”',
                              nativeName: '',
                            ),
                            value: custom,
                          );
                        }
                        return const ListTile(
                          title: Text('No matching languages'),
                        );
                      },
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
