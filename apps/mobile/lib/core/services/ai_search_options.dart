import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../shared/ui/language_meta.dart';
import '../../shared/ui/glass_dialog_frame.dart';
import '../dimens.dart';
import '../layout/content_width.dart';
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

typedef VideoAskAiChoice = ({bool article, String? language, AskAiDetail detail});
typedef _LanguageSelection = ({String language, bool article});

class AskAiOptions {
  const AskAiOptions({required this.languageCode, required this.detail});

  static const path = '/profile/ask-ai';
  static const _languageKey = 'ask_ai_language_v1';
  static const sourceLanguage = 'source';
  static const _askLanguagesKey = 'ask_ai_recent_languages_v1';
  static const _customPrefix = 'name:';

  static String? _languageLabel(String? code) {
    if (code == null || code == sourceLanguage) return null;
    if (code.startsWith(_customPrefix)) {
      return normalizeReadingLanguage(code.substring(_customPrefix.length));
    }
    return LanguageMeta.supportedLanguages[code]?.englishName;
  }

  static String _languageCode(String label) {
    if (label == sourceLanguage) return sourceLanguage;
    for (final entry in LanguageMeta.supportedLanguages.entries) {
      if (entry.key != 'all' && entry.value.englishName.toLowerCase() == label.toLowerCase()) {
        return entry.key;
      }
    }
    return '$_customPrefix$label';
  }

  static Future<void> _saveLanguage(SharedPreferences prefs, String code) async {
    if (!await prefs.setString(_languageKey, code)) {
      throw StateError('Could not save Ask AI response language');
    }
    final name = _languageLabel(code);
    if (name != null) {
      await prefs.setStringList(_askLanguagesKey, readingLanguageHistory([
        name, ...?prefs.getStringList(_askLanguagesKey),
      ]));
    }
  }

  static Future<String?> _chooseResponseLanguage(
    BuildContext context, {
    required String title,
    required String confirmLabel,
    String? current,
  }) async {
    var history = <String>[];
    final currentName = _languageLabel(current);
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
    final selected = await showDialog<_LanguageSelection>(
      context: context,
      builder: (_) => _ReadingLanguageDialog(
        history: history,
        title: title,
        confirmLabel: confirmLabel,
        explanation: 'Choose the language you want AI to reply in.',
        allowSource: true,
        initialSelection: current == sourceLanguage ? sourceLanguage : currentName,
      ),
    );
    return selected == null ? null : _languageCode(selected.language);
  }
  static String _detailKey(AskAiTarget target) => 'ask_ai_detail_v1_${target.name}';

  final String? languageCode;
  final AskAiDetail detail;
  String? get responseLanguage => _languageLabel(languageCode);

  static String? _readLanguage(SharedPreferences prefs) {
    final stored = prefs.getString(_languageKey);
    return stored == sourceLanguage || (stored != 'all' && _languageLabel(stored) != null)
        ? stored : null;
  }

  static AskAiDetail _readDetail(SharedPreferences prefs, AskAiTarget target) {
    final stored = prefs.getString(_detailKey(target));
    return AskAiDetail.values.where((mode) => mode.name == stored).firstOrNull ??
        AskAiDetail.detailed;
  }

  static Future<AskAiOptions> load(AskAiTarget target) async {
    final prefs = await SharedPreferences.getInstance();
    return AskAiOptions(languageCode: _readLanguage(prefs), detail: _readDetail(prefs, target));
  }

  static const _readingLanguagesKey = 'read_video_languages_v1';

  static Future<VideoAskAiChoice?> chooseVideo(BuildContext context) async {
    SharedPreferences? prefs;
    var askHistory = <String>[];
    var readHistory = <String>[];
    var detail = AskAiDetail.detailed;
    String? savedCode;
    try {
      prefs = await SharedPreferences.getInstance();
      savedCode = _readLanguage(prefs);
      detail = _readDetail(prefs, AskAiTarget.video);
      askHistory = readingLanguageHistory(prefs.getStringList(_askLanguagesKey) ?? []);
      readHistory = readingLanguageHistory(prefs.getStringList(_readingLanguagesKey) ?? []);
    } catch (_) {
      // Video Ask AI can still work with a one-time choice.
    }
    if (!context.mounted) return null;
    final choice = await showDialog<_LanguageSelection>(
      context: context,
      builder: (_) => _ReadingLanguageDialog(
        history: askHistory,
        articleHistory: readHistory,
        title: 'Ask AI',
        explanation: 'How would you like to explore this video?',
        confirmLabel: 'Continue',
        allowSource: true,
        initialSelection: savedCode == sourceLanguage ? sourceLanguage : _languageLabel(savedCode),
      ),
    );
    if (choice == null) return null;
    final code = _languageCode(choice.language);
    try {
      if (prefs != null) {
        if (choice.article) {
          await prefs.setStringList(_readingLanguagesKey,
              readingLanguageHistory([choice.language, ...readHistory]));
        } else {
          await _saveLanguage(prefs, code);
        }
      }
    } catch (_) {
      // Do not block the selected request if preferences cannot be saved.
    }
    return (article: choice.article,
        language: choice.article ? choice.language : _languageLabel(code),
        detail: detail);
  }

