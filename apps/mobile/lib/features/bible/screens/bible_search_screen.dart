import 'dart:async';

import 'package:flutter/material.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/services/ai_search_launcher.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/bible_version_pill.dart';
import '../../../shared/ui/pill_search_field.dart';
import '../../../shared/ui/search_layout.dart';
import '../../sermon_moments/services/search_history_service.dart';
import '../../sermon_moments/widgets/search_history_list.dart';
import '../controllers/bible_search_controller.dart';
import '../models/bible_book.dart';
import '../models/bible_reference.dart';
import '../models/bible_search_hit.dart';
import '../services/bible_passage_navigator.dart';

/// Full-screen Bible search and results view triggered on explicit submit,
/// displaying matches in the currently active Bible version with an inline
/// version switcher.
class BibleSearchScreen extends StatefulWidget {
  final String? initialQuery;
  final String? versionId;
  final String? currentBook;
  final bool popWithResult;
  final BibleSearchController? controller;

  const BibleSearchScreen({
    super.key,
    this.initialQuery,
    this.versionId,
    this.currentBook,
    this.popWithResult = false,
    this.controller,
  });

  @override
  State<BibleSearchScreen> createState() => _BibleSearchScreenState();
}

class _BibleSearchScreenState extends State<BibleSearchScreen> {
  late final BibleSearchController _controller;
  late final bool _ownsController;
  late final TextEditingController _textController;
  final FocusNode _focusNode = FocusNode();
  static const _historyScope = SearchHistoryScope.bible;
  static const _historyService = SearchHistoryService();
  Future<void> _historyTail = Future<void>.value();
  List<String> _recentQueries = const [];
  late final bool _autofocus;
  bool _editing = false;

  @override
  void initState() {
    super.initState();
    _ownsController = widget.controller == null;
    _controller = widget.controller ??
        BibleSearchController(
          versionId: widget.versionId,
          currentBook: widget.currentBook,
        );
    final seed = widget.initialQuery?.trim() ?? '';
    _textController = TextEditingController(text: seed);
    _autofocus = seed.isEmpty;
    _updateHistory(() => _historyService.load(_historyScope));
    _controller.addListener(_onStateChanged);
    if (seed.isNotEmpty) {
      Future.microtask(() {
        if (!mounted) return;
        _controller.search(seed);
      });
    }
  }

  @override
  void dispose() {
    _controller.removeListener(_onStateChanged);
    if (_ownsController) _controller.dispose();
    _focusNode.dispose();
    _textController.dispose();
    super.dispose();
  }

  void _onStateChanged() {
    if (mounted) setState(() {});
  }

  void _updateHistory(Future<List<String>> Function() operation) {
    // Serialize reads and mutations so an initial load cannot overwrite a
    // quick submit or clear. Storage must not block searching.
    _historyTail = _historyTail.then((_) async {
      try {
        final items = await operation();
        if (mounted) setState(() => _recentQueries = items);
      } catch (error) {
        debugPrint(
          'Unable to update Bible search history: ${error.runtimeType}',
        );
      }
    });
  }

  void _onQueryEdited(String _) => setState(() => _editing = true);

  void _fillQuery(String query) {
    _textController.value = TextEditingValue(
      text: query,
      selection: TextSelection.collapsed(offset: query.length),
    );
    _onQueryEdited(query);
    _focusNode.requestFocus();
  }

  void _submitSearch(String raw) {
    final query = raw.trim();
    if (query.isEmpty) return;
    if (_textController.text != query) {
      _textController.value = TextEditingValue(
        text: query,
        selection: TextSelection.collapsed(offset: query.length),
      );
    }
    _focusNode.unfocus();
    setState(() => _editing = false);
    _updateHistory(() => _historyService.add(_historyScope, query));
    unawaited(_controller.search(query));
  }

  void _clearSearch() {
    _textController.clear();
    _onQueryEdited('');
    _controller.clear();
    _focusNode.requestFocus();
  }

  void _openReference(BibleReference ref) {
    if (widget.popWithResult) {
      Navigator.of(context).pop(ref);
      return;
    }
    BiblePassageNavigator.instance.navigateTo(ref, context: context);
  }

