import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/analytics/analytics_service.dart';
import '../../core/layout/adaptivity.dart';
import '../../core/layout/content_width.dart';
import '../../core/link/deep_link_service.dart';
import '../../core/theme/app_tokens.dart';
import '../../core/api/api_client.dart';
import '../../core/api/legacy_api_fallback.dart';
import '../../core/services/ai_search_launcher.dart';
import '../../core/services/user_preference_service.dart';
import '../../core/services/user_sync_service.dart';
import '../../core/models/video.dart';
import '../../core/utils/formatters.dart';
import '../../shared/annotations/user_item.dart';
import '../../shared/services/note_service.dart';
import '../../shared/ui/channel_avatar.dart';
import '../../shared/ui/media_note_helper.dart';
import '../../shared/ui/media_scrub_bar.dart';
import '../../shared/ui/recommendation_video_card.dart';
import '../playlists/services/playlist_service.dart';
import '../playlists/services/watch_later_service.dart';
import '../playlists/widgets/save_to_playlist_sheet.dart';
import '../channels/channel_service.dart';
import '../channels/channel_detail_screen.dart';
import '../profile/user_service.dart';
import '../../core/config/app_config.dart';
import 'controllers/video_queue_controller.dart';
import 'controllers/video_mini_player_controller.dart';
import 'controllers/video_mini_player_policy.dart';
import 'widgets/youtube_playlist_widget.dart';
import 'players/universal_video_player.dart';
import 'package:go_router/go_router.dart';
import '../sermon_moments/models/moment_playback_context.dart';
import '../sermon_moments/widgets/moment_banner.dart';
import '../sermon_moments/widgets/moment_list_section.dart';
import 'widgets/shorts_trimmer_sheet.dart';
import 'widgets/video_action_bar.dart';
import '../../core/models/short.dart';
import '../audio/controllers/audio_player_controller.dart';
import '../audio/models/audio_track.dart';
import '../audio/services/audio_catalog_service.dart';
import '../audio/widgets/full_audio_player_sheet.dart';

class VideoPlayerScreen extends StatefulWidget {
  final String videoId;
  final Video? initialVideo;
  final bool? isWebOverride;
  final List<Video>? playlist;
  final String? playlistTitle;
  final int initialPlaylistIndex;
  final double? startSeconds;
  final VideoQueueController? queueController;
  final bool playNow;
  final bool autoPlay;
  final MomentPlaybackContext? momentContext;
  final PlaylistService? playlistService;
  @visibleForTesting
  final List<Video>? initialRelatedVideos;
  @visibleForTesting
  final Future<double> Function(String)? readSavedPosition;

  const VideoPlayerScreen({
    super.key,
    required this.videoId,
    this.initialVideo,
    this.isWebOverride,
    this.playlist,
    this.playlistTitle,
    this.initialPlaylistIndex = 0,
    this.startSeconds,
    this.queueController,
    this.playNow = false,
    this.autoPlay = true,
    this.momentContext,
    this.playlistService,
    this.initialRelatedVideos,
    this.readSavedPosition,
  });

  // A completed video can also have a partial replay. Only the latest
  // playhead determines whether to resume, not the permanent Watched flag.
  @visibleForTesting
  static double? resumeOffset(double saved, int duration) {
    final endThreshold = duration > 10 ? duration - 10 : duration - 1;
    if (!saved.isFinite || saved <= 5) return null;
    return duration <= 0 || saved < endThreshold ? saved : null;
  }

  /// True when [positionSeconds] is inside the final completion zone.
  static bool isTerminalPosition(double positionSeconds, int durationSec) =>
      durationSec > 0 &&
      positionSeconds >= (durationSec > 10 ? durationSec - 10 : durationSec - 1);

  /// Prefers metadata duration and falls back to live iframe duration.
  static int resolveDurationSeconds(String? metadataDuration, double liveSeconds) {
    final meta = UserService.parseDurationSeconds(metadataDuration);
    if (meta > 0) return meta;
    final live = liveSeconds.round();
    return live > 0 ? live : 0;
  }

  /// Guards against clobbering saved progress before play/seek and against
  /// marking an unwatched video Watched from a paused seek near the end.
  static bool shouldPersistPosition({
    required double positionSeconds,
    required int durationSeconds,
    required bool positionDirty,
    required bool playbackEnded,
    required bool isPlaying,
    required bool playedIntoEndZone,
  }) =>
      positionDirty &&
      !playbackEnded &&
      (playedIntoEndZone ||
          isPlaying ||
          !isTerminalPosition(positionSeconds, durationSeconds));

  @override
  State<VideoPlayerScreen> createState() => _VideoPlayerScreenState();
}

