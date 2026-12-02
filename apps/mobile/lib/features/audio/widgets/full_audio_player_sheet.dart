import 'dart:async';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:share_plus/share_plus.dart';

import '../../../core/config/app_config.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/services/user_sync_service.dart';
import '../../../core/theme/app_tokens.dart';
import '../controllers/audio_player_controller.dart';
import '../models/audio_track.dart';
import '../models/playback_state.dart';
import '../models/user_playlist_model.dart';
import '../services/audio_catalog_service.dart';
import '../services/audio_download_service.dart';
import '../services/audio_playlist_service.dart';
import 'audio_queue_panel.dart';
import 'audio_related_panel.dart';
import 'audio_scripture_picker_panel.dart';
import 'audio_sleep_timer_panel.dart';
import 'audio_speed_panel.dart';
import 'full_player_controls.dart';
import 'full_player_cover_art.dart';
import 'full_player_error_banner.dart';
import 'full_player_scrubber.dart';

enum _NowPlayingPanel {
  none,
  upNext,
  scripture,
  related,
  speed,
  sleep,
  playlist,
}

/// YouTube Music–inspired adaptive Now Playing modal sheet.
///
/// - Adaptive: 90% scrollable sheet on `compact`; 640dp centered modal on
///   `medium`/`expanded`.
/// - Conditional `Audio | Video` toggle in the top bar for YouTube-backed tracks.
/// - Horizontal scrollable action pill strip.
/// - In-place 3-tab bottom drawer (`UP NEXT` | `SCRIPTURE` | `RELATED`) plus
///   in-place Speed, Sleep, and Playlist panels (never stacks nested modal sheets).
class FullAudioPlayerSheet extends StatefulWidget {
  final AudioPlayerController? controller;
  final UserSyncService? userSyncService;
  final AudioDownloadService? downloadService;
  final AudioPlaylistService? playlistService;
  final AudioCatalogService? catalogService;
  final List<AudioTrack>? initialRelatedTracks;
  final void Function(String route)? onNavigateToRoute;

  const FullAudioPlayerSheet({
    super.key,
    this.controller,
    this.userSyncService,
    this.downloadService,
    this.playlistService,
    this.catalogService,
    this.initialRelatedTracks,
    this.onNavigateToRoute,
  });

  /// Tracks whether the Now Playing sheet is currently open so
  /// `MainLayoutScreen` hides the docked Mini-Player underneath.
  static final ValueNotifier<bool> isOpenNotifier = ValueNotifier<bool>(false);

  static Future<void> show(
    BuildContext context, {
    AudioPlayerController? controller,
    UserSyncService? userSyncService,
    AudioDownloadService? downloadService,
    AudioPlaylistService? playlistService,
    AudioCatalogService? catalogService,
    List<AudioTrack>? initialRelatedTracks,
    void Function(String route)? onNavigateToRoute,
  }) {
    final tokens = context.tokens;
    isOpenNotifier.value = true;
    return showAdaptiveBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: tokens.background.withValues(alpha: 0),
      builder: (_) => FullAudioPlayerSheet(
        controller: controller,
        userSyncService: userSyncService,
        downloadService: downloadService,
        playlistService: playlistService,
        catalogService: catalogService,
        initialRelatedTracks: initialRelatedTracks,
        onNavigateToRoute: onNavigateToRoute,
      ),
    ).whenComplete(() {
      isOpenNotifier.value = false;
    });
  }

  @override
  State<FullAudioPlayerSheet> createState() => _FullAudioPlayerSheetState();
}

class _FullAudioPlayerSheetState extends State<FullAudioPlayerSheet> {
  _NowPlayingPanel _activePanel = _NowPlayingPanel.none;

  AudioPlayerController get _controller =>
      widget.controller ?? AudioPlayerController.instance;
  UserSyncService get _userSync =>
      widget.userSyncService ?? UserSyncService.instance;
  AudioDownloadService get _downloads =>
      widget.downloadService ?? AudioDownloadService.instance;
  AudioPlaylistService get _playlists =>
      widget.playlistService ?? AudioPlaylistService.instance;

