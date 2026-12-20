import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/dimens.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/services/ai_search_options.dart';
import '../../../core/services/user_preference_service.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/app_choice_chip.dart';
import '../../../shared/ui/language_meta.dart';

List<String> askAiLanguages(Iterable<String> languages) => [
      ...{
        for (final raw in languages)
          if (LanguageMeta.canonicalCode(raw) case final code
              when code.isNotEmpty && code != 'all')
            code,
      },
    ];

typedef AskAiSettingsState = ({
  List<String> languages,
  String? language,
  AskAiDetail verse,
  AskAiDetail moments,
  bool loading,
  bool saving,
  String? error,
});

class AskAiSettingsController extends ChangeNotifier {
  AskAiSettingsController(this.preferences, {this.writePreference}) {
    preferences.addListener(_languagesChanged);
    _initialize();
  }

  final UserPreferenceService preferences;
  final Future<bool> Function(String, String)? writePreference;
  bool _disposed = false;
  static Future<void>? _writes;
  AskAiSettingsState _state = (
    languages: const [],
    language: null,
    verse: AskAiDetail.detailed,
    moments: AskAiDetail.detailed,
    loading: true,
    saving: false,
    error: null,
  );
  AskAiSettingsState get state => _state;

  void _publish(AskAiSettingsState value) {
    _state = value;
    if (!_disposed) notifyListeners();
  }

  Future<void> _initialize() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      if (_disposed) return;
      final languages = askAiLanguages(preferences.preferences.languages);
      final stored = AskAiOptions.readLanguage(prefs);
      final language =
          languages.contains(stored) ? stored : languages.firstOrNull;
      _publish((
        languages: languages,
        language: language,
        verse: AskAiOptions.readDetail(prefs, AskAiTarget.bible),
        moments: AskAiOptions.readDetail(prefs, AskAiTarget.moments),
        loading: false,
        saving: false,
        error: null,
      ));
      // Legacy custom, source and disabled languages fall back to the first
      // enabled language when this settings page is opened.
      if (language != null && language != stored) {
        await selectLanguage(language, force: true);
      }
    } catch (_) {
      _publish((
        languages: askAiLanguages(preferences.preferences.languages),
        language: null,
        verse: AskAiDetail.detailed,
        moments: AskAiDetail.detailed,
        loading: false,
        saving: false,
        error: 'Could not load Ask AI settings.',
      ));
    }
  }

  void _languagesChanged() {
    if (_state.loading || _disposed) return;
    final languages = askAiLanguages(preferences.preferences.languages);
    if (listEquals(languages, _state.languages)) return;
    final language = languages.contains(_state.language)
        ? _state.language
        : languages.firstOrNull;
    _publish((
      languages: languages,
      language: language,
      verse: _state.verse,
      moments: _state.moments,
      loading: false,
      saving: _state.saving,
      error: null,
    ));
    if (language != null) _save('ask_ai_language_v1', language);
  }

  int _revision = 0;
  Future<void> _save(String key, String value) async {
    final revision = ++_revision;
    final current = _state;
    _publish((
      languages: current.languages,
      language: current.language,
      verse: current.verse,
      moments: current.moments,
      loading: false,
      saving: true,
      error: null,
    ));
    final previous = _writes;
    Future<void> persist() async {
      if (previous != null) await previous;
      final writer = writePreference;
      final success = writer != null
          ? await writer(key, value)
          : await (await SharedPreferences.getInstance()).setString(key, value);
      if (!success) throw StateError('Save failed');
    }

    final write = persist();
    final settled = write.catchError((Object _) {});
    _writes = settled;
    settled.whenComplete(() {
      if (identical(_writes, settled)) _writes = null;
    });
    String? error;
    try {
      await write;
    } catch (_) {
      error = 'Could not save Ask AI settings. Please try again.';
    }
    if (_disposed || revision != _revision) return;
    final next = _state;
    _publish((
      languages: next.languages,
      language: next.language,
      verse: next.verse,
      moments: next.moments,
      loading: false,
      saving: false,
      error: error,
    ));
    _failed = error != null ? (key, value) : null;
  }

  (String, String)? _failed;
  Future<void> retry() async {
    final failed = _failed;
    if (_state.saving) return;
    if (failed != null) {
      await _save(failed.$1, failed.$2);
    } else if (_state.error != null) {
      _publish((
        languages: _state.languages,
        language: _state.language,
        verse: _state.verse,
        moments: _state.moments,
        loading: true,
        saving: false,
        error: null
      ));
      await _initialize();
    }
  }

  Future<void> selectLanguage(String language, {bool force = false}) async {
    if (_state.saving ||
        !_state.languages.contains(language) ||
        (!force && _state.language == language)) {
      return;
    }
    _failed = null;
    final old = _state;
    _publish((
      languages: old.languages,
      language: language,
      verse: old.verse,
      moments: old.moments,
      loading: false,
      saving: false,
      error: null,
    ));
    await _save('ask_ai_language_v1', language);
  }

  Future<void> selectDetail(AskAiTarget target, AskAiDetail detail) async {
    if (_state.saving || target == AskAiTarget.video) return;
    final old = _state;
    if ((target == AskAiTarget.bible ? old.verse : old.moments) == detail) {
      return;
    }
    _failed = null;
    _publish((
      languages: old.languages,
      language: old.language,
      verse: target == AskAiTarget.bible ? detail : old.verse,
      moments: target == AskAiTarget.moments ? detail : old.moments,
      loading: false,
      saving: false,
      error: null,
    ));
    await _save(AskAiOptions.detailKey(target), detail.name);
  }

  @override
  void dispose() {
    _disposed = true;
    preferences.removeListener(_languagesChanged);
    super.dispose();
  }
}