  void _openHit(BibleSearchHit hit) {
    final chapter = hit.chapter;
    final verse = hit.verse;
    if (chapter == null || verse == null) return;
    final bookNumber = hit.bookNumber ??
        (hit.canonicalBookKey != null
            ? bibleBooks.keys.toList().indexOf(hit.canonicalBookKey!) + 1
            : 1);
    _openReference(
      BibleReference(
        bookNumber: bookNumber,
        chapter: chapter,
        verse: verse,
        versionId: _controller.state.versionId,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final state = _controller.state;
    final showResults = state.hasSearched && !_editing;

    return Scaffold(
      backgroundColor: tokens.background,
      body: SafeArea(
        bottom: false,
        child: SearchLayout(
          docked: true,
          maxWidth: kContentMaxWidth,
          keyboardVisible: MediaQuery.viewInsetsOf(context).bottom > 0,
          field: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      'Search Bible',
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(
                            fontWeight: FontWeight.bold,
                            color: tokens.onSurface,
                          ),
                    ),
                  ),
                  Flexible(
                    child: Align(
                      alignment: Alignment.centerRight,
                      child: BibleVersionPill(
                        activeVersionId: state.versionId,
                        onSelectVersion: _controller.setVersion,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              PillSearchField(
                key: const ValueKey('bible-search-field'),
                controller: _textController,
                focusNode: _focusNode,
                hintText: 'Search verses, topics, or a passage',
                inlineSubmit: true,
                autofocus: _autofocus,
                onChanged: _onQueryEdited,
                onSubmitted: _submitSearch,
                onClear: _clearSearch,
              ),
            ],
          ),
          body:
              showResults ? _buildResultsBody(context, state) : _buildHistory(),
        ),
      ),
    );
  }

  Widget? _buildHistory() {
    final prefix = _textController.text.trim();
    final matches = prefix.isEmpty
        ? _recentQueries
        : _recentQueries
            .where(
              (query) => query.toLowerCase().startsWith(prefix.toLowerCase()),
            )
            .toList();
    if (matches.isEmpty) return null;
    return SearchHistoryList(
      title: 'Recent searches',
      items: matches,
      prefix: prefix,
      onSelect: _submitSearch,
      onFill: _fillQuery,
      onRemove: (query) =>
          _updateHistory(() => _historyService.remove(_historyScope, query)),
      onClearAll: () => _updateHistory(() async {
        await _historyService.clear(_historyScope);
        return const <String>[];
      }),
    );
  }

  Widget _buildResultsBody(BuildContext context, BibleSearchState state) {
    final tokens = context.tokens;
    final theme = Theme.of(context);

    final hits = state.filteredResults;
    final directRef = state.directRef;
    final noResults = hits.isEmpty && directRef == null;

    return CustomScrollView(
      slivers: [
        if (state.isSearching)
          const SliverFillRemaining(
            hasScrollBody: false,
            child: Center(
              child: CircularProgressIndicator(
                semanticsLabel: 'Searching Bible',
              ),
            ),
          )
        else if (noResults)
          SliverFillRemaining(
            hasScrollBody: false,
            child: Center(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      Icons.search_off,
                      size: 48,
                      color: tokens.onSurfaceDisabled,
                    ),
                    const SizedBox(height: 12),
                    Text(
                      'No matching verses found for "${state.query}"',
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: tokens.onSurfaceMuted,
                      ),
                      textAlign: TextAlign.center,
                    ),
                  ],
                ),
              ),
            ),
          )
        else ...[
          if (directRef != null)
            SliverToBoxAdapter(
              child: _DirectPassageTile(
                label:
                    'Go to ${directRef.bookName} ${directRef.chapter}:${directRef.startVerse}',
                onTap: () => _openReference(
                  BibleReference(
                    bookNumber: directRef.bookNumber,
                    chapter: directRef.chapter,
                    verse: directRef.startVerse,
                    versionId: state.versionId,
                  ),
                ),
              ),
            ),
          if (hits.isNotEmpty) ...[
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: FilledButton.tonalIcon(
                    icon: const Icon(Icons.auto_awesome),
                    label: const Text('Ask AI about these verses'),
                    onPressed: () => AiSearchLauncher.launchBibleSearch(
                      context,
                      userQuery: state.query,
                      references: hits.map((hit) => hit.displayReference).toList(),
                    ),
                  ),
                ),
              ),
            ),
            if (directRef == null)
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Row(
                    children: [
                      Expanded(
                        child: Semantics(
                          liveRegion: true,
                          child: Text(
                            '${hits.length} result${hits.length == 1 ? '' : 's'} '
                            'for “${state.query}”',
                            maxLines: 3,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: tokens.onSurfaceMuted,
                            ),
                          ),
                        ),
                      ),
                      if (state.isTranslating)
                        const SizedBox(
                          width: 14,
                          height: 14,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        ),
                    ],
                  ),
                ),
              ),
            SliverPadding(
              padding: EdgeInsets.only(
                bottom: MediaQuery.paddingOf(context).bottom + 24,
              ),
              sliver: SliverList.separated(
                itemCount: hits.length,
                separatorBuilder: (_, __) => const SizedBox(height: 8),
                itemBuilder: (context, index) => _SearchResultTile(
                  hit: hits[index],
                  onTap: () => _openHit(hits[index]),
                ),
              ),
            ),
          ],
        ],
      ],
    );
  }
}

class _DirectPassageTile extends StatelessWidget {
  const _DirectPassageTile({required this.label, required this.onTap});

  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final scheme = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Material(
        color: tokens.surfaceVariant,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(color: tokens.surfaceBorder),
        ),
        clipBehavior: Clip.antiAlias,
        child: ListTile(
          onTap: onTap,
          leading: Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(
              color: scheme.primary,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(Icons.menu_book_rounded,
                color: scheme.onPrimary, size: 20),
          ),
          title: Text(label,
              style: TextStyle(
                color: tokens.onSurface,
                fontWeight: FontWeight.w700,
              )),
          subtitle: Text('Open passage directly',
              style: TextStyle(color: tokens.onSurfaceMuted)),
          trailing:
              Icon(Icons.chevron_right_rounded, color: tokens.onSurfaceMuted),
        ),
      ),
    );
  }
}

class _SearchResultTile extends StatelessWidget {
  final BibleSearchHit hit;
  final VoidCallback onTap;

  const _SearchResultTile({required this.hit, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    return Material(
      color: tokens.surface,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: tokens.surfaceBorder),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      hit.displayReference,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.labelLarge?.copyWith(
                        color: context.accent,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  if (hit.isPassage) ...[
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 2,
                      ),
                      decoration: BoxDecoration(
                        color: theme.colorScheme.primaryContainer.withValues(
                          alpha: 0.55,
                        ),
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        'Passage',
                        style: theme.textTheme.labelSmall?.copyWith(
                          color: theme.colorScheme.primary,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
              const SizedBox(height: 6),
              Text(
                hit.text,
                maxLines: 4,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: tokens.onSurface,
                  height: 1.45,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
