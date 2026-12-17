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

class AskAiOptions {
  const AskAiOptions({required this.languageCode, required this.detail});

  static const path = '/profile/ask-ai';
  static const _languageKey = 'ask_ai_language_v1';
  static const sourceLanguage = 'source';
  static String _detailKey(AskAiTarget target) => 'ask_ai_detail_v1_${target.name}';

  final String? languageCode;
  final AskAiDetail detail;
  String? get responseLanguage => languageCode == sourceLanguage || languageCode == null
      ? null
      : LanguageMeta.supportedLanguages[languageCode]?.englishName;

  static String? _readLanguage(SharedPreferences prefs) {
    final stored = prefs.getString(_languageKey);
    return stored == sourceLanguage ||
            (stored != 'all' && LanguageMeta.supportedLanguages.containsKey(stored))
        ? stored
        : null;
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

  static Future<String?> chooseReadingLanguage(BuildContext context) async {
    SharedPreferences? prefs;
    var history = <String>[];
    try {
      prefs = await SharedPreferences.getInstance();
      history = readingLanguageHistory(prefs.getStringList(_readingLanguagesKey) ?? []);
    } catch (_) {
      // Storage is optional; users can still pick a language.
    }
    if (!context.mounted) return null;
    final language = await showDialog<String>(
      context: context,
      builder: (_) => _ReadingLanguageDialog(history: history),
    );
    if (language == null) return null;
    try {
      await prefs?.setStringList(_readingLanguagesKey, readingLanguageHistory([language, ...history]));
    } catch (_) {
      // Do not block Read if this device cannot save recent languages.
    }
    return language;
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
    final language = await showDialog<String>(
      context: context,
      builder: (_) => _AskAiLanguageDialog(target: target),
    );
    if (language == null) return null;
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_languageKey, language);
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
      if (!await prefs.setString(AskAiOptions._languageKey, language)) {
        throw StateError('Could not save Ask AI response language');
      }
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
                        _ResponseLanguageField(
                          language: _language,
                          onChanged: _saving ? null : (value) => setState(() => _language = value),
                        ),
                        const SizedBox(height: AppDimens.lg),
                        Text('Response detail', style: type.titleMedium),
                        const SizedBox(height: AppDimens.xs),
                        Wrap(
                          spacing: AppDimens.sm,
                          runSpacing: AppDimens.xs,
                          children: [
                            for (final detail in AskAiDetail.values)
                              FilterChip(
                                key: ValueKey('ask-ai-${target.name}-${detail.name}'),
                                selected: detail == _modes[target],
                                showCheckmark: true,
                                checkmarkColor: scheme.onPrimary,
                                selectedColor: scheme.primary,
                                backgroundColor: tokens.surfaceVariant,
                                side: BorderSide(color: detail == _modes[target] ? scheme.primary : tokens.surfaceBorder),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppDimens.radiusPill)),
                                label: Text(detail.label, style: type.bodyMedium?.copyWith(
                                  color: detail == _modes[target] ? scheme.onPrimary : tokens.onSurface,
                                )),
                                onSelected: _saving ? null : (_) => setState(() => _modes[target] = detail),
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

class _AskAiLanguageDialog extends StatefulWidget {
  const _AskAiLanguageDialog({required this.target});
  final AskAiTarget target;

  @override
  State<_AskAiLanguageDialog> createState() => _AskAiLanguageDialogState();
}

class _AskAiLanguageDialogState extends State<_AskAiLanguageDialog> {
  String? _language;

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final type = Theme.of(context).textTheme;
    return GlassDialogFrame(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(AppDimens.lg),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Ask AI · ${widget.target.label}', style: type.titleLarge),
            const SizedBox(height: AppDimens.xs),
            Text('Choose the language you want AI to reply in.',
                style: type.bodyMedium?.copyWith(color: tokens.onSurfaceMuted)),
            const SizedBox(height: AppDimens.lg),
            _ResponseLanguageField(
              language: _language,
              onChanged: (value) => setState(() => _language = value),
            ),
            const SizedBox(height: AppDimens.lg),
            FilledButton(
              onPressed: _language == null ? null : () => Navigator.of(context).pop(_language),
              child: const Text('Ask AI'),
            ),
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('Cancel'),
            ),
          ],
        ),
      ),
    );
  }
}