  static Future<AskAiOptions?> choose(BuildContext context, AskAiTarget target) async {
    AskAiOptions current;
    try {
      current = await load(target);
    } catch (_) {
      current = const AskAiOptions(languageCode: null, detail: AskAiDetail.detailed);
    }
    if (!context.mounted) return null;
    if (current.languageCode != null) return current;
    final language = await _chooseResponseLanguage(
      context, title: 'Ask AI · ${target.label}', confirmLabel: 'Ask AI',
    );
    if (language == null) return null;
    try {
      final prefs = await SharedPreferences.getInstance();
      await _saveLanguage(prefs, language);
    } catch (_) {
      // The current request can still use the selected language.
    }
    return AskAiOptions(languageCode: language, detail: current.detail);
  }

}

class AskAiSettingsPage extends StatefulWidget {
  const AskAiSettingsPage({
    super.key,
    this.initialTab = AskAiTarget.bible,
  });

  final AskAiTarget initialTab;

  @override
  State<AskAiSettingsPage> createState() => _AskAiSettingsPageState();
}

class _AskAiSettingsPageState extends State<AskAiSettingsPage>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs;
  final Map<AskAiTarget, AskAiDetail> _modes = {
    for (final target in AskAiTarget.values) target: AskAiDetail.detailed,
  };
  String? _language;
  bool _loading = true;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: AskAiTarget.values.length, vsync: this, initialIndex: widget.initialTab.index);
    _load();
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      if (!mounted) return;
      _language = AskAiOptions._readLanguage(prefs);
      for (final target in AskAiTarget.values) {
        _modes[target] = AskAiOptions._readDetail(prefs, target);
      }
    } catch (_) {
      // Let the user choose defaults for this session if preferences are unreadable.
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _save() async {
    final language = _language;
    if (language == null || _saving) return;
    setState(() => _saving = true);
    try {
      final prefs = await SharedPreferences.getInstance();
      for (final entry in _modes.entries) {
        if (!await prefs.setString(AskAiOptions._detailKey(entry.key), entry.value.name)) {
          throw StateError('Could not save Ask AI response detail');
        }
      }
      await AskAiOptions._saveLanguage(prefs, language);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Ask AI settings saved')),
      );
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Could not save Ask AI settings. Try again.')));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final type = theme.textTheme;
    return Scaffold(
      backgroundColor: tokens.background,
      appBar: AppBar(
        titleSpacing: AppDimens.lg,
        title: const Text('Ask AI settings'),
        bottom: TabBar(
          controller: _tabs,
          labelColor: context.accent,
          unselectedLabelColor: tokens.onSurfaceMuted,
          indicatorColor: context.accent,
          tabs: [
            for (final target in AskAiTarget.values)
              Tab(text: target.label, icon: Icon(target.icon, size: 18)),
          ],
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : MaxWidthBox(
              maxWidth: 840,
              child: TabBarView(
                controller: _tabs,
                children: [
                  for (final target in AskAiTarget.values)
                    ListView(
                      key: ValueKey('ask-ai-options-${target.name}'),
                      padding: const EdgeInsets.all(AppDimens.lg),
                      children: [
                        Text('Response language', style: type.titleMedium),
                        const SizedBox(height: AppDimens.xs),
                        Text('Shared across Verse, Videos, and Moments.',
                            style: type.bodyMedium?.copyWith(color: tokens.onSurfaceMuted)),
                        const SizedBox(height: AppDimens.md),
                        OutlinedButton.icon(
                          icon: const Icon(Icons.language),
                          label: Text(_language == AskAiOptions.sourceLanguage
                              ? 'Match the source'
                              : AskAiOptions._languageLabel(_language) ?? 'Choose a language'),
                          onPressed: _saving ? null : () async {
                            final code = await AskAiOptions._chooseResponseLanguage(
                              context,
                              title: 'Response language',
                              confirmLabel: 'Use language',
                              current: _language,
                            );
                            if (mounted && code != null) setState(() => _language = code);
                          },
                        ),
                        const SizedBox(height: AppDimens.lg),
                        Text('Response detail', style: type.titleMedium),
                        const SizedBox(height: AppDimens.xs),
                        Wrap(
                          spacing: AppDimens.sm,
                          runSpacing: AppDimens.xs,
                          children: [
                            for (final detail in AskAiDetail.values)
                              _AskAiChoiceChip(
                                chipKey: ValueKey('ask-ai-${target.name}-${detail.name}'),
                                label: detail.label,
                                selected: detail == _modes[target],
                                onSelected: _saving
                                    ? null
                                    : () => setState(() => _modes[target] = detail),
                              ),
                          ],
                        ),
                        const SizedBox(height: AppDimens.sm),
                        Text(
                          _modes[target] == AskAiDetail.quickSummary
                              ? 'A brief answer in a few points.'
                              : 'A fuller explanation with context and references.',
                          style: type.bodyMedium?.copyWith(color: tokens.onSurfaceMuted),
                        ),
                      ],
                    ),
                ],
              ),
            ),
      bottomNavigationBar: _loading ? null : SafeArea(
        minimum: const EdgeInsets.all(AppDimens.lg),
        child: MaxWidthBox(
          maxWidth: 840,
          heightFactor: 1,
          child: SizedBox(width: double.infinity, child: FilledButton(
            style: FilledButton.styleFrom(
              minimumSize: const Size(0, AppDimens.minTouchTarget),
              backgroundColor: context.primary,
              foregroundColor: scheme.onPrimary,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppDimens.radiusMd)),
            ),
            onPressed: _language == null || _saving ? null : _save,
            child: const Text('Save settings'),
          )),
        ),
      ),
    );
  }
}

