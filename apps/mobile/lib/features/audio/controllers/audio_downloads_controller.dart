import 'package:flutter/foundation.dart';

import '../models/audio_series.dart';
import '../models/audio_track.dart';
import '../services/audio_download_service.dart';
import '../services/audio_local_library.dart';

/// Immutable snapshot of all audio download state exposed by
/// [AudioDownloadsController].
@immutable
class AudioDownloadsState {
  final List<AudioDownloadEntry> downloadedTracks;
  final List<AudioDownloadEntry> activeJobs;
  final List<AudioDownloadEntry> pausedJobs;
  final List<AudioDownloadEntry> failedJobs;
  final int totalBytes;
  final bool isSupportedOnPlatform;
  final bool isReconciling;

  /// Non-null when the user requested deleting a track that is currently
  /// playing and no playback-pause callback was supplied, signaling the UI to
  /// prompt `"Pause playback and remove download"`.
  final String? pendingActiveDeleteTrackId;

  const AudioDownloadsState({
    this.downloadedTracks = const [],
    this.activeJobs = const [],
    this.pausedJobs = const [],
    this.failedJobs = const [],
    this.totalBytes = 0,
    this.isSupportedOnPlatform = !kIsWeb,
    this.isReconciling = false,
    this.pendingActiveDeleteTrackId,
  });

  bool get hasDownloads => downloadedTracks.isNotEmpty;
  bool get hasActiveJobs => activeJobs.isNotEmpty;
  bool get hasPausedJobs => pausedJobs.isNotEmpty;
  bool get hasFailedJobs => failedJobs.isNotEmpty;

  AudioDownloadsState copyWith({
    List<AudioDownloadEntry>? downloadedTracks,
    List<AudioDownloadEntry>? activeJobs,
    List<AudioDownloadEntry>? pausedJobs,
    List<AudioDownloadEntry>? failedJobs,
    int? totalBytes,
    bool? isSupportedOnPlatform,
    bool? isReconciling,
    String? pendingActiveDeleteTrackId,
    bool clearPendingActiveDelete = false,
  }) {
    return AudioDownloadsState(
      downloadedTracks: downloadedTracks ?? this.downloadedTracks,
      activeJobs: activeJobs ?? this.activeJobs,
      pausedJobs: pausedJobs ?? this.pausedJobs,
      failedJobs: failedJobs ?? this.failedJobs,
      totalBytes: totalBytes ?? this.totalBytes,
      isSupportedOnPlatform:
          isSupportedOnPlatform ?? this.isSupportedOnPlatform,
      isReconciling: isReconciling ?? this.isReconciling,
      pendingActiveDeleteTrackId: clearPendingActiveDelete
          ? null
          : (pendingActiveDeleteTrackId ?? this.pendingActiveDeleteTrackId),
    );
  }
}

/// Controller exposing immutable [AudioDownloadsState] and lifecycle controls
/// (`pause`, `resume`, `retry`, `cancel`, `deleteDownload`) over
/// [AudioDownloadService].
class AudioDownloadsController extends ChangeNotifier {
  final AudioDownloadService _service;
  final Future<void> Function(String trackId)? _onBeforeDeleteActiveTrack;

  AudioDownloadsState _state;
  bool _isDisposed = false;

  AudioDownloadsController({
    AudioDownloadService? downloadService,
    Future<void> Function(String trackId)? onBeforeDeleteActiveTrack,
  })  : _service = downloadService ?? AudioDownloadService.instance,
        _onBeforeDeleteActiveTrack = onBeforeDeleteActiveTrack,
        _state = AudioDownloadsState(
          isSupportedOnPlatform:
              (downloadService ?? AudioDownloadService.instance)
                  .isSupportedOnPlatform,
        ) {
    _service.addListener(_projectFromService);
    _projectFromService();
  }

  AudioDownloadsState get state => _state;

  void _notifySafe() {
    if (!_isDisposed) notifyListeners();
  }

