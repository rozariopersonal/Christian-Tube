import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../shared/ui/language_meta.dart';
import '../../shared/ui/glass_dialog_frame.dart';
import '../dimens.dart';
import '../layout/content_width.dart';
import '../theme/app_tokens.dart';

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

  static Future<String?> chooseReadingLanguage(BuildContext context) async {
    final language = await showDialog<String>(
      context: context,
      builder: (_) => const _AskAiLanguageDialog(
        target: AskAiTarget.video,
        reading: true,
      ),
    );
    return LanguageMeta.supportedLanguages[language]?.englishName;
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
  const _AskAiLanguageDialog({required this.target, this.reading = false});
  final AskAiTarget target;
  final bool reading;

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
            Text(widget.reading ? 'Read video' : 'Ask AI · ${widget.target.label}',
                style: type.titleLarge),
            const SizedBox(height: AppDimens.xs),
            Text(widget.reading
                ? 'Choose the language you want to read in.'
                : 'Choose the language you want AI to reply in.',
                style: type.bodyMedium?.copyWith(color: tokens.onSurfaceMuted)),
            const SizedBox(height: AppDimens.lg),
            _ResponseLanguageField(
              language: _language,
              allowSource: !widget.reading,
              onChanged: (value) => setState(() => _language = value),
            ),
            const SizedBox(height: AppDimens.lg),
            FilledButton(
              onPressed: _language == null ? null : () => Navigator.of(context).pop(_language),
              child: Text(widget.reading ? 'Read' : 'Ask AI'),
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
  const _ResponseLanguageField({
    required this.language,
    required this.onChanged,
    this.allowSource = true,
  });

  final bool allowSource;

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
        labelText: allowSource ? 'Response language' : 'Reading language',
        filled: true,
        fillColor: tokens.surfaceVariant,
        border: outline,
        enabledBorder: outline,
      ),
      items: [
        if (allowSource)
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
