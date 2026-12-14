import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/analytics/analytics_service.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/services/library_languages_controller.dart';
import '../../../shared/ui/app_staggered_entrance.dart';
import '../../../shared/ui/content_filter_bar.dart';
import '../../../shared/ui/language_meta.dart';
import '../../../shared/ui/language_picker_sheet.dart';
import '../controllers/songs_library_controller.dart';
import '../models/song.dart';
import '../services/songs_catalog_service.dart';
import '../services/songs_download_manager.dart';
import '../widgets/song_card.dart';

/// Unified Songbook browser: flat catalog filtered by the shared
/// [LibraryLanguagesController] via [ContentFilterBar] and searched via FTS5 /
/// full-lyric matching.
class SongsLibraryScreen extends StatefulWidget {
  final SongsCatalogService? service;
  final LibraryLanguagesController? langController;

  const SongsLibraryScreen({
    super.key,
    this.service,
    this.langController,
  });

  @override
  State<SongsLibraryScreen> createState() => _SongsLibraryScreenState();
}

class _SongsLibraryScreenState extends State<SongsLibraryScreen> {
  late final SongsLibraryController _controller;
  final TextEditingController _searchController = TextEditingController();
  final SongsDownloadManager _downloadManager = SongsDownloadManager();
  Timer? _searchDebounceTimer;

  @override
  void initState() {
    super.initState();
    _controller = SongsLibraryController(
      service: widget.service,
      langController: widget.langController,
    );
    unawaited(_downloadManager.initialize());
  }

  @override
  void dispose() {
    _searchDebounceTimer?.cancel();
    _searchController.dispose();
    _controller.dispose();
    super.dispose();
  }

  void _openSong(Song song) {
    AnalyticsService.instance.trackFeatureAction(
      'songs',
      'song_play',
      metadata: {'songId': song.id},
    );
    context.push('/song/${song.id}', extra: song);
  }