class AskAiSettingsPage extends StatefulWidget {
  const AskAiSettingsPage(
      {super.key, this.initialTab = AskAiTarget.bible, this.preferences});
  // Legacy route parameter. Both cards are now visible together.
  final AskAiTarget initialTab;
  final UserPreferenceService? preferences;

  @override
  State<AskAiSettingsPage> createState() => _AskAiSettingsPageState();
}

class _AskAiSettingsPageState extends State<AskAiSettingsPage> {
  late final controller = AskAiSettingsController(
      widget.preferences ?? UserPreferenceService.instance);

  @override
  void initState() {
    super.initState();
    controller;
  }

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: context.tokens.background,
        appBar: AppBar(
          automaticallyImplyLeading: false,
          title: const Text('Ask AI settings'),
        ),
        body: AnimatedBuilder(
          animation: controller,
          builder: (context, _) {
            final state = controller.state;
            final type = Theme.of(context).textTheme;
            if (state.loading) {
              return const Center(child: CircularProgressIndicator());
            }
            return MaxWidthBox(
              maxWidth: 840,
              child: ListView(
                padding: const EdgeInsets.all(AppDimens.lg),
                children: [
                  Text('Response language', style: type.titleLarge),
                  const SizedBox(height: AppDimens.xs),
                  Text(
                    'Choose from your Profile languages.',
                    style: type.bodyMedium?.copyWith(
                      color: context.tokens.onSurfaceMuted,
                    ),
                  ),
                  const SizedBox(height: AppDimens.md),
                  if (state.languages.isEmpty)
                    const Text(
                      'Enable a language in Profile to choose a response language.',
                    )
                  else
                    Wrap(
                      spacing: AppDimens.sm,
                      runSpacing: AppDimens.xs,
                      children: [
                        for (final code in state.languages)
                          AppChoiceChip(
                            label: LanguageMeta.fromCode(code).englishName,
                            selected: state.language == code,
                            onSelected: state.saving || state.error != null
                                ? null
                                : (_) => controller.selectLanguage(code),
                          ),
                      ],
                    ),
                  if (state.error != null) ...[
                    Semantics(
                      liveRegion: true,
                      child: Text(
                        state.error!,
                        style: type.bodyMedium?.copyWith(
                          color: Theme.of(context).colorScheme.error,
                        ),
                      ),
                    ),
                    TextButton(
                      onPressed: controller.retry,
                      child: const Text('Retry save'),
                    ),
                  ],
                  const SizedBox(height: AppDimens.lg),
                  for (final target in [
                    AskAiTarget.bible,
                    AskAiTarget.moments,
                  ]) ...[
                    AskAiSettingsCard(
                      target: target,
                      detail: target == AskAiTarget.bible
                          ? state.verse
                          : state.moments,
                      enabled: !state.saving && state.error == null,
                      onChanged: (detail) =>
                          controller.selectDetail(target, detail),
                    ),
                    const SizedBox(height: AppDimens.md),
                  ],
                ],
              ),
            );
          },
        ),
      );
}

class AskAiSettingsCard extends StatelessWidget {
  const AskAiSettingsCard({
    super.key,
    required this.target,
    required this.detail,
    required this.enabled,
    required this.onChanged,
  });
  final AskAiTarget target;
  final AskAiDetail detail;
  final bool enabled;
  final ValueChanged<AskAiDetail> onChanged;

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final type = Theme.of(context).textTheme;
    final verse = target == AskAiTarget.bible;
    final muted = type.bodyMedium?.copyWith(color: tokens.onSurfaceMuted);
    return Container(
      padding: const EdgeInsets.all(AppDimens.lg),
      decoration: BoxDecoration(
        color: tokens.surface,
        border: Border.all(color: tokens.surfaceBorder),
        borderRadius: BorderRadius.circular(AppDimens.radiusMd),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                padding: const EdgeInsets.all(AppDimens.sm),
                decoration: BoxDecoration(
                  color: Theme.of(context).colorScheme.primaryContainer,
                  borderRadius: BorderRadius.circular(AppDimens.radiusMd),
                ),
                child: Icon(
                  target.icon,
                  color: Theme.of(context).colorScheme.onPrimaryContainer,
                ),
              ),
              const SizedBox(width: AppDimens.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(target.label, style: type.titleLarge),
                    Text(
                      verse
                          ? 'Study a Bible passage'
                          : 'Explore matched sermon moments',
                      style: muted,
                    ),
                  ],
                ),
              ),
            ],
          ),
          const Divider(height: AppDimens.xl),
          Text('Response type', style: type.labelLarge),
          Text(
            verse ? 'Bible study guide' : 'Answer from matched moments',
            style: muted,
          ),
          const SizedBox(height: AppDimens.md),
          Text('Response detail', style: type.labelLarge),
          Wrap(
            spacing: AppDimens.sm,
            runSpacing: AppDimens.xs,
            children: [
              for (final option in AskAiDetail.values)
                AppChoiceChip(
                  label: option.label,
                  selected: detail == option,
                  onSelected: enabled ? (_) => onChanged(option) : null,
                ),
            ],
          ),
          Text(
            detail == AskAiDetail.quickSummary
                ? 'A brief answer in a few points.'
                : 'A fuller explanation with context and references.',
            style: muted,
          ),
        ],
      ),
    );
  }
}
