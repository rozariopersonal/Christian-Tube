import 'package:flutter/material.dart';

import '../../../core/layout/adaptive_sheet_frame.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/language_meta.dart';
import '../models/audio_catalog_models.dart';

/// Canonical 66 Bible books grouped by Old & New Testament for tap-only
/// scripture book filtering.
const List<String> kOldTestamentBooks = [
  'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua',
  'Judges', 'Ruth', '1 Samuel', '2 Samuel', '1 Kings', '2 Kings',
  '1 Chronicles', '2 Chronicles', 'Ezra', 'Nehemiah', 'Esther', 'Job',
  'Psalms', 'Proverbs', 'Ecclesiastes', 'Song of Solomon', 'Isaiah',
  'Jeremiah', 'Lamentations', 'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos',
  'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai',
  'Zechariah', 'Malachi',
];

const List<String> kNewTestamentBooks = [
  'Matthew', 'Mark', 'Luke', 'John', 'Acts', 'Romans', '1 Corinthians',
  '2 Corinthians', 'Galatians', 'Ephesians', 'Philippians', 'Colossians',
  '1 Thessalonians', '2 Thessalonians', '1 Timothy', '2 Timothy', 'Titus',
  'Philemon', 'Hebrews', 'James', '1 Peter', '2 Peter', '1 John', '2 John',
  '3 John', 'Jude', 'Revelation',
];

/// Opens the Tap-Only Filter Sheet (adaptive `640dp` centered modal on
/// `medium`/`expanded`, scrollable bottom sheet on `compact`).
///
/// Strictly contains **zero text inputs** — only 3 tap-only chip sections:
/// **Language**, **Topic**, and **Bible Book**, with live result count on
/// `"Show N results"` and a `Reset` button.
Future<AudioFilterDraft?> showAudioFilterSheet(
  BuildContext context, {
  required AudioFilterDraft initialDraft,
  required List<String> availableLanguages,
  required List<String> availableTopics,
  required int Function(AudioFilterDraft draft) countBuilder,
}) async {
  final screenClass = ScreenClass.of(context);
  final sheetContent = AudioFilterSheet(
    initialDraft: initialDraft,
    availableLanguages: availableLanguages,
    availableTopics: availableTopics,
    countBuilder: countBuilder,
  );

  if (screenClass != ScreenClass.compact) {
    return showDialog<AudioFilterDraft>(
      context: context,
      builder: (dialogCtx) => Dialog(
        backgroundColor: dialogCtx.tokens.surface,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        child: ConstrainedBox(
          constraints: BoxConstraints(
            maxWidth: 640,
            maxHeight: MediaQuery.sizeOf(dialogCtx).height * 0.88,
          ),
          child: sheetContent,
        ),
      ),
    );
  }

  return showModalBottomSheet<AudioFilterDraft>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Theme.of(context).colorScheme.surface.withValues(alpha: 0),
    builder: (_) => AdaptiveSheetFrame(
      maxWidth: 640,
      maxHeightFactor: 0.9,
      child: sheetContent,
    ),
  );
}

/// Tap-Only Filter Sheet widget (usable in modal or directly in widget tests).
class AudioFilterSheet extends StatefulWidget {
  final AudioFilterDraft initialDraft;
  final List<String> availableLanguages;
  final List<String> availableTopics;
  final int Function(AudioFilterDraft draft) countBuilder;

  const AudioFilterSheet({
    super.key,
    required this.initialDraft,
    required this.availableLanguages,
    required this.availableTopics,
    required this.countBuilder,
  });

  @override
  State<AudioFilterSheet> createState() => _AudioFilterSheetState();
}

class _AudioFilterSheetState extends State<AudioFilterSheet> {
  late AudioFilterDraft _draft;
  bool _showNewTestament = false;

  @override
  void initState() {
    super.initState();
    _draft = widget.initialDraft;
    if (_draft.scriptureBook != null &&
        kNewTestamentBooks.contains(_draft.scriptureBook)) {
      _showNewTestament = true;
    }
  }

