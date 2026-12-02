import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/ime_back_scope.dart';
import '../models/audio_catalog_models.dart';
import '../models/audio_series.dart';
import '../services/audio_catalog_service.dart';
import '../widgets/audio_artwork.dart';
import '../widgets/audio_filter_sheet.dart';
import '../widgets/audio_search_bar.dart';
import '../widgets/audio_track_list_tile.dart';

enum AudioSearchTab { all, series, tracks, channels }

/// YT Music Audio Search screen (`/audio/search`).
///
/// Wrapped in [ImeBackScope] so the first back gesture dismisses the keyboard
/// before popping. Supports 300ms debounced search (including scripture
/// queries like `"Romans 8"`), recent queries, type tabs (`All | Series |
/// Tracks | Channels`), and the Tap-Only Filter Sheet.
class AudioSearchScreen extends StatefulWidget {
  final String? initialQuery;
  final AudioCatalogService? catalogService;

  const AudioSearchScreen({
    super.key,
    this.initialQuery,
    this.catalogService,
  });

  @override
  State<AudioSearchScreen> createState() => _AudioSearchScreenState();
}

class _AudioSearchScreenState extends State<AudioSearchScreen> {
  static const String _recentKey = 'audio_recent_search_queries_v2';
  static const int _maxRecent = 20;

  late final AudioCatalogService _catalogService;
  final TextEditingController _queryController = TextEditingController();
  Timer? _debounce;
  int _requestGeneration = 0;

  AudioSearchTab _tab = AudioSearchTab.all;
  AudioFilterDraft _filter = const AudioFilterDraft();
  List<String> _recentQueries = const [];
  AudioSearchResult? _result;
  bool _isLoading = false;

  @override
  void initState() {
    super.initState();
    _catalogService = widget.catalogService ?? AudioCatalogService();
    _loadRecentQueries();
    if (widget.initialQuery != null && widget.initialQuery!.trim().isNotEmpty) {
      _queryController.text = widget.initialQuery!.trim();
      _executeSearch(_queryController.text);
    }
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _queryController.dispose();
    super.dispose();
  }