class _ResponseLanguageField extends StatelessWidget {
  const _ResponseLanguageField({required this.language, required this.onChanged});

  final String? language;
  final ValueChanged<String?>? onChanged;

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final outline = OutlineInputBorder(
      borderSide: BorderSide(color: tokens.surfaceBorder),
      borderRadius: BorderRadius.circular(AppDimens.radiusMd),
    );
    return DropdownButtonFormField<String>(
      key: ValueKey(language),
      initialValue: language,
      isExpanded: true,
      decoration: InputDecoration(
        labelText: 'Response language',
        filled: true,
        fillColor: tokens.surfaceVariant,
        border: outline,
        enabledBorder: outline,
      ),
      items: [
        const DropdownMenuItem(value: AskAiOptions.sourceLanguage, child: Text('Match the source')),
        for (final entry in LanguageMeta.supportedLanguages.entries)
          if (entry.key != 'all')
            DropdownMenuItem(
              value: entry.key,
              child: Text(entry.value.displayName, maxLines: 1, overflow: TextOverflow.ellipsis),
            ),
      ],
      onChanged: onChanged,
    );
  }
}

class _ReadingLanguageDialog extends StatefulWidget {
  const _ReadingLanguageDialog({required this.history});

  final List<String> history;

  @override
  State<_ReadingLanguageDialog> createState() => _ReadingLanguageDialogState();
}

class _ReadingLanguageDialogState extends State<_ReadingLanguageDialog> {
  late String? _selected = widget.history.firstOrNull;
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final needle = _query.trim().toLowerCase();
    final recentNames = widget.history.map((name) => name.toLowerCase()).toSet();
    final catalog = {for (final language in readingLanguages) language.name.toLowerCase(): language};
    final list = [
      for (final name in widget.history)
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
        padding: const EdgeInsets.all(AppDimens.lg),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Read video', style: Theme.of(context).textTheme.titleLarge),
            const SizedBox(height: AppDimens.xs),
            const Text('Choose the language you want to read in.'),
            const SizedBox(height: AppDimens.md),
            TextField(
              key: const ValueKey('read-language-search'),
              maxLength: 60,
              decoration: const InputDecoration(
                labelText: 'Search or type a language',
                prefixIcon: Icon(Icons.search),
                counterText: '',
              ),
              onChanged: (value) => setState(() => _query = value),
            ),
            const SizedBox(height: AppDimens.sm),
            SizedBox(
              height: 192,
              child: ListView(
                primary: false,
                children: [
                  if (needle.isEmpty && widget.history.isNotEmpty)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: AppDimens.xs),
                      child: Text('Recent languages'),
                    ),
                  for (final language in matches)
                    ListTile(
                      key: ValueKey('read-language-${language.name}'),
                      dense: true,
                      title: Text(language.name),
                      subtitle: language.nativeName.isEmpty ? null : Text(language.nativeName),
                      selected: _selected == language.name,
                      trailing: _selected == language.name ? const Icon(Icons.check) : null,
                      onTap: () => setState(() => _selected = language.name),
                    ),
                  if (showCustom)
                    ListTile(
                      title: Text('Use “$custom”'),
                      onTap: () => setState(() => _selected = custom),
                    )
                  else if (matches.isEmpty)
                    const ListTile(title: Text('No matching languages')),
                ],
              ),
            ),
            const SizedBox(height: AppDimens.sm),
            FilledButton(
              onPressed: _selected == null ? null : () => Navigator.of(context).pop(_selected),
              child: Text(_selected == null ? 'Read' : 'Read in $_selected'),
            ),
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('Cancel'),
            ),
          ],
        ),
      ),
    );
  }
}