  void _toggleLanguage(String code) {
    final next = Set<String>.from(_draft.languages);
    if (!next.remove(code)) {
      next.add(code);
    }
    setState(() => _draft = _draft.copyWith(languages: next));
  }

  void _toggleTopic(String topic) {
    final next = Set<String>.from(_draft.topics);
    if (!next.remove(topic)) {
      next.add(topic);
    }
    setState(() => _draft = _draft.copyWith(topics: next));
  }

  void _toggleBook(String book) {
    final isSelected = _draft.scriptureBook == book;
    setState(() {
      _draft = isSelected
          ? _draft.copyWith(clearScriptureBook: true)
          : _draft.copyWith(scriptureBook: book);
    });
  }

  void _reset() {
    setState(() => _draft = const AudioFilterDraft());
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final resultCount = widget.countBuilder(_draft);
    final languages = widget.availableLanguages.isNotEmpty
        ? widget.availableLanguages
        : const ['en', 'ta', 'hi', 'te', 'ml'];
    final books = _showNewTestament ? kNewTestamentBooks : kOldTestamentBooks;

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 12, 12, 8),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  'Filter Audio',
                  style: theme.textTheme.titleLarge?.copyWith(
                    color: tokens.onSurface,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
              TextButton(
                onPressed: _draft.isEmpty ? null : _reset,
                child: const Text('Reset'),
              ),
            ],
          ),
        ),
        Divider(height: 1, color: tokens.surfaceBorder),
        Flexible(
          child: ListView(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
            shrinkWrap: true,
            children: [
              // 1. Language
              const _SectionTitle(title: 'Language'),
              const SizedBox(height: 10),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: languages.map((code) {
                  final selected = _draft.languages.contains(code);
                  final meta = LanguageMeta.fromCode(code);
                  return FilterChip(
                    label: Text(meta.englishName),
                    selected: selected,
                    onSelected: (_) => _toggleLanguage(code),
                  );
                }).toList(growable: false),
              ),
              const SizedBox(height: 20),

              // 2. Topic
              if (widget.availableTopics.isNotEmpty) ...[
                const _SectionTitle(title: 'Topic'),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: widget.availableTopics.map((topic) {
                    final selected = _draft.topics.contains(topic);
                    return FilterChip(
                      label: Text(topic),
                      selected: selected,
                      onSelected: (_) => _toggleTopic(topic),
                    );
                  }).toList(growable: false),
                ),
                const SizedBox(height: 20),
              ],

              // 3. Bible Book (OT / NT tap-only chips)
              const _SectionTitle(title: 'Bible Book'),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  ChoiceChip(
                    label: const Text('Old Testament'),
                    selected: !_showNewTestament,
                    onSelected: (_) => setState(() => _showNewTestament = false),
                  ),
                  ChoiceChip(
                    label: const Text('New Testament'),
                    selected: _showNewTestament,
                    onSelected: (_) => setState(() => _showNewTestament = true),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: books.map((book) {
                  final selected = _draft.scriptureBook == book;
                  return ChoiceChip(
                    label: Text(book),
                    selected: selected,
                    onSelected: (_) => _toggleBook(book),
                  );
                }).toList(growable: false),
              ),
            ],
          ),
        ),
        Divider(height: 1, color: tokens.surfaceBorder),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 16),
          child: SizedBox(
            height: 48,
            child: FilledButton(
              onPressed: () => Navigator.of(context).pop(_draft),
              child: Text(
                'Show $resultCount ${resultCount == 1 ? 'result' : 'results'}',
                style: const TextStyle(fontWeight: FontWeight.w700),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _SectionTitle extends StatelessWidget {
  final String title;

  const _SectionTitle({required this.title});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    return Text(
      title,
      style: theme.textTheme.titleSmall?.copyWith(
        color: tokens.onSurface,
        fontWeight: FontWeight.w700,
      ),
    );
  }
}