  void _openLanguageSheet() {
    final langState = _controller.languageController.state;
    final counts = _controller.languageCounts;
    final available = ['All', ...langState.availableLanguages.where((l) => l.toLowerCase() != 'all')];
    showAdaptiveBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (_) => LanguagePickerSheet(
        selectedLanguages: langState.selectedLanguages,
        availableLanguages: available,
        itemCounts: counts,
        onLanguagesSelected: _controller.languageController.selectLanguages,
        itemNoun: 'songs',
        headerTitle: 'Songbook Languages',
      ),
    );
  }

  String _subtitleLabel(int count) {
    final langState = _controller.languageController.state;
    final noun = count == 1 ? 'song' : 'songs';
    if (langState.isAllLanguages) return '$count $noun • All Languages';
    if (langState.selectedLanguages.length == 1) {
      final name = LanguageMeta.fromCode(langState.selectedLanguages.first).englishName;
      return '$count $noun • $name';
    }
    return '$count $noun • ${langState.selectedLanguages.length} Languages';
  }

  Widget _buildOfflineAction() {
    return ListenableBuilder(
      listenable: _downloadManager,
      builder: (context, _) {
        final tokens = context.tokens;
        if (_downloadManager.isDownloading) {
          return Center(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: SizedBox(
                width: 20,
                height: 20,
                child: CircularProgressIndicator(
                  strokeWidth: 2.5,
                  value: _downloadManager.downloadProgress > 0
                      ? _downloadManager.downloadProgress
                      : null,
                  color: tokens.accent,
                ),
              ),
            ),
          );
        }
        if (_downloadManager.isInstalled) {
          return IconButton(
            icon: Icon(Icons.offline_pin_rounded, color: tokens.accent),
            tooltip: 'Songs saved for offline — tap to remove',
            onPressed: () => _onRemoveOffline(context),
          );
        }
        return IconButton(
          icon: Icon(Icons.download_outlined, color: tokens.onSurfaceMuted),
          tooltip: 'Download songs for offline use',
          onPressed: () => _onDownloadOffline(context),
        );
      },
    );
  }

  Future<void> _onDownloadOffline(BuildContext context) async {
    final ok = await _downloadManager.download();
    if (!mounted) return;
    if (ok) {
      await _controller.load(forceRefresh: true);
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'Could not download songs. Check your connection and try again.',
          ),
        ),
      );
    }
  }

  Future<void> _onRemoveOffline(BuildContext context) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        backgroundColor: context.tokens.surface,
        title: Text(
          'Remove offline songs?',
          style: TextStyle(color: context.tokens.onSurface),
        ),
        content: Text(
          'Songs will stream from the internet again.',
          style: TextStyle(color: context.tokens.onSurfaceMuted),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: Text(
              'Cancel',
              style: TextStyle(color: context.tokens.onSurface),
            ),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            style: FilledButton.styleFrom(backgroundColor: context.tokens.accent),
            child: const Text('Remove'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    await _downloadManager.delete();
    await _controller.load(forceRefresh: true);
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: Listenable.merge([_controller, _controller.languageController]),
      builder: (context, _) {
        final state = _controller.state;
        final songs = _controller.searchResults;
        final tokens = context.tokens;
        final langState = _controller.languageController.state;
        final width = MediaQuery.sizeOf(context).width;
        final collapseActions = needsCollapsedActions(width);

        final availableLangs = langState.availableLanguages
            .where((l) => l.toLowerCase() != 'all')
            .toList(growable: false);
        final activeFilterCount = langState.isAllLanguages ? 0 : 1;

        return Scaffold(
          backgroundColor: tokens.background,
          appBar: AppBar(
            automaticallyImplyLeading: false,
            titleSpacing: 16,
            backgroundColor: tokens.background,
            elevation: 0,
            title: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Songbook',
                  style: TextStyle(
                    color: tokens.onSurface,
                    fontWeight: FontWeight.bold,
                    fontSize: 18,
                  ),
                ),
                if (!state.isLoading)
                  Text(
                    _subtitleLabel(songs.length),
                    style: TextStyle(
                      color: tokens.onSurfaceMuted,
                      fontSize: 13,
                    ),
                  ),
              ],
            ),
            actions: collapseActions
                ? [
                    PopupMenuButton<String>(
                      icon: Icon(Icons.more_vert, color: tokens.onSurfaceMuted),
                      tooltip: 'More',
                      onSelected: (value) {
                        if (value == 'refresh') {
                          _controller.load(forceRefresh: true);
                        } else if (value == 'offline') {
                          if (_downloadManager.isInstalled) {
                            _onRemoveOffline(context);
                          } else {
                            _onDownloadOffline(context);
                          }
                        }
                      },
                      itemBuilder: (_) => [
                        const PopupMenuItem(
                          value: 'refresh',
                          child: Text('Refresh songs'),
                        ),
                        if (!kIsWeb)
                          PopupMenuItem(
                            value: 'offline',
                            child: Text(
                              _downloadManager.isInstalled
                                  ? 'Remove offline Songbook'
                                  : 'Download offline Songbook',
                            ),
                          ),
                      ],
                    ),
                  ]
                : [
                    IconButton(
                      icon: Icon(Icons.refresh, color: tokens.onSurfaceMuted, size: 21),
                      tooltip: 'Refresh songs',
                      onPressed: () => _controller.load(forceRefresh: true),
                    ),
                    if (!kIsWeb) _buildOfflineAction(),
                  ],
          ),
          body: AppContentSwitcher(
            child: state.isLoading && state.songs.isEmpty
                ? _buildSkeletonBody(tokens)
                : RefreshIndicator(
                    key: const ValueKey('songs_loaded'),
                    onRefresh: () => _controller.load(forceRefresh: true),
                    color: tokens.accent,
                    child: Scrollbar(
                      child: CustomScrollView(
                        physics: const AlwaysScrollableScrollPhysics(
                          parent: BouncingScrollPhysics(),
                        ),
                        keyboardDismissBehavior:
                            ScrollViewKeyboardDismissBehavior.onDrag,
                        slivers: [
                          SliverToBoxAdapter(
                            child: MaxWidthBox(
                              maxWidth: 1080,
                              child: _buildSearchField(tokens),
                            ),
                          ),
                          if (availableLangs.length > 1)
                            SliverToBoxAdapter(
                              child: ContentFilterBar(
                                activeFilterCount: activeFilterCount,
                                onOpenFilters: _openLanguageSheet,
                                isAllSelected: langState.isAllLanguages,
                                onSelectAll: () =>
                                    _controller.languageController.selectLanguages({'All'}),
                                quickChips: [
                                  for (final code in availableLangs)
                                    FilterQuickChip(
                                      id: code,
                                      label: LanguageMeta.fromCode(code).englishName,
                                      selected: !langState.isAllLanguages &&
                                          langState.includes(code),
                                      onTap: () =>
                                          _controller.languageController.selectLanguages({code}),
                                    ),
                                ],
                              ),
                            ),
                          if (songs.isEmpty)
                            SliverFillRemaining(
                              hasScrollBody: false,
                              child: _buildEmptyState(tokens, state.query),
                            )
                          else
                            _buildSongsSliver(context, songs),
                          SliverToBoxAdapter(
                            child: SizedBox(
                              height: MediaQuery.paddingOf(context).bottom + 24,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
          ),
        );
      },
    );
  }

  Widget _buildSearchField(AppTokens tokens) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
      child: TextField(
        controller: _searchController,
        onChanged: (val) {
          _searchDebounceTimer?.cancel();
          _searchDebounceTimer = Timer(const Duration(milliseconds: 220), () {
            if (mounted) {
              _controller.setSearchQuery(val);
            }
          });
        },
        textInputAction: TextInputAction.search,
        decoration: InputDecoration(
          hintText: 'Search songs, lyrics, authors…',
          hintStyle: theme.textTheme.bodyMedium?.copyWith(
            color: tokens.onSurfaceMuted,
          ),
          prefixIcon: Icon(Icons.search, color: tokens.onSurfaceMuted),
          suffixIcon: ValueListenableBuilder<TextEditingValue>(
            valueListenable: _searchController,
            builder: (context, value, _) {
              if (value.text.isEmpty) return const SizedBox.shrink();
              return IconButton(
                icon: Icon(Icons.clear, color: tokens.onSurfaceMuted),
                tooltip: 'Clear search',
                onPressed: () {
                  _searchDebounceTimer?.cancel();
                  _searchController.clear();
                  _controller.setSearchQuery('');
                },
              );
            },
          ),
          filled: true,
          fillColor: tokens.surfaceVariant,
          contentPadding: const EdgeInsets.symmetric(vertical: 10),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(9999),
            borderSide: BorderSide(color: tokens.surfaceBorder, width: 1),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(9999),
            borderSide: BorderSide(color: tokens.accent, width: 1.5),
          ),
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(9999),
            borderSide: BorderSide(color: tokens.surfaceBorder, width: 1),
          ),
        ),
      ),
    );
  }

  Widget _buildSongsSliver(BuildContext context, List<Song> songs) {
    final screenClass = ScreenClass.of(context);
    if (screenClass.isCompact) {
      return SliverPadding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
        sliver: SliverList.builder(
          itemCount: songs.length,
          itemBuilder: (context, i) => Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: AppStaggeredEntrance(
              index: i,
              child: SongCard(
                song: songs[i],
                onTap: () => _openSong(songs[i]),
              ),
            ),
          ),
        ),
      );
    }

    return SliverPadding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
      sliver: SliverToBoxAdapter(
        child: MaxWidthBox(
          maxWidth: 1080,
          padding: EdgeInsets.zero,
          child: GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
              maxCrossAxisExtent: 460,
              mainAxisExtent: 88,
              mainAxisSpacing: 12,
              crossAxisSpacing: 12,
            ),
            itemCount: songs.length,
            itemBuilder: (context, i) => AppStaggeredEntrance(
              index: i,
              child: SongCard(
                song: songs[i],
                onTap: () => _openSong(songs[i]),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildEmptyState(AppTokens tokens, String query) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Container(
          constraints: const BoxConstraints(maxWidth: 380),
          padding: const EdgeInsets.all(24),
          decoration: BoxDecoration(
            color: tokens.surface,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: tokens.surfaceBorder),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.music_off_rounded, size: 40, color: tokens.onSurfaceMuted),
              const SizedBox(height: 12),
              Text(
                'No matching songs',
                style: TextStyle(
                  color: tokens.onSurface,
                  fontSize: 16,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                query.isNotEmpty
                    ? 'No songs found for "$query".'
                    : 'No songs found for the selected language.',
                textAlign: TextAlign.center,
                style: TextStyle(color: tokens.onSurfaceMuted, fontSize: 13),
              ),
              const SizedBox(height: 16),
              FilledButton(
                style: FilledButton.styleFrom(backgroundColor: tokens.accent),
                onPressed: () {
                  _searchDebounceTimer?.cancel();
                  _searchController.clear();
                  _controller.setSearchQuery('');
                  _controller.languageController.selectLanguages({'All'});
                },
                child: const Text('Reset Filters'),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildSkeletonBody(AppTokens tokens) {
    return ListView.builder(
      key: const ValueKey('songs_skeleton'),
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
      itemCount: 8,
      itemBuilder: (_, __) => Container(
        height: 74,
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        decoration: BoxDecoration(
          color: tokens.surface,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: tokens.surfaceBorder),
        ),
        child: Row(
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: tokens.surfaceVariant,
                borderRadius: BorderRadius.circular(12),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    height: 13,
                    width: 180,
                    decoration: BoxDecoration(
                      color: tokens.surfaceVariant,
                      borderRadius: BorderRadius.circular(6),
                    ),
                  ),
                  const SizedBox(height: 8),
                  Container(
                    height: 11,
                    width: 110,
                    decoration: BoxDecoration(
                      color: tokens.surfaceVariant,
                      borderRadius: BorderRadius.circular(6),
                    ),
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