  void _togglePanel(_NowPlayingPanel panel) {
    setState(() {
      _activePanel = _activePanel == panel ? _NowPlayingPanel.none : panel;
    });
  }

  void _closePanel() {
    if (_activePanel != _NowPlayingPanel.none) {
      setState(() => _activePanel = _NowPlayingPanel.none);
    }
  }

  String _subtitleFor(AudioTrack track) {
    final series = track.seriesTitle.trim();
    final channel = track.channelName?.trim() ?? '';
    if (series.isNotEmpty && channel.isNotEmpty && series != channel) {
      return '$series · $channel';
    }
    if (series.isNotEmpty) return series;
    if (channel.isNotEmpty) return channel;
    return '';
  }

  void _navigateOut(BuildContext context, String route) {
    if (Navigator.of(context).canPop()) {
      Navigator.of(context).pop();
    }
    if (widget.onNavigateToRoute != null) {
      widget.onNavigateToRoute!(route);
      return;
    }
    final router = GoRouter.maybeOf(context);
    if (router != null) {
      router.push(route);
    }
  }

  void _switchToVideo(BuildContext context, AudioPlayerState state) {
    final track = state.currentTrack;
    final videoId = track?.youtubeVideoId;
    if (track == null || videoId == null || videoId.isEmpty) return;

    final offset = track.alignmentOffsetSeconds;
    final alignedSeconds = offset != null
        ? (state.position.inSeconds - offset).clamp(0, 86400)
        : 0;
    final encodedId = Uri.encodeComponent(videoId);
    final route = offset != null && alignedSeconds > 0
        ? '/watch/$encodedId?start=$alignedSeconds'
        : '/watch/$encodedId';

    unawaited(_controller.pause());
    _navigateOut(context, route);
  }