// Same single-selection treatment on the settings page and in the popup.
class _AskAiChoiceChip extends StatelessWidget {
  const _AskAiChoiceChip({
    this.chipKey,
    required this.label,
    required this.selected,
    required this.onSelected,
  });

  final Key? chipKey;
  final String label;
  final bool selected;
  final VoidCallback? onSelected;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final tokens = context.tokens;
    return FilterChip(
      key: chipKey,
      label: Text(label),
      labelStyle: theme.textTheme.bodyMedium?.copyWith(
        color: selected ? scheme.onPrimary : tokens.onSurface,
      ),
      selected: selected,
      showCheckmark: true,
      checkmarkColor: scheme.onPrimary,
      selectedColor: scheme.primary,
      backgroundColor: tokens.surfaceVariant,
      side: BorderSide(color: selected ? scheme.primary : tokens.surfaceBorder),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppDimens.radiusPill),
      ),
      onSelected: onSelected == null ? null : (_) => onSelected!(),
    );
  }
}

class _ReadingLanguageDialog extends StatefulWidget {
  const _ReadingLanguageDialog({
    required this.history,
    this.title = 'Read video',
    this.explanation = 'Choose the language you want to read in.',
    this.confirmLabel = 'Read',
    this.allowSource = false,
    this.initialSelection,
    this.articleHistory,
  });

  final List<String> history;
  final String title;
  final String explanation;
  final String confirmLabel;
  final bool allowSource;
  final String? initialSelection;
  final List<String>? articleHistory;

  @override
  State<_ReadingLanguageDialog> createState() => _ReadingLanguageDialogState();
}

class _ReadingLanguageDialogState extends State<_ReadingLanguageDialog> {
  late String? _breakdownLanguage = widget.initialSelection;
  late String? _articleLanguage = widget.articleHistory?.firstOrNull;
  bool _article = false;
  bool _showLanguages = false;
  String _query = '';

  String? get _selected => _article ? _articleLanguage : _breakdownLanguage;

  void _selectLanguage(String? language) {
    setState(() {
      if (_article) {
        _articleLanguage = language;
      } else {
        _breakdownLanguage = language;
      }
      if (widget.articleHistory != null) {
        _showLanguages = false;
        _query = '';
      }
    });
  }