class _VideoPlayerScreenState extends State<VideoPlayerScreen>
    with WidgetsBindingObserver {
  static const _autoplayPreferenceKey = 'ct_video_autoplay_v1';
  static const _recommendationsPageSize = 20;
  final ApiClient _apiClient = ApiClient();
  final ChannelService _channelService = ChannelService();

  late String _activeVideoId;
  Video? _video;
  List<Video> _relatedVideos = [];
  final ScrollController _watchScrollController = ScrollController();
  bool _isLoadingRelated = false;
  bool _hasMoreRelated = true;
  int _relatedGeneration = 0;
  int _videoDetailsGeneration = 0;
  int? _autoplayCountdown;
  Timer? _autoplayCountdownTimer;
  DateTime? _relatedCursorPublishedBefore;
  String? _relatedCursorBeforeId;
  List<Video> _playlist = [];
  int _playlistIndex = 0;
  bool _isQueueBound = false;

  VideoQueueController get _queueController =>
      widget.queueController ?? VideoQueueController.instance;

  PlaylistService get _playlistService =>
      widget.playlistService ?? PlaylistService.instance;
  bool _isDescriptionExpanded = false;
  bool _hasNote = false;
  AudioTrack? _matchedAudioTrack;
  bool _isVideoActivelyPlaying = false;
  bool _autoPlayCurrent = true;

  double _currentPositionSeconds = 0.0;
  final ValueNotifier<double> _positionNotifier = ValueNotifier<double>(0.0);
  final ValueNotifier<double> _durationNotifier = ValueNotifier<double>(0.0);
  bool _isScrubbing = false;
  bool _positionDirty = false;
  bool _playedIntoEndZone = false;
  Timer? _seekSettleTimer;
  double? _activeStartSeconds;
  int _playbackSession = 0;
  bool _waitingForStartPosition = false;
  bool _playbackEnded = false;
  Timer? _positionSaveTimer;

  /// Persistent GlobalKey to ensure the underlying platform player (WebView / iframe)
  /// is never unmounted or reloaded across layout changes, rotation, or fullscreen toggles.
  GlobalKey _playerSubtreeKey = GlobalKey(debugLabel: 'video_player_subtree');

  /// App-level fullscreen toggle.
  bool _isFullScreen = false;

  /// Set to true after the user explicitly taps the fullscreen-exit button.
  /// Prevents physical landscape rotation from immediately re-triggering
  /// fullscreen until the device returns to portrait orientation.
  bool _userExitedFullscreen = false;

  /// True while a programmatic portrait-lock cooldown is active after exiting
  /// fullscreen on a phone. Prevents [_userExitedFullscreen] from being cleared
  /// prematurely before [DeviceOrientation.values] is restored.
  bool _isLockingPortraitForExit = false;
  Timer? _portraitExitCooldownTimer;

  PlaylistLoopMode _loopMode = PlaylistLoopMode.off;
  bool _isShuffle = false;
  bool _isAutoplay = true;
  bool _routeIsCurrent = false;
  bool _handledPlayNow = false;
  MomentPlaybackContext? _momentCtx;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    AudioPlayerController.instance.pause();
    _activeVideoId = widget.videoId;
    _video = widget.initialVideo;
    _preparePlaybackStart(explicitStartSeconds: widget.startSeconds, autoPlay: widget.autoPlay);
    _momentCtx = widget.momentContext;
    if (widget.playlist != null) {
      _playlist = List.from(widget.playlist!);
      _playlistIndex = widget.initialPlaylistIndex;
    } else {
      final qState = _queueController.state;
      final qIdx = qState.queue.indexWhere((v) => v.id == widget.videoId);
      if (qState.hasQueue && qIdx >= 0) {
        _isQueueBound = true;
        _playlist = List.of(qState.queue);
        _playlistIndex = qState.currentVideo?.id == widget.videoId
            ? qState.currentIndex
            : qIdx;
        _queueController.addListener(_onQueueChanged);
      }
    }
    _watchScrollController.addListener(_onWatchScroll);

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final video = _video;
      if (video != null) UserService().addToHistory(video);
      _channelService.loadSubscriptions();
      _channelService.fetchChannels();
    });

    _loadAutoplayPreference();
    if (widget.initialRelatedVideos != null) {
      _relatedVideos = List.of(widget.initialRelatedVideos!);
      _hasMoreRelated = false;
    } else if (_video != null) {
      _loadRelatedVideos(reset: true);
    }
    _loadVideoDetails();
    _checkAudioTrack();
    _loadNoteStatus();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final isCurrent = ModalRoute.isCurrentOf(context) ?? true;
    if (_routeIsCurrent == isCurrent) return;
    _routeIsCurrent = isCurrent;
    if (isCurrent) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && _routeIsCurrent) _syncQueueWithRoute();
      });
    }
  }

  void _syncQueueWithRoute() {
    final video = widget.initialVideo;
    if (widget.playNow && !_handledPlayNow && video != null) {
      _handledPlayNow = true;
      if (!_isQueueBound) {
        _isQueueBound = true;
        _queueController.addListener(_onQueueChanged);
      }
      _queueController.playNow(video);
      return;
    }
    if (!_isQueueBound) return;
    final queue = _queueController.state;
    final index = queue.queue.indexWhere((video) => video.id == _activeVideoId);
    if (index < 0) {
      _detachQueue();
    } else if (index != queue.currentIndex) {
      _queueController.selectAt(index);
    } else {
      _onQueueChanged();
    }
  }

  Future<void> _loadNoteStatus() async {
    final requestedId = _activeVideoId;
    try {
      final note = await NoteService.instance
          .getNoteForTarget(UserItem.featureVideo, requestedId);
      if (mounted && requestedId == _activeVideoId) {
        setState(() => _hasNote = note != null && !note.isEmpty);
      }
    } catch (_) {}
  }

  Future<void> _openNoteEditor() async {
    final hasNote = await showMediaNoteEditor(
      context,
      feature: UserItem.featureVideo,
      targetId: _activeVideoId,
      title: _video?.title,
      contextText: _video?.channelTitle,
    );
    if (mounted && hasNote != null) {
      setState(() => _hasNote = hasNote);
    }
  }

  Future<void> _loadAutoplayPreference() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      if (mounted) {
        setState(() => _isAutoplay = prefs.getBool(_autoplayPreferenceKey) ?? true);
      }
    } catch (_) {}
  }

  Future<void> _setAutoplay(bool enabled) async {
    final prev = _isAutoplay;
    setState(() => _isAutoplay = enabled);
    AnalyticsService.instance.trackSettingChange('autoplayEnabled', prev, enabled);
    if (!enabled) _cancelAutoplayCountdown();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool(_autoplayPreferenceKey, enabled);
    } catch (_) {}
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused) {
      _handleBackgroundVideoToAudioHandoff();
    } else if (state == AppLifecycleState.resumed) {
      unawaited(_handleForegroundAudioToVideoResume());
    }
  }

  /// Synchronously hands off an actively playing video to its pre-resolved
  /// [_matchedAudioTrack] when the screen turns off or the app is backgrounded.
  void _handleBackgroundVideoToAudioHandoff() {
    if (kIsWeb) return;
    if (!UserPreferenceService.instance.preferences.videoBackgroundAudioHandoff) {
      return;
    }
    final track = _matchedAudioTrack;
    if (track == null || !_isVideoActivelyPlaying) return;
    if (AudioPlayerController.instance.activeVideoHandoff?.videoId ==
        _activeVideoId) {
      return;
    }

    _isVideoActivelyPlaying = false;
    pausePlatformMainVideo();
    final rawSec = _currentPositionSeconds.round();
    final initialPosition = Duration(seconds: rawSec < 0 ? 0 : rawSec);

    unawaited(
      AudioPlayerController.instance.startVideoBackgroundHandoff(
        track: track,
        videoId: _activeVideoId,
        initialPosition: initialPosition,
      ),
    );
  }

  /// Restores the video player to the latest background audio position on
  /// foreground return, respecting lock-screen pauses and track skips.
  Future<void> _handleForegroundAudioToVideoResume() async {
    final activeHandoff = AudioPlayerController.instance.activeVideoHandoff;
    if (activeHandoff == null || activeHandoff.videoId != _activeVideoId) {
      return;
    }

    final session = _playbackSession;
    final completion =
        await AudioPlayerController.instance.completeVideoBackgroundHandoff(
      expectedVideoId: _activeVideoId,
    );
    if (completion == null ||
        !mounted ||
        session != _playbackSession ||
        _waitingForStartPosition) {
      return;
    }

    if (completion.trackChangedDuringBackground) {
      _isVideoActivelyPlaying = false;
      return;
    }

    final targetSec = completion.targetVideoPositionSeconds.toDouble();
    _currentPositionSeconds = targetSec;
    _positionNotifier.value = targetSec;
    seekPlatformMainVideoTo(targetSec);

    if (completion.wasAudioPlaying) {
      _isVideoActivelyPlaying = true;
      resumePlatformMainVideo();
    } else {
      _isVideoActivelyPlaying = false;
      pausePlatformMainVideo();
    }
  }

  Future<void> _checkAudioTrack() async {
    final requestedVideoId = _activeVideoId;
    try {
      final track = await AudioCatalogService().findTrackByYoutubeId(requestedVideoId);
      if (mounted && requestedVideoId == _activeVideoId) {
        setState(() {
          _matchedAudioTrack = track;
        });
      }
    } catch (_) {}
  }

  void _onQueueChanged() {
    if (!mounted || !_isQueueBound || !_routeIsCurrent) return;
    final qState = _queueController.state;
    if (!qState.hasQueue) {
      _detachQueue();
      return;
    }

    final nextList = List<Video>.of(qState.queue);
    final nextIndex = qState.currentIndex.clamp(0, nextList.length - 1);
    final nextVideo = nextList[nextIndex];
    if (nextVideo.id != _activeVideoId) {
      _switchToPlaylistVideo(nextList, nextIndex);
    } else {
      setState(() {
        _playlist = nextList;
        _playlistIndex = nextIndex;
      });
    }
  }

  void _detachQueue() {
    _queueController.removeListener(_onQueueChanged);
    setState(() {
      _isQueueBound = false;
      _playlist = [];
      _playlistIndex = 0;
    });
  }

  void _playNextInPlaylist() {
    if (_playlist.isEmpty) return;
    if (_isQueueBound) {
      if (_playlistIndex < _playlist.length - 1) {
        _queueController.skipNext();
      } else if (_loopMode == PlaylistLoopMode.all) {
        _queueController.selectAt(0);
      }
      return;
    }
    if (_playlistIndex < _playlist.length - 1) {
      _selectVideoFromPlaylist(_playlistIndex + 1);
    } else if (_loopMode == PlaylistLoopMode.all) {
      _selectVideoFromPlaylist(0);
    }
  }

  Video? get _nextAutoplayVideo {
    final inPlaylist = _playlistIndex >= 0 &&
        _playlistIndex < _playlist.length &&
        _playlist[_playlistIndex].id == _activeVideoId;
    if (inPlaylist) {
      if (_loopMode == PlaylistLoopMode.one) return _playlist[_playlistIndex];
      final nextIndex = _playlistIndex + 1;
      if (nextIndex < _playlist.length) return _playlist[nextIndex];
      if (_loopMode == PlaylistLoopMode.all) return _playlist.first;
    }
    return _relatedVideos.firstOrNull;
  }

  void _playNextNow() {
    _cancelAutoplayCountdown();
    final next = _nextAutoplayVideo;
    if (next == null) return;
    if (next.id == _activeVideoId) {
      _saveAndResetPosition();
      _positionNotifier.value = 0.0;
      seekPlatformMainVideoTo(0);
      resumePlatformMainVideo();
      return;
    }
    _navigateToVideo(next);
  }

  void _playPreviousInPlaylist() {
    if (_playlist.isEmpty || _playlistIndex <= 0) return;
    if (_isQueueBound) {
      _queueController.skipPrevious();
      return;
    }
    _selectVideoFromPlaylist(_playlistIndex - 1);
  }

  void _selectVideoFromPlaylist(int index) {
    if (index < 0 || index >= _playlist.length) return;
    if (_isQueueBound) {
      _queueController.selectAt(index);
      return;
    }
    _switchToPlaylistVideo(_playlist, index);
  }

  void _switchToPlaylistVideo(List<Video> list, int index) {
    if (index < 0 || index >= list.length) return;
    _cancelAutoplayCountdown();
    _saveAndResetPosition();
    pausePlatformMainVideo();
    unawaited(AudioPlayerController.instance.pause());
    final nextVid = list[index];
    setState(() {
      _playlist = list;
      _playlistIndex = index;
      _activeVideoId = nextVid.id;
      _video = nextVid;
      _matchedAudioTrack = null;
      _hasNote = false;
      _preparePlaybackStart();
    });
    _loadRelatedVideos(reset: true);
    UserService().addToHistory(nextVid);
    _loadVideoDetails();
    _checkAudioTrack();
    _loadNoteStatus();
  }

  void _toggleShuffle() {
    if (_isQueueBound) {
      final nextShuffle = !_isShuffle;
      setState(() => _isShuffle = nextShuffle);
      if (nextShuffle && _playlist.isNotEmpty) {
        final current = _playlist[_playlistIndex];
        final remaining = List<Video>.from(_playlist)..removeAt(_playlistIndex);
        remaining.shuffle();
        _queueController.setQueue([current, ...remaining], initialIndex: 0);
      }
      return;
    }
    setState(() {
      _isShuffle = !_isShuffle;
      if (_isShuffle && _playlist.isNotEmpty) {
        final current = _playlist[_playlistIndex];
        final remaining = List<Video>.from(_playlist)..removeAt(_playlistIndex);
        remaining.shuffle();
        _playlist = [current, ...remaining];
        _playlistIndex = 0;
      }
    });
  }

  Future<void> _loadVideoDetails() async {
    final generation = ++_videoDetailsGeneration;
    final requestedVideoId = _activeVideoId;
    AnalyticsService.instance.trackFeatureAction(
      'video_player',
      'video_play',
      metadata: {'videoId': requestedVideoId},
    );
    final shouldLoadRecommendations = _video == null;
    try {
      final response = await getWithLegacyFallback(
        _apiClient.dio, '/api/videos/$requestedVideoId', '/videos/$requestedVideoId',
      );

      if (response.statusCode == 200 && response.data != null) {
        final loaded = Video.fromJson(response.data as Map<String, dynamic>);
        if (loaded.id != requestedVideoId) return;
        if (mounted && generation == _videoDetailsGeneration) {
          setState(() {
            _video = loaded;
          });
          final fallbackDur =
              UserService.parseDurationSeconds(loaded.duration).toDouble();
          if (fallbackDur > 0 && _durationNotifier.value <= 0) {
            _durationNotifier.value = fallbackDur;
          }
        }
        if (generation != _videoDetailsGeneration) return;
        UserService().addToHistory(loaded);
        if (shouldLoadRecommendations) {
          unawaited(_loadRelatedVideos(reset: true));
        }
      }
    } catch (e) {
      debugPrint('Error loading video details: $e');
      if (generation == _videoDetailsGeneration &&
          shouldLoadRecommendations &&
          _video != null) {
        unawaited(_loadRelatedVideos(reset: true));
      }
    }
  }

  Future<void> _loadRelatedVideos({bool reset = false}) async {
    final current = _video;
    if (current == null ||
        (current.channelId.isEmpty &&
            (current.groupId == null || current.groupId!.isEmpty))) {
      return;
    }
    if (reset) {
      _relatedGeneration++;
      _isLoadingRelated = false;
      _relatedVideos = [];
      _hasMoreRelated = true;
      _relatedCursorPublishedBefore = current.publishedAt;
      _relatedCursorBeforeId = current.id;
      if (_watchScrollController.hasClients) {
        _watchScrollController.jumpTo(0);
      }
    }
    await _loadMoreRelatedVideos(_relatedGeneration);
  }

  Future<void> _loadMoreRelatedVideos(int generation) async {
    final current = _video;
    if (_isLoadingRelated || !_hasMoreRelated || current == null) return;
    _isLoadingRelated = true;
    if (mounted) setState(() {});
    try {
      final queryParams = <String, dynamic>{
        'type': 'VIDEO',
        'sort': 'latest',
        if (current.channelId.isNotEmpty) 'channelId': current.channelId,
        if (current.channelId.isEmpty && current.groupId != null)
          'groupId': current.groupId,
        'limit': _recommendationsPageSize,
        if (_relatedCursorPublishedBefore != null)
          'publishedBefore': _relatedCursorPublishedBefore!.toIso8601String(),
        if (_relatedCursorBeforeId != null) 'beforeId': _relatedCursorBeforeId,
      };

      final response = await getWithLegacyFallback(
        _apiClient.dio, '/api/videos', '/videos', queryParameters: queryParams,
      );

      if (response.statusCode == 200 && response.data != null) {
        final dynamic raw = response.data;
        final List<dynamic> list =
            raw is List ? raw : (raw['videos'] ?? raw['data'] ?? []);
        if (mounted && generation == _relatedGeneration) {
          final page = list
              .whereType<Map<String, dynamic>>()
              .where((json) => !Short.isShort(json))
              .map((json) => Video.fromJson(json))
              .where((video) => video.id != current.id && video.type != 'SHORT')
              .toList();
          final knownIds = _relatedVideos.map((video) => video.id).toSet();
          final uniquePage = page.where((video) => knownIds.add(video.id)).toList();
          setState(() {
            _relatedVideos = [..._relatedVideos, ...uniquePage];
            _hasMoreRelated = list.length == _recommendationsPageSize;
            if (page.isNotEmpty) {
              final last = page.last;
              _relatedCursorPublishedBefore = last.publishedAt;
              _relatedCursorBeforeId = last.id;
            }
          });
        }
      }
    } catch (e) {
      debugPrint('Error loading related videos: $e');
    } finally {
      if (generation == _relatedGeneration) {
        _isLoadingRelated = false;
        if (mounted) setState(() {});
      }
    }
  }

  // An explicit timestamp (including zero) takes priority over watch history.
  // Delay platform player creation so an async read cannot start playback at zero.
  void _preparePlaybackStart({double? explicitStartSeconds, bool autoPlay = true}) {
    _autoPlayCurrent = autoPlay;
    final session = ++_playbackSession;
    _playerSubtreeKey = GlobalKey(debugLabel: 'video_player_subtree');
    _isVideoActivelyPlaying = false;
    _playbackEnded = false;
    _isScrubbing = false;
    _positionDirty = false;
    _playedIntoEndZone = false;
    _seekSettleTimer?.cancel();
    _seekSettleTimer = null;
    _activeStartSeconds = explicitStartSeconds;
    _currentPositionSeconds = explicitStartSeconds ?? 0.0;
    _positionNotifier.value = _currentPositionSeconds;
    final fallbackDur =
        UserService.parseDurationSeconds(_video?.duration).toDouble();
    _durationNotifier.value = fallbackDur > 0 ? fallbackDur : 0.0;
    _waitingForStartPosition = explicitStartSeconds == null;
    if (_waitingForStartPosition) {
      unawaited(_restorePlaybackStart(_activeVideoId, session));
    }
  }

  Future<void> _restorePlaybackStart(String videoId, int session) async {
    final userService = UserService();
    var saved = 0.0;
    try {
      saved = await (widget.readSavedPosition ?? userService.getVideoPosition)(
        videoId,
      );
    } catch (_) {
      // A failed local read should not prevent playing the video.
    }
    if (!mounted || session != _playbackSession || videoId != _activeVideoId) {
      return;
    }

    final metadataDuration = UserService.parseDurationSeconds(_video?.duration);
    final duration = metadataDuration > 0
        ? metadataDuration
        : userService.videoPlaybackDurationSeconds(videoId);
    final resumeSec = VideoPlayerScreen.resumeOffset(saved, duration);
    if (resumeSec != null) {
      _currentPositionSeconds = resumeSec;
      _positionNotifier.value = resumeSec;
    }
    if (duration > 0 && _durationNotifier.value <= 0) {
      _durationNotifier.value = duration.toDouble();
    }
    setState(() {
      _activeStartSeconds = resumeSec;
      _waitingForStartPosition = false;
    });
  }

  void _onWatchScroll() {
    if (!_watchScrollController.hasClients || _isLoadingRelated || !_hasMoreRelated) return;
    if (_watchScrollController.position.extentAfter < 500) {
      _loadMoreRelatedVideos(_relatedGeneration);
    }
  }

  Future<void> _onPlaybackEnded() async {
    if (!mounted) return;
    _isVideoActivelyPlaying = false;
    _playbackEnded = true;
    final endedVideoId = _activeVideoId;
    final endedSession = _playbackSession;
    _positionSaveTimer?.cancel();
    _positionSaveTimer = null;
    _currentPositionSeconds = 0;
    _positionNotifier.value = 0.0;
    unawaited(UserService().markVideoCompleted(endedVideoId));
    if (!_isAutoplay || !_routeIsCurrent) return;
    if (_nextAutoplayVideo == null && _hasMoreRelated) {
      await _loadMoreRelatedVideos(_relatedGeneration);
    }
    if (mounted &&
        _isAutoplay &&
        _routeIsCurrent &&
        endedSession == _playbackSession &&
        _activeVideoId == endedVideoId &&
        _nextAutoplayVideo != null) {
      _startAutoplayCountdown();
    }
  }

  void _startAutoplayCountdown() {
    _cancelAutoplayCountdown();
    setState(() => _autoplayCountdown = 5);
    _autoplayCountdownTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted ||
          !_isAutoplay ||
          !_routeIsCurrent ||
          _nextAutoplayVideo == null) {
        _cancelAutoplayCountdown();
        return;
      }
      final remaining = _autoplayCountdown ?? 0;
      if (remaining <= 1) {
        _playNextNow();
      } else {
        setState(() => _autoplayCountdown = remaining - 1);
      }
    });
  }

  void _cancelAutoplayCountdown() {
    _autoplayCountdownTimer?.cancel();
    _autoplayCountdownTimer = null;
    if (_autoplayCountdown != null && mounted) {
      setState(() => _autoplayCountdown = null);
    }
  }

  int _effectiveDurationSeconds() => VideoPlayerScreen.resolveDurationSeconds(
        _video?.duration,
        _durationNotifier.value,
      );

  void _persistCurrentPosition() {
    final dur = _effectiveDurationSeconds();
    if (!VideoPlayerScreen.shouldPersistPosition(
      positionSeconds: _currentPositionSeconds,
      durationSeconds: dur,
      positionDirty: _positionDirty,
      playbackEnded: _playbackEnded,
      isPlaying: _isVideoActivelyPlaying,
      playedIntoEndZone: _playedIntoEndZone,
    )) {
      return;
    }
    _positionDirty = false;
    unawaited(UserService().saveVideoPosition(
      _activeVideoId,
      _currentPositionSeconds,
      durationSeconds: dur > 0 ? dur : null,
    ));
  }

  void _saveAndResetPosition() {
    _positionSaveTimer?.cancel();
    _positionSaveTimer = null;
    _persistCurrentPosition();
    _currentPositionSeconds = 0;
    _positionNotifier.value = 0.0;
    _isScrubbing = false;
    _positionDirty = false;
    _playedIntoEndZone = false;
    _seekSettleTimer?.cancel();
    _seekSettleTimer = null;
  }

  void _goToMoment(int i) {
    final ctx = _momentCtx;
    if (ctx == null || i < 0 || i >= ctx.moments.length) return;
    final next = ctx.withIndex(i);
    final m = next.current.moment;
    if (m.videoId == _activeVideoId) {
      setState(() => _momentCtx = next);
      _seekMainVideo(m.startSeconds.toDouble());
      resumePlatformMainVideo();
      return;
    }
    if (next.canSwitchWatch) context.pushReplacement(next.currentWatchRoute, extra: next.routeExtra());
  }

  void _replayMoment() {
    final ctx = _momentCtx;
    if (ctx == null) return;
    _seekMainVideo(ctx.current.moment.startSeconds.toDouble());
    resumePlatformMainVideo();
  }

  void _seekMainVideo(double seconds) {
    final max = _durationNotifier.value;
    final target = max > 0 ? seconds.clamp(0.0, max).toDouble() : (seconds > 0 ? seconds : 0.0);
    _seekSettleTimer?.cancel();
    _isScrubbing = false;
    _currentPositionSeconds = target;
    _positionNotifier.value = target;
    _positionDirty = true;
    final dur = _effectiveDurationSeconds();
    if (!VideoPlayerScreen.isTerminalPosition(target, dur)) {
      _playedIntoEndZone = false;
    }
    seekPlatformMainVideoTo(target);
    _seekSettleTimer = Timer(const Duration(milliseconds: 700), () {
      _seekSettleTimer = null;
    });
    _schedulePositionSave();
  }

  void _schedulePositionSave() {
    if (_positionSaveTimer != null && _positionSaveTimer!.isActive) return;
    final videoId = _activeVideoId;
    final session = _playbackSession;
    _positionSaveTimer = Timer(const Duration(seconds: 4), () {
      if (!mounted || session != _playbackSession || videoId != _activeVideoId) {
        return;
      }
      _persistCurrentPosition();
    });
  }

  Widget _buildScrubBar({required bool immersive}) {
    final tokens = context.tokens;
    final bg = immersive ? tokens.scrim : tokens.surface;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: bg,
        border: immersive
            ? null
            : Border(bottom: BorderSide(color: tokens.surfaceBorder)),
      ),
      child: Padding(
        padding: EdgeInsets.symmetric(
          horizontal: immersive ? 16 : 14,
          vertical: 4,
        ),
        child: ValueListenableBuilder<double>(
          valueListenable: _durationNotifier,
          builder: (context, durationSeconds, _) => ValueListenableBuilder<double>(
            valueListenable: _positionNotifier,
            builder: (context, positionSeconds, __) => MediaScrubBar(
              key: ValueKey(
                immersive ? 'video-scrub-bar-fullscreen' : 'video-scrub-bar',
              ),
              positionSeconds: positionSeconds,
              durationSeconds: durationSeconds,
              immersive: immersive,
              onScrubStart: (_) {
                _seekSettleTimer?.cancel();
                _seekSettleTimer = null;
                _isScrubbing = true;
              },
              onScrubUpdate: (sec) {
                _positionNotifier.value = sec;
              },
              onScrubEnd: _seekMainVideo,
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildMomentBanner() {
    final ctx = _momentCtx!;
    return MomentBanner(
      momentContext: ctx,
      onPrevious: ctx.hasPrevious ? () => _goToMoment(ctx.index - 1) : null,
      onReplay: _replayMoment,
      onNext: ctx.hasNext ? () => _goToMoment(ctx.index + 1) : null,
    );
  }

  Widget _buildMomentList() =>
      MomentListSection(momentContext: _momentCtx!, onSelect: _goToMoment);

  void _shareVideo() {
    final ctx = _momentCtx;
    final title = _video?.title;
    final url = ctx != null
        ? 'https://youtu.be/$_activeVideoId?t=${ctx.current.moment.startSeconds}'
        : DeepLinkService.video(_activeVideoId);
    final text = (title != null && title.trim().isNotEmpty)
        ? 'Watch "$title" on ${AppConfig.appName}:\n$url'
        : 'Watch on ${AppConfig.appName}:\n$url';
    Share.share(text, subject: title ?? 'Watch on ${AppConfig.appName}');
  }

  Future<void> _openInYouTubeApp() async {
    final uri = Uri.parse('https://www.youtube.com/watch?v=$_activeVideoId');
    if (await canLaunchUrl(uri)) {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    }
  }

  void _openShortsTrimmer() {
    final durationSec = _video != null
        ? Short.parseDurationInSeconds(_video!.duration).toDouble()
        : 1800.0;

    final initialPlayhead =
        _currentPositionSeconds > 0 ? _currentPositionSeconds : 60.0;

    String? channelLanguage;
    final channelId = _video?.channelId ?? '';
    if (channelId.isNotEmpty) {
      for (final ch in _channelService.channels) {
        if (ch.id == channelId &&
            ch.language != null &&
            ch.language!.isNotEmpty) {
          channelLanguage = ch.language;
          break;
        }
      }
    }

    showAdaptiveBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => ShortsTrimmerSheet(
        sourceVideoId: _activeVideoId,
        sourceVideoTitle: _video?.title ?? 'Sermon Clip',
        sourceVideoThumbnail: _video?.thumbnailUrl,
        sourceChannelId: _video?.channelId,
        sourceChannelName: _video?.channelTitle,
        sourceChannelThumbnail: _video?.channelAvatarUrl,
        language: channelLanguage,
        currentPlayheadSeconds: initialPlayhead,
        totalDurationSeconds: durationSec > 0 ? durationSec : 1800.0,
      ),
    );
  }

  void _navigateToVideo(Video video) {
    _cancelAutoplayCountdown();
    _saveAndResetPosition();
    unawaited(AudioPlayerController.instance.pause());
    final playlistIndex = _playlist.indexWhere((item) => item.id == video.id);
    if (_isQueueBound) {
      if (playlistIndex >= 0) {
        _queueController.selectAt(playlistIndex);
        return;
      }
      _isQueueBound = false;
      _queueController.removeListener(_onQueueChanged);
    }
    pausePlatformMainVideo();
    setState(() {
      if (playlistIndex >= 0) {
        _playlistIndex = playlistIndex;
      } else {
        _playlist = [];
        _playlistIndex = 0;
      }
      _activeVideoId = video.id;
      _video = video;
      _matchedAudioTrack = null;
      _hasNote = false;
      _preparePlaybackStart();
    });
    _loadRelatedVideos(reset: true);
    _loadVideoDetails();
    _checkAudioTrack();
    _loadNoteStatus();
  }


  void _enterFullScreen() {
    _portraitExitCooldownTimer?.cancel();
    _portraitExitCooldownTimer = null;
    _isLockingPortraitForExit = false;
    setState(() {
      _isFullScreen = true;
      _userExitedFullscreen = false;
    });
  }

  void _exitFullScreen({required bool isPhone}) {
    _portraitExitCooldownTimer?.cancel();
    _portraitExitCooldownTimer = null;

    if (!isPhone) {
      // On tablets / desktop, exiting fullscreen must not force portrait lock.
      _isLockingPortraitForExit = false;
      setState(() {
        _isFullScreen = false;
        _userExitedFullscreen = false;
      });
      SystemChrome.setPreferredOrientations(DeviceOrientation.values);
      return;
    }

    // On phones, temporarily lock portrait while keeping _userExitedFullscreen
    // latched across the cooldown so sensor-based landscape auto-fullscreen
    // does not immediately re-trigger.
    _isLockingPortraitForExit = true;
    setState(() {
      _isFullScreen = false;
      _userExitedFullscreen = true;
    });
    SystemChrome.setPreferredOrientations([
      DeviceOrientation.portraitUp,
      DeviceOrientation.portraitDown,
    ]);
    _portraitExitCooldownTimer = Timer(const Duration(milliseconds: 500), () {
      if (!mounted) return;
      SystemChrome.setPreferredOrientations(DeviceOrientation.values);
      _isLockingPortraitForExit = false;
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    if (_isQueueBound) {
      _queueController.removeListener(_onQueueChanged);
    }
    _positionSaveTimer?.cancel();
    _seekSettleTimer?.cancel();
    _autoplayCountdownTimer?.cancel();
    _portraitExitCooldownTimer?.cancel();
    _positionNotifier.dispose();
    _durationNotifier.dispose();
    _watchScrollController
      ..removeListener(_onWatchScroll)
      ..dispose();
    _persistCurrentPosition();
    SystemChrome.setPreferredOrientations(DeviceOrientation.values);
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final orientation = MediaQuery.orientationOf(context);
    final screenClass = ScreenClass.of(context);
    final size = MediaQuery.sizeOf(context);
    final isPhone = size.shortestSide < 600;
    // On native mobile phones, rotating to landscape automatically enters fullscreen.
    // On tablets, web, and desktop, landscape is normal orientation and renders
    // the two-column YouTube layout.
    final isPhoneLandscape = isPhone && orientation == Orientation.landscape;
    // When the device returns to portrait after any programmatic exit cooldown
    // completes, clear the "user exited" gate so the next landscape rotation
    // can auto-enter fullscreen again.
    if (!isPhoneLandscape &&
        _userExitedFullscreen &&
        !_isLockingPortraitForExit) {
      // Schedule outside build to avoid setState-during-build.
      SchedulerBinding.instance.addPostFrameCallback((_) {
        if (mounted && !_isLockingPortraitForExit) {
          setState(() => _userExitedFullscreen = false);
        }
      });
    }
    // Auto-enter fullscreen on phone landscape ONLY when the user hasn't
    // explicitly exited fullscreen during the current landscape session.
    final isFullscreen = _isFullScreen ||
        (!kIsWeb && isPhoneLandscape && !_userExitedFullscreen);

    Widget layout(BuildContext context, Widget player) {
      final tokens = context.tokens;
      // KeyedSubtree guarantees that Flutter will NEVER tear down the native
      // WebView / HtmlElementView when switching between fullscreen and normal trees.
      final persistentPlayer = KeyedSubtree(
        key: _playerSubtreeKey,
        child: player,
      );
      final playerSurface = _buildPlayerSurface(context, persistentPlayer);

      if (isFullscreen) {
        return PopScope(
          canPop: !isFullscreen,
          onPopInvokedWithResult: (didPop, result) {
            if (!didPop && isFullscreen) {
              _exitFullScreen(isPhone: isPhone);
            }
          },
          child: Scaffold(
            backgroundColor: tokens.scrim,
            body: SafeArea(
              top: false,
              bottom: true,
              child: Column(
                children: [
                  Expanded(child: playerSurface),
                  _buildScrubBar(immersive: true),
                ],
              ),
            ),
          ),
        );
      }

      return Scaffold(
        // Top bar removed
        body: SafeArea(
          top: true,
          bottom: true,
          child: screenClass.isCompact
              ? _buildCompactLayout(context, playerSurface)
              : SingleChildScrollView(
                  controller: _watchScrollController,
                  child: _buildExpandedLayout(context, playerSurface),
                ),
        ),
      );
    }

    if (_waitingForStartPosition) {
      return layout(
        context,
        ColoredBox(
          color: context.tokens.scrim,
          child: const Center(
            child: CircularProgressIndicator(
              key: ValueKey('video-playback-reading-position'),
            ),
          ),
        ),
      );
    }

    final videoId = _activeVideoId;
    final session = _playbackSession;
    bool isCurrent() => mounted && session == _playbackSession;

    return KeyedSubtree(
      // A new item gets a fresh wrapper even if its position resolves before
      // the next frame. Old platform events cannot be attributed to this item.
      key: ValueKey('video-playback-session-$session'),
      child: buildPlatformVideoPlayer(
        videoId: videoId,
        startSeconds: _activeStartSeconds,
        autoPlay: _autoPlayCurrent,
        isFullScreen: isFullscreen,
        onToggleFullScreen: () {
          if (!isCurrent()) return;
          if (isFullscreen) {
            _exitFullScreen(isPhone: isPhone);
          } else {
            _enterFullScreen();
          }
        },
        onPlaybackStateChanged: (isPlaying) {
          if (!isCurrent()) return;
          _isVideoActivelyPlaying = isPlaying;
          if (isPlaying) _playbackEnded = false;
        },
        onPositionChanged: (pos) {
          if (!isCurrent() || _playbackEnded) return;
          if (_isScrubbing || _seekSettleTimer != null) return;
          final sec = pos.inMilliseconds / 1000.0;
          _currentPositionSeconds = sec;
          _positionNotifier.value = sec;
          if (sec > 0 || _isVideoActivelyPlaying) {
            _positionDirty = true;
          }
          if (_isVideoActivelyPlaying &&
              VideoPlayerScreen.isTerminalPosition(sec, _effectiveDurationSeconds())) {
            _playedIntoEndZone = true;
          }
          _schedulePositionSave();
        },
        onDurationChanged: (dur) {
          if (!isCurrent()) return;
          final sec = dur.inMilliseconds / 1000.0;
          if (sec > 0) {
            _durationNotifier.value = sec;
          }
        },
        onEnded: () {
          if (isCurrent()) unawaited(_onPlaybackEnded());
        },
        builder: layout,
      ),
    );
  }

  void _minimizeVideo() {
    final router = GoRouter.of(context);
    VideoMiniPlayerController.instance.minimize(
      videoId: _activeVideoId,
      video: _video,
      position: _currentPositionSeconds,
      isPlaying: _isVideoActivelyPlaying,
      playlist: _playlist.isEmpty ? null : _playlist,
      playlistTitle: widget.playlistTitle,
      playlistIndex: _playlistIndex,
    );
    pausePlatformMainVideo();
    if (router.canPop()) {
      router.pop();
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (router.state.uri.path.startsWith('/watch/')) {
          router.go('/feed');
        }
      });
    } else {
      router.go('/feed');
    }
  }

  Widget _buildMinimizeButton() => Align(
    alignment: Alignment.centerRight,
    child: TextButton.icon(
      key: const ValueKey('minimize-video'),
      onPressed: _minimizeVideo,
      icon: const Icon(Icons.picture_in_picture_alt_rounded),
      label: const Text('Minimize player'),
    ),
  );

  // ── Compact (Phone Portrait) Layout ────────────────────────────────────────
  Widget _buildCompactLayout(BuildContext context, Widget player) {
    final tokens = context.tokens;
    return CustomScrollView(
      controller: _watchScrollController,
      slivers: [
        SliverToBoxAdapter(
          child: AspectRatio(
            aspectRatio: 16 / 9,
            child: Container(
              color: tokens.scrim,
              child: player,
            ),
          ),
        ),
        SliverToBoxAdapter(child: _buildScrubBar(immersive: false)),
        if (isVideoMiniPlayerEnabled(
          isWeb: widget.isWebOverride ?? kIsWeb,
        ))
          SliverToBoxAdapter(child: _buildMinimizeButton()),
              SliverToBoxAdapter(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const SizedBox(height: 12),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 14),
                      child: _buildTitle(context, fontSize: 16),
                    ),
                    const SizedBox(height: 6),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 14),
                      child: _buildViewsAndDate(context),
                    ),
                    const SizedBox(height: 12),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 14),
                      child: _buildChannelInfo(context),
                    ),
                    const SizedBox(height: 12),
                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      padding: const EdgeInsets.symmetric(horizontal: 14),
                      child: _buildActionButtons(context),
                    ),
                    const SizedBox(height: 12),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 14),
                      child: _buildDescriptionCard(context),
                    ),
                    const SizedBox(height: 14),
                    if (_momentCtx != null)
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 14),
                        child: Column(children: [
                          _buildMomentBanner(),
                          const SizedBox(height: 12),
                          _buildMomentList(),
                          const SizedBox(height: 14),
                        ]),
                      ),
                    if (_playlist.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 4,
                        ),
                        child: _buildPlaylistWidget(
                          context,
                          scrollableList: false,
                        ),
                      ),
                    _buildRelatedHeader(context),
                  ],
                ),
              ),
              ..._relatedSlivers(context),
        const SliverToBoxAdapter(child: SizedBox(height: 32)),
      ],
    );
  }

  // ── Real YouTube Desktop / Tablet (Medium & Expanded) Layout ───────────────
  Widget _buildExpandedLayout(BuildContext context, Widget player) {
    final tokens = context.tokens;
    final screenClass = ScreenClass.of(context);
    final isExpanded = screenClass == ScreenClass.expanded;
    final sidebarWidth = isExpanded ? 380.0 : 240.0;
    final outerPadding = isExpanded ? 24.0 : 16.0;

    return Center(
      child: MaxWidthBox(
        maxWidth: 1680,
        padding: EdgeInsets.symmetric(horizontal: outerPadding, vertical: 16),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Center(
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 1280),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          AspectRatio(
                            aspectRatio: 16 / 9,
                            child: ClipRRect(
                              borderRadius: const BorderRadius.vertical(
                                top: Radius.circular(12),
                              ),
                              child: Container(
                                color: tokens.scrim,
                                child: player,
                              ),
                            ),
                          ),
                          ClipRRect(
                            borderRadius: const BorderRadius.vertical(
                              bottom: Radius.circular(12),
                            ),
                            child: _buildScrubBar(immersive: false),
                          ),
                        ],
                      ),
                    ),
                  ),
                  if (isVideoMiniPlayerEnabled(
                    isWeb: widget.isWebOverride ?? kIsWeb,
                  ))
                    _buildMinimizeButton(),
                  const SizedBox(height: 14),
                  _buildTitle(context, fontSize: 20),
                  const SizedBox(height: 8),
                  _buildViewsAndDate(context),
                  const SizedBox(height: 8),
                  _buildDesktopChannelAndActionsRow(context),
                  const SizedBox(height: 16),
                  _buildDescriptionCard(context),
                  const SizedBox(height: 24),
                ],
              ),
            ),
            SizedBox(width: outerPadding),
            SizedBox(
              width: sidebarWidth,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (_momentCtx != null) ...[
                    _buildMomentBanner(),
                    const SizedBox(height: 12),
                    _buildMomentList(),
                    const SizedBox(height: 16),
                  ],
                  if (_playlist.isNotEmpty) ...[
                    _buildPlaylistWidget(context),
                    const SizedBox(height: 16),
                  ],
                  _buildRelatedHeader(context),
                  ..._relatedCards(context),
                  const SizedBox(height: 32),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  // ── Desktop Channel & Actions Row ──────────────────────────────────────────
  Widget _buildDesktopChannelAndActionsRow(BuildContext context) {
    final channelWidget = _buildChannelInfo(context);
    final actionsWidget = _buildActionButtons(context);

    return LayoutBuilder(
      builder: (context, constraints) {
        if (ScreenClass.ofWidth(constraints.maxWidth) != ScreenClass.compact) {
          return Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Expanded(child: channelWidget),
              const SizedBox(width: 16),
              Flexible(
                child: Align(
                  alignment: Alignment.centerRight,
                  child: SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: actionsWidget,
                  ),
                ),
              ),
            ],
          );
        }

        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            channelWidget,
            const SizedBox(height: 12),
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: actionsWidget,
            ),
          ],
        );
      },
    );
  }

  // ── Video Title ────────────────────────────────────────────────────────────
  Widget _buildTitle(BuildContext context, {required double fontSize}) {
    return Text(
      _video?.title ?? 'Loading video...',
      style: TextStyle(
        fontSize: fontSize,
        fontWeight: FontWeight.bold,
        height: 1.28,
        color: context.tokens.onSurface,
      ),
    );
  }

  // ── Views & Upload Date ────────────────────────────────────────────────────
  Widget _buildViewsAndDate(BuildContext context) {
    final tokens = context.tokens;
    return Wrap(
      spacing: 6,
      runSpacing: 2,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        Text(
          '${Formatters.formatViews(_video?.viewCount ?? 0)} views',
          style: TextStyle(
            color: tokens.onSurfaceMuted,
            fontSize: 12,
            fontWeight: FontWeight.w500,
          ),
        ),
        if (_video?.publishedAt != null)
          Text(
            '•  ${Formatters.formatTimeAgo(_video!.publishedAt)}',
            style: TextStyle(
              color: tokens.onSurfaceMuted,
              fontSize: 12,
              fontWeight: FontWeight.w500,
            ),
          ),
      ],
    );
  }

  // ── Channel Info Header ────────────────────────────────────────────────────
  Widget _buildChannelInfo(BuildContext context) {
    final tokens = context.tokens;
    return AnimatedBuilder(
      animation: _channelService,
      builder: (context, _) {
        final isSubscribed = _video?.channelId.isNotEmpty == true &&
            _channelService.subscribedChannelIds.contains(_video!.channelId);

        return Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Expanded(
              child: InkWell(
                onTap: () {
                  if (_video?.channelId.isNotEmpty == true) {
                    Navigator.push(
                      context,
                      MaterialPageRoute(
                        builder: (context) => ChannelDetailScreen(channelId: _video!.channelId),
                      ),
                    );
                  }
                },
                borderRadius: BorderRadius.circular(8),
                child: Row(
                  children: [
                    ChannelAvatar(
                      avatarUrl: _video?.channelAvatarUrl,
                      channelTitle: _video?.channelTitle ?? 'Channel',
                      radius: 19,
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            _video?.channelTitle ?? 'Channel',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                                fontWeight: FontWeight.bold, fontSize: 13),
                          ),
                          if (_video?.groupName != null &&
                              _video!.groupName!.isNotEmpty)
                            Text(
                              _video!.groupName!,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                color: context.accent,
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                              ),
                            )
                          else if (_video?.subscriberCount != null)
                            Text(
                              '${Formatters.formatSubscribers(_video!.subscriberCount)} subscribers',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                color: tokens.onSurfaceMuted,
                                fontSize: 13,
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
            if (_video?.channelId.isNotEmpty == true) ...[
              const SizedBox(width: 8),

              // Follow Button
              ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor:
                      isSubscribed ? tokens.surfaceVariant : context.accent,
                  foregroundColor:
                      isSubscribed ? tokens.onSurface : tokens.onAccent,
                  elevation: 0,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(20),
                  ),
                  padding:
                      const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  minimumSize: const Size(0, 40),
                  tapTargetSize: MaterialTapTargetSize.padded,
                ),
                onPressed: () {
                  if (_video?.channelId.isNotEmpty == true) {
                    _channelService.toggleFollow(_video!.channelId);
                  }
                },
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      isSubscribed ? Icons.check : Icons.add,
                      size: 15,
                    ),
                    const SizedBox(width: 4),
                    Text(
                      isSubscribed ? 'Following' : 'Follow',
                      style: const TextStyle(
                          fontSize: 13, fontWeight: FontWeight.bold),
                    ),
                  ],
                ),
              ),
            ],
          ],
        );
      },
    );
  }

  // ── Action Buttons (Favourite, Clip, Share, Save, YouTube) ─────────────────
  Widget _buildActionButtons(BuildContext context) {
    return AnimatedBuilder(
      animation: Listenable.merge([
        UserService(),
        UserSyncService.instance,
        WatchLaterService.instance,
        PlaylistService.instance,
      ]),
      builder: (context, _) {
        final targetId = _video?.id ?? _activeVideoId;
        final isShort = _video?.type == 'SHORT';
        final favouriteItemType = isShort
            ? UserSyncService.favouriteShortType
            : UserSyncService.favouriteVideoType;
        final isFavourite = targetId.isNotEmpty &&
            (isShort
                ? UserSyncService.instance
                    .isFavourite(favouriteItemType, targetId)
                : UserService().isVideoFavourite(targetId));
        final isSaved = targetId.isNotEmpty &&
            (WatchLaterService.instance.isWatchLater(targetId) ||
                PlaylistService.instance.isVideoInAnyPlaylist(targetId));
        return VideoActionBar(
          isFavourite: isFavourite,
          isSaved: isSaved,
          onToggleFavourite: () async {
            if (targetId.isEmpty) return;
            final messenger = ScaffoldMessenger.of(context);
            final nextFavourite = !isFavourite;
            if (!isShort) {
              await UserService()
                  .setVideoFavourite(targetId, nextFavourite, video: _video);
              messenger.hideCurrentSnackBar();
              messenger.showSnackBar(
                SnackBar(
                  content: Text(
                    nextFavourite
                        ? 'Saved to Favourites'
                        : 'Removed from Favourites',
                  ),
                  duration: const Duration(seconds: 2),
                  behavior: SnackBarBehavior.floating,
                ),
              );
              return;
            }
            if (UserSyncService.instance.activeUserId == null) {
              messenger.showSnackBar(
                const SnackBar(
                  content: Text('Sign in to save favourite videos'),
                  duration: Duration(seconds: 2),
                  behavior: SnackBarBehavior.floating,
                ),
              );
              return;
            }
            await UserSyncService.instance.setFavourite(
              itemType: favouriteItemType,
              itemId: targetId,
              favourite: nextFavourite,
            );
            messenger.hideCurrentSnackBar();
            messenger.showSnackBar(
              SnackBar(
                content: Text(
                  nextFavourite
                      ? 'Saved to Favourites'
                      : 'Removed from Favourites',
                ),
                duration: const Duration(seconds: 2),
                behavior: SnackBarBehavior.floating,
              ),
            );
          },
          matchedAudioTrack: _matchedAudioTrack,
          onListenAudio: _matchedAudioTrack == null
              ? null
              : () {
                  final pos = _currentPositionSeconds.toInt();
                  _isVideoActivelyPlaying = false;
                  pausePlatformMainVideo();
                  AudioPlayerController.instance.playTrack(
                    _matchedAudioTrack!,
                    resumePositionSec: pos,
                  );
                  FullAudioPlayerSheet.show(context);
                },
          onClip: _openShortsTrimmer,
          onNote: _openNoteEditor,
          hasNote: _hasNote,
          onShare: _shareVideo,
          onAskAi: () => AiSearchLauncher.launchVideoSummary(
            context,
            videoId: _activeVideoId,
            title: _video?.title,
          ),
          shareLabel: _momentCtx != null
              ? 'Share at ${formatMomentTime(_momentCtx!.current.moment.startSeconds)}'
              : 'Share',
          onSave: () {
            if (_video != null) {
              SaveToPlaylistSheet.show(
                context,
                video: _video!,
              );
            }
          },
          onOpenYouTube: _openInYouTubeApp,
        );
      },
    );
  }

  // ── Description Box ────────────────────────────────────────────────────────
  Widget _buildDescriptionCard(BuildContext context) {
    final tokens = context.tokens;
    final description = _video?.description;
    final hasDescription = description != null && description.isNotEmpty;

    return InkWell(
      onTap: hasDescription
          ? () =>
              setState(() => _isDescriptionExpanded = !_isDescriptionExpanded)
          : null,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: tokens.surfaceVariant,
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Wrap(
              spacing: 8,
              runSpacing: 4,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(
                  '${Formatters.formatViews(_video?.viewCount ?? 0)} views',
                  style: const TextStyle(
                      fontWeight: FontWeight.bold, fontSize: 13),
                ),
                if (_video?.publishedAt != null)
                  Text(
                    '•  ${Formatters.formatTimeAgo(_video!.publishedAt)}',
                    style: const TextStyle(
                        fontWeight: FontWeight.bold, fontSize: 13),
                  ),
                if (_video?.category != null && _video!.category!.isNotEmpty)
                  Text(
                    '•  ${_video!.category}',
                    style: TextStyle(
                      color: tokens.onSurfaceMuted,
                      fontSize: 12,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
              ],
            ),
            if (hasDescription) ...[
              const SizedBox(height: 8),
              Text(
                description,
                maxLines: _isDescriptionExpanded ? null : 3,
                overflow: _isDescriptionExpanded ? null : TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 13,
                  height: 1.4,
                  color: tokens.onSurface,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                _isDescriptionExpanded ? 'Show less' : '...more',
                style:
                    const TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
              ),
            ],
          ],
        ),
      ),
    );
  }

  // ── Playlist Widget ────────────────────────────────────────────────────────
  Widget _buildPlaylistWidget(
    BuildContext context, {
    bool scrollableList = true,
  }) {
    return YouTubePlaylistWidget(
      title: _isQueueBound
          ? 'Play Now'
          : (widget.playlistTitle ?? 'Playlist'),
      playlist: _playlist,
      currentIndex: _playlistIndex,
      onSelectVideo: _selectVideoFromPlaylist,
      onPrevious: _playPreviousInPlaylist,
      onNext: _playNextInPlaylist,
      loopMode: _loopMode,
      onToggleLoop: (mode) => setState(() => _loopMode = mode),
      isShuffle: _isShuffle,
      onToggleShuffle: _toggleShuffle,
      isAutoplay: _isAutoplay,
      onToggleAutoplay: _setAutoplay,
      onRemoveVideo: _isQueueBound ? _queueController.removeAt : null,
      onClear: _isQueueBound ? _queueController.clear : null,
      onSaveAsPlaylist: _isQueueBound ? _openSaveQueueAsPlaylistDialog : null,
      scrollableList: scrollableList,
    );
  }

  Future<void> _openSaveQueueAsPlaylistDialog() async {
    if (_playlist.isEmpty) return;
    final name = await showDialog<String>(
      context: context,
      builder: (_) => const _SaveQueuePlaylistDialog(),
    );
    if (name == null || name.isEmpty || !mounted) return;

    final videos = List<Video>.of(_playlist);
    if (videos.isEmpty) return;

    final created = await _playlistService.createPlaylistWithVideos(
      name,
      videos: videos,
    );
    if (!mounted) return;
    ScaffoldMessenger.maybeOf(context)?.showSnackBar(
      SnackBar(
        content: Text(
          'Saved "${created.title}" (${created.videoCount} videos)',
        ),
        behavior: SnackBarBehavior.floating,
        duration: const Duration(seconds: 2),
      ),
    );
  }

  Widget _buildRelatedHeader(BuildContext context) {
    final tokens = context.tokens;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
      child: Row(
        children: [
          Expanded(
            child: Text(
              'Up Next',
              style: TextStyle(
                fontWeight: FontWeight.bold,
                fontSize: 16,
                color: tokens.onSurface,
              ),
            ),
          ),
          if (_playlist.isEmpty) ...[
            const Text('Autoplay', style: TextStyle(fontSize: 12)),
            Switch(
              value: _isAutoplay,
              onChanged: _setAutoplay,
              materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
            ),
          ],
        ],
      ),
    );
  }

  List<Widget> _relatedSlivers(BuildContext context) {
    if (_relatedVideos.isEmpty && _isLoadingRelated) {
      return const [
        SliverToBoxAdapter(
          child: Padding(
            padding: EdgeInsets.all(16),
            child: Center(child: CircularProgressIndicator()),
          ),
        ),
      ];
    }
    if (_relatedVideos.isEmpty) {
      return const [
        SliverToBoxAdapter(
          child: Padding(
            padding: EdgeInsets.all(16),
            child: Center(child: Text('No more videos from this channel.')),
          ),
        ),
      ];
    }
    return [
      SliverList.builder(
        itemCount: _relatedVideos.length,
        itemBuilder: (context, index) {
          final video = _relatedVideos[index];
          return RecommendationVideoCard(
            key: ValueKey(video.id),
            video: video,
            onTap: () => _navigateToVideo(video),
          );
        },
      ),
      if (_isLoadingRelated)
        const SliverToBoxAdapter(
          child: Padding(
            padding: EdgeInsets.all(16),
            child: Center(child: CircularProgressIndicator()),
          ),
        ),
      if (!_hasMoreRelated)
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Center(
              child: Text(
                'You’re all caught up',
                style: TextStyle(color: context.tokens.onSurfaceMuted),
              ),
            ),
          ),
        ),
    ];
  }

  List<Widget> _relatedCards(BuildContext context) {
    if (_relatedVideos.isEmpty && _isLoadingRelated) {
      return const [
        Padding(
          padding: EdgeInsets.all(16),
          child: Center(child: CircularProgressIndicator()),
        ),
      ];
    }
    if (_relatedVideos.isEmpty) {
      return const [
        Padding(
          padding: EdgeInsets.all(16),
          child: Center(child: Text('No more videos from this channel.')),
        ),
      ];
    }
    return [
      ..._relatedVideos.map((video) => RecommendationVideoCard(
            video: video,
            onTap: () => _navigateToVideo(video),
          )),
      if (_isLoadingRelated)
        const Padding(
          padding: EdgeInsets.all(16),
          child: Center(child: CircularProgressIndicator()),
        ),
      if (!_hasMoreRelated)
        Padding(
          padding: const EdgeInsets.all(16),
          child: Center(
            child: Text(
              'You’re all caught up',
              style: TextStyle(color: context.tokens.onSurfaceMuted),
            ),
          ),
        ),
    ];
  }

  Widget _buildPlayerSurface(BuildContext context, Widget player) {
    final tokens = context.tokens;
    if (_autoplayCountdown == null) return player;
    final nextVideo = _nextAutoplayVideo;
    if (nextVideo == null) return player;
    return Stack(
      fit: StackFit.expand,
      children: [
        player,
        ColoredBox(
          color: tokens.scrim.withValues(alpha: 0.82),
          child: Center(
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    'Up next in $_autoplayCountdown seconds',
                    style: TextStyle(color: tokens.onScrimMuted),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    nextVideo.title,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      color: tokens.onScrim,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 8,
                    children: [
                      OutlinedButton(
                        onPressed: _cancelAutoplayCountdown,
                        child: Text('Cancel', style: TextStyle(color: tokens.onScrim)),
                      ),
                      FilledButton(
                        onPressed: _playNextNow,
                        child: const Text('Play now'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _SaveQueuePlaylistDialog extends StatefulWidget {
  const _SaveQueuePlaylistDialog();

  @override
  State<_SaveQueuePlaylistDialog> createState() =>
      _SaveQueuePlaylistDialogState();
}

class _SaveQueuePlaylistDialogState extends State<_SaveQueuePlaylistDialog> {
  final TextEditingController _nameController = TextEditingController();

  @override
  void dispose() {
    _nameController.dispose();
    super.dispose();
  }

  void _submit() {
    final trimmed = _nameController.text.trim();
    if (trimmed.isEmpty) return;
    Navigator.of(context).pop(trimmed);
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Save Queue as Playlist'),
      content: SingleChildScrollView(
        child: TextField(
          controller: _nameController,
          autofocus: true,
          textInputAction: TextInputAction.done,
          onSubmitted: (_) => _submit(),
          decoration: const InputDecoration(
            labelText: 'Playlist name',
            hintText: 'e.g. Sunday Watch Queue',
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: _submit,
          child: const Text('Save'),
        ),
      ],
    );
  }
}