  Future<void> _loadRecentQueries() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final saved = prefs.getStringList(_recentKey) ?? const [];
      if (mounted) {
        setState(() => _recentQueries = saved);
      }
    } catch (_) {}
  }

  Future<void> _recordRecentQuery(String query) async {
    final clean = query.trim();
    if (clean.isEmpty) return;
    final updated = [
      clean,
      ..._recentQueries.where((q) => q.toLowerCase() != clean.toLowerCase()),
    ].take(_maxRecent).toList(growable: false);
    if (mounted) {
      setState(() => _recentQueries = updated);
    }
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setStringList(_recentKey, updated);
    } catch (_) {}
  }

  Future<void> _removeRecentQuery(String query) async {
    final updated =
        _recentQueries.where((q) => q != query).toList(growable: false);
    setState(() => _recentQueries = updated);
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setStringList(_recentKey, updated);
    } catch (_) {}
  }

  void _onQueryChanged(String value) {
    _debounce?.cancel();
    final trimmed = value.trim();
    if (trimmed.isEmpty) {
      setState(() {
        _result = null;
        _isLoading = false;
      });
      return;
    }
    _debounce = Timer(const Duration(milliseconds: 300), () {
      _executeSearch(trimmed);
    });
  }

  Future<void> _executeSearch(String query, {bool saveRecent = false}) async {
    final clean = query.trim();
    if (clean.isEmpty) return;
    final gen = ++_requestGeneration;
    if (saveRecent) {
      _recordRecentQuery(clean);
    }
    setState(() => _isLoading = true);
    try {
      final res = await _catalogService.search(
        clean,
        filter: _filter.isEmpty ? null : _filter,
      );
      if (!mounted || gen != _requestGeneration) return;
      setState(() {
        _result = res;
        _isLoading = false;
      });
    } catch (_) {
      if (!mounted || gen != _requestGeneration) return;
      setState(() {
        _result = AudioSearchResult(query: clean);
        _isLoading = false;
      });
    }
  }

  Future<void> _openFilterSheet() async {
    final applied = await showAudioFilterSheet(
      context,
      initialDraft: _filter,
      availableLanguages: const ['en', 'ta', 'hi', 'te', 'ml'],
      availableTopics: const [
        'Bible Survey',
        'Discipleship',
        'Foundations',
        'Christian Living',
        'Songs',
        'Conferences',
      ],
      countBuilder: (_) =>
          (_result?.series.length ?? 0) + (_result?.tracks.length ?? 0),
    );
    if (applied != null) {
      setState(() => _filter = applied);
      if (_queryController.text.trim().isNotEmpty) {
        _executeSearch(_queryController.text.trim());
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    return ImeBackScope(
      child: Scaffold(
        backgroundColor: tokens.background,
        body: SafeArea(
          bottom: false,
          child: MaxWidthBox(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // Search header (zero manual back arrow)
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 8, 8),
                  child: Row(
                    children: [
                      Expanded(
                        child: AudioSearchBar(
                          controller: _queryController,
                          autofocus: true,
                          hintText: 'Search sermons, songs, Romans 8...',
                          onChanged: _onQueryChanged,
                          onSubmitted: (q) =>
                              _executeSearch(q, saveRecent: true),
                          onClear: () {
                            _debounce?.cancel();
                            setState(() {
                              _result = null;
                              _isLoading = false;
                            });
                          },
                        ),
                      ),
                      const SizedBox(width: 4),
                      IconButton(
                        tooltip: 'Filter results',
                        constraints: const BoxConstraints(
                          minWidth: 48,
                          minHeight: 48,
                        ),
                        icon: Icon(
                          Icons.tune_rounded,
                          color: _filter.isEmpty
                              ? tokens.onSurface
                              : theme.colorScheme.primary,
                        ),
                        onPressed: _openFilterSheet,
                      ),
                    ],
                  ),
                ),

                // Type tabs: All | Series | Tracks | Channels
                SizedBox(
                  height: 44,
                  child: ListView(
                    scrollDirection: Axis.horizontal,
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    children: [
                      for (final tab in AudioSearchTab.values)
                        Padding(
                          padding: const EdgeInsets.only(right: 8),
                          child: ChoiceChip(
                            label: Text(_tabLabel(tab)),
                            selected: _tab == tab,
                            showCheckmark: false,
                            onSelected: (_) => setState(() => _tab = tab),
                          ),
                        ),
                    ],
                  ),
                ),
                const SizedBox(height: 6),

                Expanded(
                  child: _buildBody(context),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildBody(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    if (_isLoading) {
      return const Center(child: CircularProgressIndicator());
    }

    if (_queryController.text.trim().isEmpty || _result == null) {
      if (_recentQueries.isEmpty) {
        return Center(
          child: Padding(
            padding: const EdgeInsets.all(32),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  Icons.search_rounded,
                  size: 48,
                  color: tokens.onSurfaceDisabled,
                ),
                const SizedBox(height: 12),
                Text(
                  'Search by title, topic, or scripture',
                  textAlign: TextAlign.center,
                  style: theme.textTheme.titleSmall?.copyWith(
                    color: tokens.onSurface,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  'Try "Romans 8", "Discipleship", or a channel name.',
                  textAlign: TextAlign.center,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: tokens.onSurfaceMuted,
                    fontSize: 13.5,
                  ),
                ),
              ],
            ),
          ),
        );
      }

      return ListView(
        padding: const EdgeInsets.only(bottom: 100),
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
            child: Text(
              'Recent searches',
              style: theme.textTheme.titleSmall?.copyWith(
                color: tokens.onSurfaceMuted,
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
          for (final q in _recentQueries)
            ListTile(
              minTileHeight: 48,
              leading: Icon(Icons.history_rounded, color: tokens.onSurfaceMuted),
              title: Text(
                q,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: tokens.onSurface,
                  fontSize: 14.5,
                ),
              ),
              trailing: IconButton(
                icon: Icon(Icons.close_rounded,
                    size: 18, color: tokens.onSurfaceMuted),
                tooltip: 'Remove recent search',
                onPressed: () => _removeRecentQuery(q),
              ),
              onTap: () {
                _queryController.text = q;
                _executeSearch(q, saveRecent: true);
              },
            ),
        ],
      );
    }

    final res = _result!;
    final channels = res.series
        .where((s) => s.channelId != null && s.channelId!.isNotEmpty)
        .toList(growable: false);
    final showSeries =
        _tab == AudioSearchTab.all || _tab == AudioSearchTab.series;
    final showTracks =
        _tab == AudioSearchTab.all || _tab == AudioSearchTab.tracks;
    final showChannels =
        _tab == AudioSearchTab.all || _tab == AudioSearchTab.channels;

    final visibleSeries = showSeries
        ? (_tab == AudioSearchTab.all ? res.series.take(5).toList() : res.series)
        : const <AudioSeries>[];
    final visibleTracks = showTracks
        ? (_tab == AudioSearchTab.all ? res.tracks.take(5).toList() : res.tracks)
        : const [];
    final visibleChannels = showChannels
        ? (_tab == AudioSearchTab.all ? channels.take(5).toList() : channels)
        : const <AudioSeries>[];

    if (visibleSeries.isEmpty &&
        visibleTracks.isEmpty &&
        visibleChannels.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Text(
            'No results for "${res.query}".',
            textAlign: TextAlign.center,
            style: theme.textTheme.bodyMedium?.copyWith(
              color: tokens.onSurfaceMuted,
              fontSize: 14,
            ),
          ),
        ),
      );
    }

    return ListView(
      padding: const EdgeInsets.only(bottom: 112),
      children: [
        if (visibleTracks.isNotEmpty) ...[
          _SearchGroupHeader(title: 'Tracks (${res.totalTracks})'),
          for (var i = 0; i < visibleTracks.length; i++)
            AudioTrackListTile(
              track: visibleTracks[i],
              index: i,
              queue: res.tracks,
              showArtwork: true,
            ),
        ],
        if (visibleSeries.isNotEmpty) ...[
          _SearchGroupHeader(title: 'Series (${res.totalSeries})'),
          for (final s in visibleSeries)
            ListTile(
              minTileHeight: 64,
              contentPadding: const EdgeInsets.symmetric(horizontal: 16),
              leading: AudioArtwork(
                imageUrl: s.coverUrl ?? s.channelThumbnail,
                size: 48,
                borderRadius: 8,
              ),
              title: Text(
                s.title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: tokens.onSurface,
                  fontWeight: FontWeight.w600,
                ),
              ),
              subtitle: Text(
                [
                  if (s.channelName != null && s.channelName!.isNotEmpty)
                    s.channelName!,
                  '${s.trackCount} tracks',
                ].join(' · '),
                style: theme.textTheme.bodySmall?.copyWith(
                  color: tokens.onSurfaceMuted,
                  fontSize: 13,
                ),
              ),
              onTap: () {
                _recordRecentQuery(res.query);
                GoRouter.maybeOf(context)
                    ?.push('/audio/series/${s.id}', extra: s);
              },
            ),
        ],
        if (visibleChannels.isNotEmpty) ...[
          _SearchGroupHeader(title: 'Channels (${channels.length})'),
          for (final ch in visibleChannels)
            ListTile(
              minTileHeight: 60,
              contentPadding: const EdgeInsets.symmetric(horizontal: 16),
              leading: AudioArtwork(
                imageUrl: ch.channelThumbnail ?? ch.coverUrl,
                size: 44,
                borderRadius: 22,
                fallbackIcon: Icons.podcasts_rounded,
              ),
              title: Text(
                ch.channelName ?? ch.title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: tokens.onSurface,
                  fontWeight: FontWeight.w600,
                ),
              ),
              onTap: () {
                _recordRecentQuery(res.query);
                GoRouter.maybeOf(context)
                    ?.push('/audio/channel/${ch.channelId}');
              },
            ),
        ],
      ],
    );
  }

  static String _tabLabel(AudioSearchTab tab) {
    switch (tab) {
      case AudioSearchTab.all:
        return 'All';
      case AudioSearchTab.series:
        return 'Series';
      case AudioSearchTab.tracks:
        return 'Tracks';
      case AudioSearchTab.channels:
        return 'Channels';
    }
  }
}

class _SearchGroupHeader extends StatelessWidget {
  final String title;

  const _SearchGroupHeader({required this.title});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 6),
      child: Text(
        title,
        style: theme.textTheme.titleSmall?.copyWith(
          color: tokens.onSurface,
          fontWeight: FontWeight.w800,
        ),
      ),
    );
  }
}