  void _shareTrack(AudioTrack track, Duration position) {
    final sec = position.inSeconds;
    final base =
        '${AppConfig.shareBaseUrl}/audio/tracks/${Uri.encodeComponent(track.id)}';
    final link = sec > 0 ? '$base?t=$sec' : base;
    final contextLine =
        track.seriesTitle.isNotEmpty ? ' (${track.seriesTitle})' : '';
    Share.share(
      'Listening to "${track.title}"$contextLine\n$link',
      subject: track.title,
    );
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final screenHeight = MediaQuery.sizeOf(context).height;

    return ListenableBuilder(
      listenable: Listenable.merge([_controller, _userSync, _downloads]),
      builder: (context, _) {
        final state = _controller.state;
        final track = state.currentTrack;
        if (track == null) return const SizedBox.shrink();

        return Container(
          height: screenHeight * 0.90,
          decoration: BoxDecoration(
            borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [
                context.accent.withValues(alpha: 0.16),
                tokens.background,
              ],
              stops: const [0.0, 0.55],
            ),
            color: tokens.background,
          ),
          child: ClipRRect(
            borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
            child: Column(
              children: [
                _buildTopHeader(context, state, track),
                Expanded(
                  child: _activePanel == _NowPlayingPanel.none
                      ? _buildMainPlayerBody(context, state, track)
                      : _buildActivePanelBody(context, state, track),
                ),
                _buildThreeTabBar(context),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildTopHeader(
    BuildContext context,
    AudioPlayerState state,
    AudioTrack track,
  ) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final hasVideo =
        track.youtubeVideoId != null && track.youtubeVideoId!.isNotEmpty;

    return Padding(
      padding: const EdgeInsets.fromLTRB(8, 8, 8, 4),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Center(
            child: Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(
                color: tokens.onSurfaceMuted.withValues(alpha: 0.35),
                borderRadius: BorderRadius.circular(2),
              ),
            ),
          ),
          const SizedBox(height: 6),
          Row(
            children: [
              IconButton(
                onPressed: () {
                  if (_activePanel != _NowPlayingPanel.none) {
                    _closePanel();
                  } else if (Navigator.of(context).canPop()) {
                    Navigator.of(context).pop();
                  }
                },
                tooltip: _activePanel != _NowPlayingPanel.none
                    ? 'Back to player'
                    : 'Minimize player',
                constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
                icon: Icon(
                  Icons.keyboard_arrow_down_rounded,
                  color: tokens.onSurface,
                  size: 28,
                ),
              ),
              Expanded(
                child: Center(
                  child: hasVideo
                      ? _AudioVideoTogglePill(
                          onSelectVideo: () => _switchToVideo(context, state),
                        )
                      : Text(
                          track.seriesTitle.isNotEmpty
                              ? track.seriesTitle
                              : 'Now Playing',
                          textAlign: TextAlign.center,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.titleSmall?.copyWith(
                            fontSize: 14,
                            color: tokens.onSurfaceMuted,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                ),
              ),
              PopupMenuButton<String>(
                icon: Icon(Icons.more_vert_rounded, color: tokens.onSurface),
                tooltip: 'More options',
                color: tokens.surfaceElevated,
                constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
                onSelected: (value) {
                  switch (value) {
                    case 'series':
                      if (track.seriesId.isNotEmpty) {
                        _navigateOut(
                          context,
                          '/audio/series/${Uri.encodeComponent(track.seriesId)}',
                        );
                      }
                      break;
                    case 'settings':
                      _navigateOut(context, '/settings');
                      break;
                    case 'share':
                      _shareTrack(track, state.position);
                      break;
                  }
                },
                itemBuilder: (ctx) => [
                  if (track.seriesId.isNotEmpty)
                    PopupMenuItem(
                      value: 'series',
                      child: Row(
                        children: [
                          Icon(
                            Icons.folder_open_outlined,
                            size: 20,
                            color: tokens.onSurface,
                          ),
                          const SizedBox(width: 12),
                          Text(
                            'Go to series',
                            style: TextStyle(color: tokens.onSurface),
                          ),
                        ],
                      ),
                    ),
                  PopupMenuItem(
                    value: 'settings',
                    child: Row(
                      children: [
                        Icon(
                          Icons.tune_rounded,
                          size: 20,
                          color: tokens.onSurface,
                        ),
                        const SizedBox(width: 12),
                        Text(
                          'Playback settings',
                          style: TextStyle(color: tokens.onSurface),
                        ),
                      ],
                    ),
                  ),
                  PopupMenuItem(
                    value: 'share',
                    child: Row(
                      children: [
                        Icon(
                          Icons.share_outlined,
                          size: 20,
                          color: tokens.onSurface,
                        ),
                        const SizedBox(width: 12),
                        Text(
                          'Share track',
                          style: TextStyle(color: tokens.onSurface),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildMainPlayerBody(
    BuildContext context,
    AudioPlayerState state,
    AudioTrack track,
  ) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final subtitle = _subtitleFor(track);
    final hasPrevious = state.hasPrevious || state.position.inSeconds > 5;
    final hasNext = state.hasNext;

    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
      child: Column(
        children: [
          if (state.status == AudioPlaybackStatus.error)
            FullPlayerErrorBanner(
              message: state.errorMessage,
              onRetry: () {
                _controller.playTrack(
                  track,
                  queue: state.queue,
                  resumePositionSec: state.position.inSeconds,
                );
              },
            ),
          FullPlayerCoverArt(track: track, maxExtent: 260),
          const SizedBox(height: 20),
          Text(
            track.title,
            textAlign: TextAlign.center,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: theme.textTheme.titleLarge?.copyWith(
              color: tokens.onSurface,
              fontWeight: FontWeight.bold,
            ),
          ),
          if (subtitle.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              subtitle,
              textAlign: TextAlign.center,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.bodyMedium?.copyWith(
                fontSize: 14,
                color: tokens.onSurfaceMuted,
              ),
            ),
          ],
          const SizedBox(height: 18),
          _buildActionPillStrip(context, state, track),
          const SizedBox(height: 14),
          FullPlayerScrubber(
            value: state.progress,
            duration: state.duration,
            seekable: track.seekable,
            onScrub: (position) => _controller.seek(position),
          ),
          const SizedBox(height: 12),
          FullPlayerControls(
            state: state,
            hasPrevious: hasPrevious,
            hasNext: hasNext,
            controller: _controller,
          ),
        ],
      ),
    );
  }

  Widget _buildActionPillStrip(
    BuildContext context,
    AudioPlayerState state,
    AudioTrack track,
  ) {
    final isLiked = _userSync.isAudioLiked(track.id);
    final isWatchLater = _userSync.isAudioListenLater(track.id);
    final hasSleep =
        state.stopAtEndOfTrack || state.sleepTimerRemainingSeconds != null;
    final sleepLabel = state.stopAtEndOfTrack
        ? 'End of track'
        : (state.sleepTimerRemainingSeconds != null
            ? '${(state.sleepTimerRemainingSeconds! / 60).ceil()}m'
            : 'Sleep');

    final showDownload = !kIsWeb && _downloads.isSupportedOnPlatform;
    final dlEntry = _downloads.entryFor(track.id);
    final isDownloaded = _downloads.isDownloaded(track.id);
    final isDownloading = _downloads.isDownloading(track.id);
    final downloadLabel = isDownloaded
        ? 'Downloaded'
        : isDownloading
            ? '${((dlEntry?.progress ?? 0) * 100).round()}%'
            : 'Download';

    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        children: [
          _ActionPill(
            icon: isLiked
                ? Icons.favorite_rounded
                : Icons.favorite_border_rounded,
            label: isLiked ? 'Liked' : 'Like',
            active: isLiked,
            onTap: () => unawaited(
              _userSync.setAudioLiked(
                trackId: track.id,
                liked: !isLiked,
                trackSnapshot: track.toJson(),
              ),
            ),
          ),
          const SizedBox(width: 8),
          _ActionPill(
            icon: Icons.playlist_add_rounded,
            label: 'Playlist',
            active: _activePanel == _NowPlayingPanel.playlist,
            onTap: () => _togglePanel(_NowPlayingPanel.playlist),
          ),
          const SizedBox(width: 8),
          _ActionPill(
            icon: isWatchLater
                ? Icons.watch_later_rounded
                : Icons.watch_later_outlined,
            label: 'Watch Later',
            active: isWatchLater,
            onTap: () => unawaited(
              _userSync.setAudioListenLater(
                trackId: track.id,
                saved: !isWatchLater,
                trackSnapshot: track.toJson(),
              ),
            ),
          ),
          const SizedBox(width: 8),
          _ActionPill(
            icon: Icons.menu_book_outlined,
            label: 'Scripture',
            active: _activePanel == _NowPlayingPanel.scripture,
            onTap: () => _togglePanel(_NowPlayingPanel.scripture),
          ),
          const SizedBox(width: 8),
          _ActionPill(
            icon: Icons.speed_rounded,
            label: formatAudioSpeed(state.speed),
            active: (state.speed - 1.0).abs() > 0.01,
            onTap: () => _togglePanel(_NowPlayingPanel.speed),
          ),
          const SizedBox(width: 8),
          _ActionPill(
            icon: Icons.bedtime_outlined,
            label: sleepLabel,
            active: hasSleep,
            onTap: () => _togglePanel(_NowPlayingPanel.sleep),
          ),
          if (showDownload) ...[
            const SizedBox(width: 8),
            _ActionPill(
              icon: isDownloaded
                  ? Icons.download_done_rounded
                  : isDownloading
                      ? Icons.downloading_rounded
                      : Icons.download_outlined,
              label: downloadLabel,
              active: isDownloaded || isDownloading,
              onTap: () {
                if (isDownloading) {
                  unawaited(_downloads.cancelDownload(track.id));
                } else if (isDownloaded) {
                  unawaited(_downloads.deleteDownload(track.id));
                } else {
                  unawaited(_downloads.downloadTracks([track]));
                }
              },
            ),
          ],
          const SizedBox(width: 8),
          _ActionPill(
            icon: Icons.share_outlined,
            label: 'Share',
            active: false,
            onTap: () => _shareTrack(track, state.position),
          ),
        ],
      ),
    );
  }

  Widget _buildActivePanelBody(
    BuildContext context,
    AudioPlayerState state,
    AudioTrack track,
  ) {
    final tokens = context.tokens;

    Widget panelWidget;
    switch (_activePanel) {
      case _NowPlayingPanel.upNext:
        panelWidget = AudioQueuePanel(state: state, controller: _controller);
        break;
      case _NowPlayingPanel.scripture:
        panelWidget = AudioScripturePickerPanel(
          track: track,
          onBeforeNavigate: () {
            if (Navigator.of(context).canPop()) {
              Navigator.of(context).pop();
            }
          },
          onNavigateToBible: widget.onNavigateToRoute != null
              ? (uri) => widget.onNavigateToRoute!(uri.toString())
              : null,
        );
        break;
      case _NowPlayingPanel.related:
        panelWidget = AudioRelatedPanel(
          track: track,
          controller: _controller,
          catalogService: widget.catalogService,
          initialRelatedTracks: widget.initialRelatedTracks,
        );
        break;
      case _NowPlayingPanel.speed:
        panelWidget = AudioSpeedPanel(
          currentSpeed: state.speed,
          onSelectSpeed: (speed) {
            unawaited(_controller.setPlaybackSpeed(speed));
          },
          onClose: _closePanel,
        );
        break;
      case _NowPlayingPanel.sleep:
        panelWidget = AudioSleepTimerPanel(
          state: state,
          onSelectTimer: (minutes, {stopAtEndOfTrack = false}) {
            _controller.setSleepTimer(
              minutes,
              stopAtEndOfTrack: stopAtEndOfTrack,
            );
          },
          onClose: _closePanel,
        );
        break;
      case _NowPlayingPanel.playlist:
        panelWidget = _InPlacePlaylistPickerPanel(
          track: track,
          playlistService: _playlists,
          onClose: _closePanel,
        );
        break;
      case _NowPlayingPanel.none:
        panelWidget = const SizedBox.shrink();
        break;
    }

    return Column(
      children: [
        _CompactNowPlayingStrip(
          state: state,
          track: track,
          subtitle: _subtitleFor(track),
          onTap: _closePanel,
          onTogglePlayPause: _controller.togglePlayPause,
        ),
        Divider(height: 1, color: tokens.surfaceBorder),
        Expanded(child: panelWidget),
      ],
    );
  }

  Widget _buildThreeTabBar(BuildContext context) {
    final tokens = context.tokens;

    return Container(
      decoration: BoxDecoration(
        color: tokens.surface,
        border: Border(top: BorderSide(color: tokens.surfaceBorder)),
      ),
      child: SafeArea(
        top: false,
        child: Row(
          children: [
            _DrawerTabButton(
              label: 'UP NEXT',
              selected: _activePanel == _NowPlayingPanel.upNext,
              onTap: () => _togglePanel(_NowPlayingPanel.upNext),
            ),
            _DrawerTabButton(
              label: 'SCRIPTURE',
              selected: _activePanel == _NowPlayingPanel.scripture,
              onTap: () => _togglePanel(_NowPlayingPanel.scripture),
            ),
            _DrawerTabButton(
              label: 'RELATED',
              selected: _activePanel == _NowPlayingPanel.related,
              onTap: () => _togglePanel(_NowPlayingPanel.related),
            ),
          ],
        ),
      ),
    );
  }
}

class _AudioVideoTogglePill extends StatelessWidget {
  final VoidCallback onSelectVideo;

  const _AudioVideoTogglePill({required this.onSelectVideo});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final primary = context.primary;

    return Container(
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(
        color: tokens.surfaceVariant,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            constraints: const BoxConstraints(minHeight: 36),
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
            decoration: BoxDecoration(
              color: primary,
              borderRadius: BorderRadius.circular(20),
            ),
            alignment: Alignment.center,
            child: Text(
              'Audio',
              style: theme.textTheme.labelLarge?.copyWith(
                fontSize: 13,
                fontWeight: FontWeight.w700,
                color: theme.colorScheme.onPrimary,
              ),
            ),
          ),
          InkWell(
            borderRadius: BorderRadius.circular(20),
            onTap: onSelectVideo,
            child: Container(
              constraints: const BoxConstraints(minHeight: 36),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
              alignment: Alignment.center,
              child: Text(
                'Video',
                style: theme.textTheme.labelLarge?.copyWith(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: tokens.onSurfaceMuted,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ActionPill extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool active;
  final VoidCallback onTap;

  const _ActionPill({
    required this.icon,
    required this.label,
    required this.active,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final primary = context.primary;

    return Material(
      color: active ? primary.withValues(alpha: 0.16) : tokens.surfaceVariant,
      borderRadius: BorderRadius.circular(24),
      child: InkWell(
        borderRadius: BorderRadius.circular(24),
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 48),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  icon,
                  size: 18,
                  color: active ? primary : tokens.onSurface,
                ),
                const SizedBox(width: 6),
                Text(
                  label,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    fontSize: 13,
                    fontWeight: active ? FontWeight.w700 : FontWeight.w500,
                    color: active ? primary : tokens.onSurface,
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

class _DrawerTabButton extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _DrawerTabButton({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final primary = context.primary;

    return Expanded(
      child: InkWell(
        onTap: onTap,
        child: Container(
          constraints: const BoxConstraints(minHeight: 48),
          decoration: BoxDecoration(
            border: Border(
              top: BorderSide(
                width: 2,
                color: selected ? primary : tokens.surface.withValues(alpha: 0),
              ),
            ),
          ),
          alignment: Alignment.center,
          padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 12),
          child: Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: theme.textTheme.labelLarge?.copyWith(
              fontSize: 13,
              fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
              color: selected ? primary : tokens.onSurfaceMuted,
            ),
          ),
        ),
      ),
    );
  }
}

class _CompactNowPlayingStrip extends StatelessWidget {
  final AudioPlayerState state;
  final AudioTrack track;
  final String subtitle;
  final VoidCallback onTap;
  final VoidCallback onTogglePlayPause;

  const _CompactNowPlayingStrip({
    required this.state,
    required this.track,
    required this.subtitle,
    required this.onTap,
    required this.onTogglePlayPause,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final primary = context.primary;

    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 6, 8, 8),
        child: Row(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: Container(
                width: 44,
                height: 44,
                color: tokens.surfaceVariant,
                child: track.displayImageUrl != null
                    ? CachedNetworkImage(
                        imageUrl: track.displayImageUrl!,
                        fit: BoxFit.cover,
                        errorWidget: (_, __, ___) => Icon(
                          Icons.headphones_rounded,
                          size: 20,
                          color: primary,
                        ),
                      )
                    : Icon(
                        Icons.headphones_rounded,
                        size: 20,
                        color: primary,
                      ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    track.title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.bodyMedium?.copyWith(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: tokens.onSurface,
                    ),
                  ),
                  if (subtitle.isNotEmpty)
                    Text(
                      subtitle,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        fontSize: 13,
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                ],
              ),
            ),
            IconButton(
              onPressed: onTogglePlayPause,
              tooltip: state.isPlaying ? 'Pause' : 'Play',
              constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
              icon: Icon(
                state.isPlaying
                    ? Icons.pause_rounded
                    : Icons.play_arrow_rounded,
                color: primary,
                size: 28,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _InPlacePlaylistPickerPanel extends StatefulWidget {
  final AudioTrack track;
  final AudioPlaylistService playlistService;
  final VoidCallback onClose;

  const _InPlacePlaylistPickerPanel({
    required this.track,
    required this.playlistService,
    required this.onClose,
  });

  @override
  State<_InPlacePlaylistPickerPanel> createState() =>
      _InPlacePlaylistPickerPanelState();
}

class _InPlacePlaylistPickerPanelState
    extends State<_InPlacePlaylistPickerPanel> {
  List<UserPlaylistModel> _playlists = const [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final list = await widget.playlistService.listPlaylists();
      if (mounted) {
        setState(() {
          _playlists = list;
          _loading = false;
          _error = null;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = 'Sign in to save tracks to playlists.';
        });
      }
    }
  }

  Future<void> _addToPlaylist(UserPlaylistModel playlist) async {
    try {
      await widget.playlistService.addItem(
        playlist.id,
        mediaType: 'audio',
        mediaId: widget.track.id,
        snapshot: widget.track.toJson(),
      );
      if (mounted) {
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(
          SnackBar(content: Text('Added to "${playlist.title}"')),
        );
        widget.onClose();
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(
          const SnackBar(content: Text('Could not add to playlist')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final primary = context.primary;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 8, 8),
          child: Row(
            children: [
              Icon(Icons.playlist_add_rounded, color: primary, size: 22),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  'Save to playlist',
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                    color: tokens.onSurface,
                  ),
                ),
              ),
              IconButton(
                onPressed: widget.onClose,
                tooltip: 'Close playlist picker',
                constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
                icon: Icon(Icons.close_rounded, color: tokens.onSurfaceMuted),
              ),
            ],
          ),
        ),
        Divider(height: 1, color: tokens.surfaceBorder),
        Expanded(
          child: _loading
              ? Center(child: CircularProgressIndicator(color: primary))
              : _error != null
                  ? Center(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Text(
                          _error!,
                          textAlign: TextAlign.center,
                          style: theme.textTheme.bodyMedium?.copyWith(
                            fontSize: 14,
                            color: tokens.onSurfaceMuted,
                          ),
                        ),
                      ),
                    )
                  : _playlists.isEmpty
                      ? Center(
                          child: Padding(
                            padding: const EdgeInsets.all(24),
                            child: Text(
                              'No playlists yet. Create one in Audio Library.',
                              textAlign: TextAlign.center,
                              style: theme.textTheme.bodyMedium?.copyWith(
                                fontSize: 14,
                                color: tokens.onSurfaceMuted,
                              ),
                            ),
                          ),
                        )
                      : ListView.separated(
                          padding: const EdgeInsets.all(16),
                          itemCount: _playlists.length,
                          separatorBuilder: (_, __) =>
                              const SizedBox(height: 8),
                          itemBuilder: (context, index) {
                            final pl = _playlists[index];
                            return Material(
                              color: tokens.surface,
                              borderRadius: BorderRadius.circular(12),
                              child: InkWell(
                                borderRadius: BorderRadius.circular(12),
                                onTap: () => _addToPlaylist(pl),
                                child: ConstrainedBox(
                                  constraints:
                                      const BoxConstraints(minHeight: 52),
                                  child: Padding(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 16,
                                      vertical: 12,
                                    ),
                                    child: Row(
                                      children: [
                                        Icon(
                                          Icons.queue_music_rounded,
                                          color: primary,
                                          size: 22,
                                        ),
                                        const SizedBox(width: 12),
                                        Expanded(
                                          child: Text(
                                            pl.title,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: theme.textTheme.bodyMedium
                                                ?.copyWith(
                                              fontSize: 14,
                                              fontWeight: FontWeight.w600,
                                              color: tokens.onSurface,
                                            ),
                                          ),
                                        ),
                                        Text(
                                          '${pl.itemCount}',
                                          style: theme.textTheme.bodyMedium
                                              ?.copyWith(
                                            fontSize: 13,
                                            color: tokens.onSurfaceMuted,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ),
                            );
                          },
                        ),
        ),
      ],
    );
  }
}