  void _projectFromService() {
    if (_isDisposed) return;

    final supported = _service.isSupportedOnPlatform;
    if (!supported) {
      _state = _state.copyWith(
        downloadedTracks: const [],
        activeJobs: const [],
        pausedJobs: const [],
        failedJobs: const [],
        totalBytes: 0,
        isSupportedOnPlatform: false,
      );
      _notifySafe();
      return;
    }

    final downloaded = <AudioDownloadEntry>[];
    final active = <AudioDownloadEntry>[];
    final paused = <AudioDownloadEntry>[];
    final failed = <AudioDownloadEntry>[];
    var totalBytes = 0;

    for (final entry in _service.entries.values) {
      switch (entry.status) {
        case AudioDownloadStatus.completed:
          downloaded.add(entry);
          totalBytes +=
              entry.bytesTotal > 0 ? entry.bytesTotal : entry.bytesReceived;
          break;
        case AudioDownloadStatus.downloading:
        case AudioDownloadStatus.queued:
          active.add(entry);
          break;
        case AudioDownloadStatus.paused:
          paused.add(entry);
          break;
        case AudioDownloadStatus.failed:
          failed.add(entry);
          break;
        case AudioDownloadStatus.idle:
          break;
      }
    }

    _state = _state.copyWith(
      downloadedTracks: List.unmodifiable(downloaded),
      activeJobs: List.unmodifiable(active),
      pausedJobs: List.unmodifiable(paused),
      failedJobs: List.unmodifiable(failed),
      totalBytes: totalBytes,
      isSupportedOnPlatform: true,
    );
    _notifySafe();
  }

  /// Runs off-UI-thread startup reconciliation between persisted download
  /// records and the local filesystem.
  Future<AudioReconciliationResult> reconcileOnStartup() async {
    if (!_service.isSupportedOnPlatform) {
      return const AudioReconciliationResult();
    }
    _state = _state.copyWith(isReconciling: true);
    _notifySafe();
    try {
      return await _service.reconcileOnStartup();
    } finally {
      _state = _state.copyWith(isReconciling: false);
      _projectFromService();
    }
  }

  Future<void> downloadTrack(AudioTrack track, {AudioSeries? series}) async {
    if (!_service.isSupportedOnPlatform) return;
    await _service.downloadTracks([track], series: series);
  }

  Future<void> downloadTracks(
    List<AudioTrack> tracks, {
    AudioSeries? series,
  }) async {
    if (!_service.isSupportedOnPlatform) return;
    await _service.downloadTracks(tracks, series: series);
  }

  Future<void> pause(String trackId) async {
    if (!_service.isSupportedOnPlatform) return;
    await _service.pauseDownload(trackId);
  }

  Future<void> resume(String trackId) async {
    if (!_service.isSupportedOnPlatform) return;
    await _service.resumeDownload(trackId);
  }

  Future<void> retry(String trackId) async {
    if (!_service.isSupportedOnPlatform) return;
    await _service.retryDownload(trackId);
  }

  Future<void> retryAllFailed() async {
    if (!_service.isSupportedOnPlatform) return;
    await _service.retryAllFailed();
  }

  Future<void> cancel(String trackId) async {
    if (!_service.isSupportedOnPlatform) return;
    await _service.cancelDownload(trackId);
  }

  Future<void> cancelPending() async {
    if (!_service.isSupportedOnPlatform) return;
    await _service.cancelPending();
  }

  /// Deletes a downloaded track file.
  ///
  /// When [isCurrentlyPlaying] is `true`, playback must be paused and unloaded
  /// before deleting the open file handle:
  /// - If [onPauseActivePlayback] or the constructor's
  ///   `onBeforeDeleteActiveTrack` callback is provided, it is awaited first,
  ///   then the file is deleted and the registry is removed only after
  ///   filesystem deletion succeeds.
  /// - If neither callback is provided, sets [AudioDownloadsState.pendingActiveDeleteTrackId]
  ///   and returns `false` so the caller can prompt `"Pause playback and remove
  ///   download"` without deleting an open file.
  Future<bool> deleteDownload(
    String trackId, {
    bool isCurrentlyPlaying = false,
    Future<void> Function()? onPauseActivePlayback,
  }) async {
    if (!_service.isSupportedOnPlatform) return false;

    if (isCurrentlyPlaying) {
      if (onPauseActivePlayback != null) {
        await onPauseActivePlayback();
      } else if (_onBeforeDeleteActiveTrack != null) {
        await _onBeforeDeleteActiveTrack(trackId);
      } else {
        _state = _state.copyWith(pendingActiveDeleteTrackId: trackId);
        _notifySafe();
        return false;
      }
    }

    if (_state.pendingActiveDeleteTrackId == trackId) {
      _state = _state.copyWith(clearPendingActiveDelete: true);
    }

    return _service.deleteDownload(trackId);
  }

  void clearPendingActiveDelete() {
    if (_state.pendingActiveDeleteTrackId == null) return;
    _state = _state.copyWith(clearPendingActiveDelete: true);
    _notifySafe();
  }

  Future<void> removeAll() async {
    if (!_service.isSupportedOnPlatform) return;
    await _service.removeAll();
  }

  @override
  void dispose() {
    _isDisposed = true;
    _service.removeListener(_projectFromService);
    super.dispose();
  }
}