  void _chooseApproach(bool article) {
    if (_article == article) return;
    setState(() {
      _article = article;
      _showLanguages = false;
      _query = '';
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final video = widget.articleHistory != null;
    final allowSource = widget.allowSource && !_article;
    final history = _article ? widget.articleHistory! : widget.history;
    final needle = _query.trim().toLowerCase();
    final recentNames = history.map((name) => name.toLowerCase()).toSet();
    final catalog = {for (final language in readingLanguages) language.name.toLowerCase(): language};
    final list = [
      for (final name in history)
        catalog[name.toLowerCase()] ?? (name: name, nativeName: ''),
      for (final language in readingLanguages)
        if (!recentNames.contains(language.name.toLowerCase())) language,
    ];
    final matches = list.where((language) =>
      language.name.toLowerCase().contains(needle) ||
      language.nativeName.toLowerCase().contains(needle)).toList();
    final custom = normalizeReadingLanguage(_query);
    final showCustom = custom != null && !list.any((language) =>
      language.name.toLowerCase() == needle ||
      (language.nativeName.isNotEmpty && language.nativeName.toLowerCase() == needle));
    return GlassDialogFrame(
      child: SingleChildScrollView(
        padding: video ? EdgeInsets.zero : const EdgeInsets.all(AppDimens.lg),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (video)
              GlassDialogHeader(
                title: widget.title,
                subtitle: widget.explanation,
                icon: Icons.auto_awesome_rounded,
                iconColor: theme.colorScheme.primary,
                badgeColor: theme.colorScheme.primary.withValues(alpha: 0.14),
                subtitleMaxLines: 2,
              )
            else ...[
              Text(widget.title, style: theme.textTheme.titleLarge),
              const SizedBox(height: AppDimens.xs),
              Text(widget.explanation),
              const SizedBox(height: AppDimens.md),
            ],
            Padding(
              padding: video
                  ? const EdgeInsets.fromLTRB(20, 0, 20, 20)
                  : EdgeInsets.zero,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (video) ...[
                    Wrap(
                      spacing: AppDimens.sm,
                      runSpacing: AppDimens.xs,
                      children: [
                        for (final article in [true, false])
                          _AskAiChoiceChip(
                            label: article ? 'Read as an article' : 'Break it down for me',
                            selected: _article == article,
                            onSelected: () => _chooseApproach(article),
                          ),
                      ],
                    ),
                    const SizedBox(height: AppDimens.lg),
                    Text('Response language', style: theme.textTheme.labelLarge),
                    const SizedBox(height: AppDimens.xs),
                    Material(
                      color: tokens.surfaceVariant,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(AppDimens.radiusMd),
                        side: BorderSide(color: tokens.surfaceBorder),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: InkWell(
                        key: const ValueKey('video-ai-language-dropdown'),
                        onTap: () => setState(() {
                          _showLanguages = !_showLanguages;
                          _query = '';
                        }),
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(
                            minHeight: AppDimens.minTouchTarget,
                          ),
                          child: Padding(
                            padding: const EdgeInsets.all(AppDimens.md),
                            child: Row(
                              children: [
                                Icon(Icons.language_rounded, color: context.accent, size: 18),
                                const SizedBox(width: AppDimens.sm),
                                Expanded(
                                  child: Text(
                                    _selected == AskAiOptions.sourceLanguage
                                        ? 'Match the source'
                                        : _selected ?? 'Choose a language',
                                    style: theme.textTheme.bodyMedium,
                                  ),
                                ),
                                const SizedBox(width: AppDimens.xs),
                                Icon(
                                  _showLanguages
                                      ? Icons.keyboard_arrow_up_rounded
                                      : Icons.keyboard_arrow_down_rounded,
                                  color: tokens.onSurfaceMuted,
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                    if (_showLanguages) const SizedBox(height: AppDimens.sm),
                  ],
                  if (!video || _showLanguages) ...[
                    TextField(
                      key: ValueKey(_article ? 'read-language-search' : 'ask-language-search'),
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
                      onChanged: (value) => setState(() => _query = value),
                    ),
                    const SizedBox(height: AppDimens.sm),
                    SizedBox(
                      height: 192,
                      child: Material(
                        type: MaterialType.transparency,
                        child: ListView(
                          primary: false,
                          children: [
                            if (needle.isEmpty && history.isNotEmpty)
                              const Padding(
                                padding: EdgeInsets.symmetric(vertical: AppDimens.xs),
                                child: Text('Recent languages'),
                              ),
                            if (allowSource && needle.isEmpty)
                              ListTile(
                                title: const Text('Match the source'),
                                selected: _selected == AskAiOptions.sourceLanguage,
                                onTap: () => _selectLanguage(AskAiOptions.sourceLanguage),
                              ),
                            for (final language in matches)
                              ListTile(
                                key: ValueKey('read-language-${language.name}'),
                                dense: true,
                                title: Text(language.name),
                                subtitle: language.nativeName.isEmpty ? null : Text(language.nativeName),
                                selected: _selected == language.name,
                                trailing: _selected == language.name ? const Icon(Icons.check) : null,
                                onTap: () => _selectLanguage(language.name),
                              ),
                            if (showCustom)
                              ListTile(
                                title: Text('Use “$custom”'),
                                onTap: () => _selectLanguage(custom),
                              )
                            else if (matches.isEmpty)
                              const ListTile(title: Text('No matching languages')),
                          ],
                        ),
                      ),
                    ),
                  ],
                  const SizedBox(height: AppDimens.md),
                  Wrap(
                    alignment: WrapAlignment.end,
                    spacing: AppDimens.sm,
                    runSpacing: AppDimens.xs,
                    children: [
                      TextButton(
                        onPressed: () => Navigator.of(context).pop(),
                        child: const Text('Cancel'),
                      ),
                      FilledButton(
                        onPressed: _selected == null
                            ? null
                            : () => Navigator.of(context).pop<_LanguageSelection>(
                                  (language: _selected!, article: _article),
                                ),
                        child: Text(widget.confirmLabel),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
