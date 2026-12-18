import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../shared/services/library_languages_controller.dart';
import '../../shared/ui/channel_selection_indicator.dart';
import '../../shared/ui/language_meta.dart';
import '../../shared/ui/glass_dialog_frame.dart';
import '../dimens.dart';
export '../../features/profile/widgets/ask_ai_settings_page.dart';
import '../theme/app_tokens.dart';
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
    required String confirmLabel,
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
    final selected = await showDialog<String>(
      context: context,
      builder: (_) => _ReadingLanguageDialog(
        history: history,
        title: title,
        confirmLabel: confirmLabel,
        explanation: 'Choose the language you want AI to reply in.',
        allowSource: true,
        initialSelection:
            current == sourceLanguage ? sourceLanguage : currentName,
      ),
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

  static Future<VideoAskAiChoice?> chooseVideo(BuildContext context) async {
    SharedPreferences? prefs;
    String? selected;
    var history = <String>[];
    var readHistory = <String>[];
    var preferred = LibraryLanguagesController.instance.state.selectedLanguages;
    try {
      prefs = await SharedPreferences.getInstance();
      final code = readLanguage(prefs);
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
        await saveLanguage(
          prefs,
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
      confirmLabel: 'Ask AI',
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
    final language = await showDialog<String>(
      context: context,
      builder: (_) => _ReadingLanguageDialog(
        history: widget.languages,
        title: 'Response language',
        explanation: '',
        confirmLabel: '',
        allowSource: true,
        initialSelection: _selected,
        selectImmediately: true,
      ),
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
                    (true, 'Read as article'),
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

class _ReadingLanguageDialog extends StatefulWidget {
  const _ReadingLanguageDialog({
    required this.history,
    required this.title,
    required this.explanation,
    required this.confirmLabel,
    required this.allowSource,
    this.initialSelection,
    this.selectImmediately = false,
  });

  final List<String> history;
  final String title;
  final String explanation;
  final String confirmLabel;
  final bool allowSource;
  final String? initialSelection;
  final bool selectImmediately;

  @override
  State<_ReadingLanguageDialog> createState() => _ReadingLanguageDialogState();
}

class _ReadingLanguageDialogState extends State<_ReadingLanguageDialog> {
  late String? _selected = widget.initialSelection;
  String _query = '';
  final _languageScroll = ScrollController();

  @override
  void dispose() {
    _languageScroll.dispose();
    super.dispose();
  }

  void _search(String value) {
    setState(() => _query = value);
    if (_languageScroll.hasClients) _languageScroll.jumpTo(0);
  }

  void _select(String value) {
    if (widget.selectImmediately) {
      Navigator.of(context).pop(value);
    } else {
      setState(() => _selected = value);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final needle = _query.trim().toLowerCase();
    final history = widget.history;
    final recentNames = history.map((name) => name.toLowerCase()).toSet();
    final catalog = {
      for (final language in readingLanguages)
        language.name.toLowerCase(): language,
    };
    final options = [
      for (final name in history)
        catalog[name.toLowerCase()] ?? (name: name, nativeName: ''),
      for (final language in readingLanguages)
        if (!recentNames.contains(language.name.toLowerCase())) language,
    ];
    final matches = options
        .where(
          (language) =>
              language.name.toLowerCase().contains(needle) ||
              language.nativeName.toLowerCase().contains(needle),
        )
        .toList();
    final custom = normalizeReadingLanguage(_query);
    final showCustom = custom != null &&
        !options.any(
          (language) =>
              language.name.toLowerCase() == needle ||
              language.nativeName.toLowerCase() == needle,
        );

    // A single bounded viewport keeps the header and search fixed above the
    // scrollable rows, including when the keyboard reduces available height.
    return GlassDialogFrame(
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: widget.selectImmediately ? 520 : 440,
        ),
        child: Padding(
          padding: const EdgeInsets.all(AppDimens.lg),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  if (widget.selectImmediately)
                    IconButton(
                      tooltip: 'Close language picker',
                      onPressed: () => Navigator.of(context).pop(),
                      icon: const Icon(Icons.close_rounded),
                    ),
                  Expanded(
                    child: Text(
                      widget.title,
                      style: theme.textTheme.titleLarge,
                    ),
                  ),
                ],
              ),
              if (widget.explanation.isNotEmpty) ...[
                const SizedBox(height: AppDimens.xs),
                Text(widget.explanation),
              ],
              const SizedBox(height: AppDimens.sm),
              TextField(
                key: const ValueKey('ask-language-search'),
                maxLength: 60,
                decoration: InputDecoration(
                  labelText: 'Search or type a language',
                  prefixIcon: const Icon(Icons.search_rounded),
                  counterText: '',
                  filled: true,
                  fillColor: tokens.surfaceVariant,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(AppDimens.radiusMd),
                    borderSide: BorderSide(color: tokens.surfaceBorder),
                  ),
                ),
                onChanged: _search,
              ),
              const SizedBox(height: AppDimens.sm),
              if (!widget.selectImmediately &&
                  needle.isEmpty &&
                  history.isNotEmpty)
                const Text('Recent languages'),
              Flexible(
                child: Material(
                  type: MaterialType.transparency,
                  child: Scrollbar(
                    controller: _languageScroll,
                    thumbVisibility: widget.selectImmediately,
                    child: ListView.builder(
                      controller: _languageScroll,
                      keyboardDismissBehavior: widget.selectImmediately
                          ? ScrollViewKeyboardDismissBehavior.manual
                          : ScrollViewKeyboardDismissBehavior.onDrag,
                      primary: false,
                      itemCount: matches.length +
                          (needle.isEmpty && widget.allowSource ? 1 : 0) +
                          (showCustom || matches.isEmpty ? 1 : 0),
                      itemBuilder: (context, index) {
                        final showSource = needle.isEmpty && widget.allowSource;
                        final sourcePosition =
                            widget.selectImmediately ? matches.length : 0;
                        if (showSource && index == sourcePosition) {
                          return ListTile(
                            title: const Text('Match the source'),
                            selected: _selected == AskAiOptions.sourceLanguage,
                            trailing: ChannelSelectionIndicator(
                              selected:
                                  _selected == AskAiOptions.sourceLanguage,
                            ),
                            onTap: () => _select(AskAiOptions.sourceLanguage),
                          );
                        }
                        final matchIndex = showSource && index > sourcePosition
                            ? index - 1
                            : index;
                        if (matchIndex >= matches.length) {
                          return custom != null && showCustom
                              ? ListTile(
                                  title: Text('Use “$custom”'),
                                  onTap: () => _select(custom),
                                )
                              : const ListTile(
                                  title: Text('No matching languages'),
                                );
                        }
                        final language = matches[matchIndex];
                        final selected = _selected == language.name;
                        return ListTile(
                          key: ValueKey('read-language-${language.name}'),
                          title: Text(language.name),
                          subtitle: language.nativeName.isEmpty
                              ? null
                              : Text(language.nativeName),
                          selected: selected,
                          trailing: ChannelSelectionIndicator(
                            selected: selected,
                          ),
                          onTap: () => _select(language.name),
                        );
                      },
                    ),
                  ),
                ),
              ),
              if (!widget.selectImmediately) ...[
                const SizedBox(height: AppDimens.sm),
                Wrap(
                  alignment: WrapAlignment.end,
                  spacing: AppDimens.sm,
                  children: [
                    TextButton(
                      onPressed: () => Navigator.of(context).pop(),
                      child: const Text('Cancel'),
                    ),
                    FilledButton(
                      onPressed: _selected == null
                          ? null
                          : () => Navigator.of(context).pop(_selected),
                      child: Text(widget.confirmLabel),
                    ),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
