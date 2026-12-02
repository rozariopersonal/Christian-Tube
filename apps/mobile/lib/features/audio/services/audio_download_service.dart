import 'dart:async';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

import '../models/audio_series.dart';
import '../models/audio_track.dart';
import 'audio_local_library.dart';
import 'audio_local_store.dart';

/// Status of a single track's download within a series/batch.
enum AudioDownloadStatus {
  idle,
  queued,
  downloading,
  completed,
  paused,
  failed;

  /// Backward-compatible alias for [idle].
  static const AudioDownloadStatus id = AudioDownloadStatus.idle;
}

/// Immutable per-track download snapshot broadcast to the UI.
@immutable
class AudioDownloadEntry {
  final AudioTrack track;
  final AudioDownloadStatus status;
  final double progress; // 0..1
  final int bytesReceived;
  final int bytesTotal;
  final String? error;

  const AudioDownloadEntry({
    required this.track,
    this.status = AudioDownloadStatus.idle,
    this.progress = 0.0,
    this.bytesReceived = 0,
    this.bytesTotal = 0,
    this.error,
  });

  AudioDownloadEntry copyWith({
    AudioTrack? track,
    AudioDownloadStatus? status,
    double? progress,
    int? bytesReceived,
    int? bytesTotal,
    String? error,
    bool clearError = false,
  }) {
    return AudioDownloadEntry(
      track: track ?? this.track,
      status: status ?? this.status,
      progress: progress ?? this.progress,
      bytesReceived: bytesReceived ?? this.bytesReceived,
      bytesTotal: bytesTotal ?? this.bytesTotal,
      error: clearError ? null : (error ?? this.error),
    );
  }
}

/// Outcome of a single fetch attempt against one mirror.
enum _FetchResult { success, failed, cancelled, paused, storageFull }

/// Fault-tolerant, resumable audio downloader with pinned offline metadata.
///
/// Design:
/// - **Pinned metadata before transfer**: persists `TrackSnapshot` and
///   `SeriesSnapshot` into [AudioLocalStore] before writing any bytes.
/// - **Resumable `.part` transfers**: writes to `<file>.part` and resumes via
///   HTTP `Range` + `If-Range` only when the persisted `ETag`/`Last-Modified`
///   validator matches; otherwise restarts cleanly from byte 0.
/// - **Verified atomic commit**: verifies `Content-Length` (when known) and
///   atomically renames `.part` -> final file before marking `completed`.
/// - **Safe restart**: [reconcileOnStartup] transitions interrupted in-flight
///   transfers to `paused` (never silently auto-restarting metered transfers),
///   flags missing completed files for redownload, and cleans orphaned `.part`
///   files.
class AudioDownloadService extends ChangeNotifier {
  static final AudioDownloadService instance = AudioDownloadService();

  static const String downloadNotAllowedMessage =
      'Downloads are not available for this track.';
  static const String storageFullMessage =
      'Not enough storage space. Manage storage to continue.';

  final AudioLocalLibrary _library;
  final Dio? _injectedDio;
  final bool? _isSupportedOverride;

  final Map<String, AudioDownloadEntry> _entries = {};
  final List<String> _queue = [];
  final Map<String, CancelToken> _cancelTokens = {};
  final Set<String> _pausingTrackIds = {};
  bool _isRunning = false;
  bool _isDisposed = false;

  @visibleForTesting
  AudioDownloadService({
    AudioLocalLibrary? library,
    AudioLocalStore? localStore,
    Dio? dio,
    bool? isSupportedOverride,
  })  : _library = library ??
            AudioLocalLibrary(
              localStore: localStore,
              isSupportedOverride: isSupportedOverride,
            ),
        _injectedDio = dio,
        _isSupportedOverride = isSupportedOverride;

  /// Native file downloads are supported on mobile/desktop platforms only,
  /// never on Web.
  bool get isSupportedOnPlatform =>
      _isSupportedOverride ?? _library.isSupportedOnPlatform;

  AudioLocalLibrary get library => _library;

  Map<String, AudioDownloadEntry> get entries => Map.unmodifiable(_entries);

  AudioDownloadEntry? entryFor(String trackId) => _entries[trackId];

  bool isDownloaded(String trackId) =>
      _entries[trackId]?.status == AudioDownloadStatus.completed;

  bool isDownloading(String trackId) =>
      _entries[trackId]?.status == AudioDownloadStatus.downloading ||
      _entries[trackId]?.status == AudioDownloadStatus.queued;

  double progressFor(String trackId) => _entries[trackId]?.progress ?? 0.0;

  void _updateEntry(
    String trackId,
    AudioDownloadEntry Function(AudioDownloadEntry) updater,
  ) {
    final current = _entries[trackId];
    if (current == null) return;
    _entries[trackId] = updater(current);
  }

  void _notifySafe() {
    if (!_isDisposed) notifyListeners();
  }

  /// Reconciles persisted download records against the local filesystem off the
  /// UI thread and hydrates in-memory entries from pinned [AudioLocalStore]
  /// snapshots so offline downloads are immediately available on cold start.
  Future<AudioReconciliationResult> reconcileOnStartup() async {
    if (!isSupportedOnPlatform) {
      return const AudioReconciliationResult();
    }

    final result = await _library.reconcileOnStartup();

    for (final entry in result.records.entries) {
      final trackId = entry.key;
      final rec = entry.value;

      // Never overwrite an actively running in-memory download.
      final existing = _entries[trackId];
      if (existing != null &&
          (existing.status == AudioDownloadStatus.downloading ||
              existing.status == AudioDownloadStatus.queued)) {
        continue;
      }

      final snapshot = await _library.localStore.getTrackSnapshot(trackId);
      final track = snapshot ?? existing?.track;
      if (track == null) continue;

      final status = _statusFromRecord(rec.status);
      final totalBytes = status == AudioDownloadStatus.completed
          ? rec.verifiedBytes
          : (rec.expectedBytes ?? 0);
      final received = status == AudioDownloadStatus.completed
          ? rec.verifiedBytes
          : rec.bytesReceived;
      final progress = status == AudioDownloadStatus.completed
          ? 1.0
          : (totalBytes > 0 ? (received / totalBytes).clamp(0.0, 1.0) : 0.0);

      _entries[trackId] = AudioDownloadEntry(
        track: track,
        status: status,
        progress: progress,
        bytesReceived: received,
        bytesTotal: totalBytes,
        error: rec.error,
      );
    }

    _notifySafe();
    return result;
  }

  static AudioDownloadStatus _statusFromRecord(String raw) {
    switch (raw) {
      case 'completed':
        return AudioDownloadStatus.completed;
      case 'paused':
      case 'downloading':
      case 'queued':
        return AudioDownloadStatus.paused;
      case 'failed':
        return AudioDownloadStatus.failed;
      default:
        return AudioDownloadStatus.idle;
    }
  }

  /// Reconciles the in-memory state against what is actually on disk for a
  /// list of catalog [tracks].
  Future<void> syncFromDisk(List<AudioTrack> tracks) async {
    if (!isSupportedOnPlatform || tracks.isEmpty) return;
    final presentOnDisk = <AudioTrack>[];
    for (final track in tracks) {
      final existing = _entries[track.id];
      if (existing != null &&
          (existing.status == AudioDownloadStatus.downloading ||
              existing.status == AudioDownloadStatus.queued ||
              existing.status == AudioDownloadStatus.paused)) {
        continue;
      }
      final localUri = await _library.localUriFor(track);
      var verifiedBytes = 0;
      if (localUri != null) {
        try {
          verifiedBytes = await File(await _library.pathFor(track)).length();
        } catch (_) {}
      }
      _entries[track.id] = AudioDownloadEntry(
        track: track,
        status: localUri != null
            ? AudioDownloadStatus.completed
            : AudioDownloadStatus.id,
        progress: localUri != null ? 1.0 : 0.0,
        bytesReceived: verifiedBytes,
        bytesTotal: verifiedBytes,
      );
      if (localUri != null) {
        presentOnDisk.add(track);
      }
    }
    await _library.registerDownloaded(presentOnDisk);
    _notifySafe();
  }

  /// Adds [tracks] to the download queue. Pass a single track for individual
  /// downloads, or a whole series for batch download.
  ///
  /// Persists pinned `TrackSnapshot` and `SeriesSnapshot` metadata in
  /// [AudioLocalStore] BEFORE any network transfer begins.
  Future<void> downloadTracks(
    List<AudioTrack> tracks, {
    AudioSeries? series,
  }) async {
    if (!isSupportedOnPlatform || tracks.isEmpty) return;

    final nowMs = DateTime.now().toUtc().millisecondsSinceEpoch;
    var enqueuedAny = false;

    for (final track in tracks) {
      if (!track.downloadAllowed) {
        _entries[track.id] = AudioDownloadEntry(
          track: track,
          status: AudioDownloadStatus.failed,
          error: downloadNotAllowedMessage,
        );
        continue;
      }

      final existing = _entries[track.id];
      if (existing != null &&
          (existing.status == AudioDownloadStatus.downloading ||
              existing.status == AudioDownloadStatus.queued ||
              existing.status == AudioDownloadStatus.completed)) {
        continue;
      }

      // Pin metadata BEFORE any transfer starts so cold offline restarts have
      // complete titles/artwork/series metadata.
      await _library.pinMetadataBeforeDownload(track, series: series);

      final existingRec = await _library.getRecord(track.id);
      final relPath = _library.relativePathFor(track);
      final persistedReceived = existingRec?.bytesReceived ?? 0;
      final persistedExpected = existingRec?.expectedBytes;

      await _library.upsertRecord(
        AudioDownloadRecord(
          trackId: track.id,
          seriesId: track.seriesId,
          localRelativePath: relPath,
          status: 'queued',
          bytesReceived: persistedReceived,
          expectedBytes: persistedExpected,
          etag: existingRec?.etag,
          lastModified: existingRec?.lastModified,
          sourceUrl: existingRec?.sourceUrl,
          updatedAtMs: nowMs,
        ),
      );

      final progress =
          (persistedExpected != null && persistedExpected > 0)
              ? (persistedReceived / persistedExpected).clamp(0.0, 1.0)
              : 0.0;

      _entries[track.id] = AudioDownloadEntry(
        track: track,
        status: AudioDownloadStatus.queued,
        progress: progress,
        bytesReceived: persistedReceived,
        bytesTotal: persistedExpected ?? 0,
      );
      if (!_queue.contains(track.id)) _queue.add(track.id);
      enqueuedAny = true;
    }

    _notifySafe();
    if (enqueuedAny) {
      _pump();
    }
  }

  /// Pauses a queued or actively downloading track, retaining its `.part` file
  /// and HTTP resume validators.
  Future<void> pauseDownload(String trackId) async {
    if (!isSupportedOnPlatform) return;
    final current = _entries[trackId];
    if (current == null ||
        (current.status != AudioDownloadStatus.downloading &&
            current.status != AudioDownloadStatus.queued)) {
      return;
    }

    _queue.remove(trackId);
    final nowMs = DateTime.now().toUtc().millisecondsSinceEpoch;

    if (current.status == AudioDownloadStatus.downloading) {
      _pausingTrackIds.add(trackId);
      _cancelTokens[trackId]?.cancel('paused');
    }

    var partBytes = current.bytesReceived;
    try {
      final partFile = File(await _library.partPathFor(current.track));
      if (await partFile.exists()) {
        partBytes = await partFile.length();
      }
    } catch (_) {}

    final existingRec = await _library.getRecord(trackId);
    if (existingRec != null) {
      await _library.upsertRecord(
        existingRec.copyWith(
          status: 'paused',
          bytesReceived: partBytes,
          clearError: true,
          updatedAtMs: nowMs,
        ),
      );
    }

    final total = current.bytesTotal;
    _entries[trackId] = current.copyWith(
      status: AudioDownloadStatus.paused,
      bytesReceived: partBytes,
      progress: total > 0 ? (partBytes / total).clamp(0.0, 1.0) : current.progress,
      clearError: true,
    );
    _notifySafe();
  }

  /// Resumes a paused or failed track download from its persisted `.part` file.
  Future<void> resumeDownload(String trackId) async {
    if (!isSupportedOnPlatform) return;
    final current = _entries[trackId];
    if (current == null) return;
    if (current.status != AudioDownloadStatus.paused &&
        current.status != AudioDownloadStatus.failed) {
      return;
    }
    if (!current.track.downloadAllowed) {
      _entries[trackId] = current.copyWith(
        status: AudioDownloadStatus.failed,
        error: downloadNotAllowedMessage,
      );
      _notifySafe();
      return;
    }

    await _library.pinMetadataBeforeDownload(current.track);
    final existingRec = await _library.getRecord(trackId);
    final nowMs = DateTime.now().toUtc().millisecondsSinceEpoch;
    if (existingRec != null) {
      await _library.upsertRecord(
        existingRec.copyWith(
          status: 'queued',
          clearError: true,
          updatedAtMs: nowMs,
        ),
      );
    }

    _entries[trackId] = current.copyWith(
      status: AudioDownloadStatus.queued,
      clearError: true,
    );
    if (!_queue.contains(trackId)) _queue.add(trackId);
    _notifySafe();
    _pump();
  }

  /// Retries a single failed download.
  Future<void> retryDownload(String trackId) async {
    if (!isSupportedOnPlatform) return;
    final current = _entries[trackId];
    if (current == null || current.status != AudioDownloadStatus.failed) return;
    await resumeDownload(trackId);
  }

  /// Retries all failed downloads whose tracks allow downloading.
  Future<void> retryAllFailed() async {
    if (!isSupportedOnPlatform) return;
    final failedIds = _entries.entries
        .where((e) =>
            e.value.status == AudioDownloadStatus.failed &&
            e.value.track.downloadAllowed)
        .map((e) => e.key)
        .toList();
    for (final id in failedIds) {
      await resumeDownload(id);
    }
  }

  /// Cancels an unfinished (`queued`, `downloading`, `paused`, or `failed`)
  /// download, deleting its `.part` file and preserving any completed tracks.
  Future<void> cancelDownload(String trackId) async {
    if (!isSupportedOnPlatform) return;
    final current = _entries[trackId];
    if (current == null ||
        current.status == AudioDownloadStatus.completed ||
        current.status == AudioDownloadStatus.idle) {
      return;
    }

    _queue.remove(trackId);
    _pausingTrackIds.remove(trackId);
    _cancelTokens[trackId]?.cancel('cancelled');

    try {
      final partFile = File(await _library.partPathFor(current.track));
      if (await partFile.exists()) {
        await partFile.delete();
      }
    } catch (_) {}

    await _library.removeRecord(trackId);
    await _library.localStore.unpinTrack(trackId, AudioPinReason.download);

    _entries[trackId] = current.copyWith(
      status: AudioDownloadStatus.id,
      progress: 0.0,
      bytesReceived: 0,
      bytesTotal: 0,
      clearError: true,
    );
    _notifySafe();
  }

  /// Cancels all pending (`queued`, `downloading`, `paused`) jobs and removes
  /// their `.part` files while preserving already completed tracks.
  Future<void> cancelPending() async {
    if (!isSupportedOnPlatform) return;
    final pendingIds = _entries.entries
        .where((e) =>
            e.value.status == AudioDownloadStatus.queued ||
            e.value.status == AudioDownloadStatus.downloading ||
            e.value.status == AudioDownloadStatus.paused)
        .map((e) => e.key)
        .toList();
    for (final id in pendingIds) {
      await cancelDownload(id);
    }
  }

  /// Deletes a downloaded track from disk and removes its registry entry ONLY
  /// after filesystem deletion succeeds.
  Future<bool> deleteDownload(String trackId) async {
    if (!isSupportedOnPlatform) return false;
    final current = _entries[trackId];
    final deleted = await _library.deleteDownloadedFile(
      trackId,
      track: current?.track,
    );
    if (!deleted) return false;

    if (current != null) {
      _entries[trackId] = current.copyWith(
        status: AudioDownloadStatus.id,
        progress: 0.0,
        bytesReceived: 0,
        bytesTotal: 0,
        clearError: true,
      );
    }
    _notifySafe();
    return true;
  }

  Future<void> removeDownloaded(String trackId) async {
    await deleteDownload(trackId);
  }

  Future<void> removeAll() async {
    if (!isSupportedOnPlatform) return;
    await cancelPending();
    await _library.removeAll();
    _entries.clear();
    _notifySafe();
  }

  Future<void> _pump() async {
    if (_isRunning || _isDisposed) return;
    _isRunning = true;

    while (_queue.isNotEmpty) {
      if (_isDisposed) break;
      final trackId = _queue.removeAt(0);
      final entry = _entries[trackId];
      if (entry == null) continue;
      if (entry.status == AudioDownloadStatus.completed) continue;
      if (entry.status == AudioDownloadStatus.paused) continue;

      final outcome = await _downloadOne(entry.track);
      if (_isDisposed) break;

      if (outcome == _FetchResult.storageFull) {
        // Pause all remaining queued items and surface a clear storage error.
        final remaining = List<String>.from(_queue);
        _queue.clear();
        final nowMs = DateTime.now().toUtc().millisecondsSinceEpoch;
        for (final remId in remaining) {
          final remEntry = _entries[remId];
          if (remEntry != null) {
            _entries[remId] = remEntry.copyWith(
              status: AudioDownloadStatus.paused,
            );
            final rec = await _library.getRecord(remId);
            if (rec != null) {
              await _library.upsertRecord(
                rec.copyWith(status: 'paused', updatedAtMs: nowMs),
              );
            }
          }
        }
        _updateEntry(
          trackId,
          (e) => e.copyWith(
            status: AudioDownloadStatus.failed,
            error: storageFullMessage,
          ),
        );
        final rec = await _library.getRecord(trackId);
        if (rec != null) {
          await _library.upsertRecord(
            rec.copyWith(
              status: 'failed',
              error: storageFullMessage,
              updatedAtMs: nowMs,
            ),
          );
        }
        _notifySafe();
        break;
      }

      if (outcome == _FetchResult.failed) {
        final current = _entries[trackId];
        if (current != null &&
            current.status == AudioDownloadStatus.downloading) {
          const errMsg = 'Download failed. Tap to retry.';
          _entries[trackId] = current.copyWith(
            status: AudioDownloadStatus.failed,
            error: errMsg,
          );
          final rec = await _library.getRecord(trackId);
          if (rec != null) {
            await _library.upsertRecord(
              rec.copyWith(
                status: 'failed',
                error: errMsg,
                updatedAtMs: DateTime.now().toUtc().millisecondsSinceEpoch,
              ),
            );
          }
          _notifySafe();
        }
      }
    }

    _isRunning = false;
    if (_queue.isNotEmpty && !_isDisposed) {
      _pump();
    }
  }

  /// Parses `Content-Range: bytes <start>-<end>/<total>` and returns
  /// `(start, total)` when valid and starting at [expectedOffset].
  static ({int start, int? total})? _parseContentRange(
    Response response,
    int expectedOffset,
  ) {
    if (response.statusCode != HttpStatus.partialContent) return null;
    final header = response.headers.value(HttpHeaders.contentRangeHeader);
    if (header == null) return null;
    final match =
        RegExp(r'^bytes\s+(\d+)-(\d+)/(\d+|\*)$', caseSensitive: false)
            .firstMatch(header.trim());
    if (match == null) return null;
    final start = int.tryParse(match.group(1)!);
    if (start == null || start != expectedOffset) return null;
    final totalRaw = match.group(3)!;
    final total = totalRaw == '*' ? null : int.tryParse(totalRaw);
    return (start: start, total: total);
  }

  /// Returns true if response validators match the persisted [record]
  /// validators for a `206 Partial Content` resume.
  static bool _validatorsMatch(
    Response response,
    AudioDownloadRecord? record,
  ) {
    if (record == null || !record.hasResumeValidator) return false;
    final respEtag = response.headers.value(HttpHeaders.etagHeader);
    final respLastMod = response.headers.value(HttpHeaders.lastModifiedHeader);

    if (record.etag != null && record.etag!.isNotEmpty) {
      return respEtag != null && respEtag == record.etag;
    }
    if (record.lastModified != null && record.lastModified!.isNotEmpty) {
      return respLastMod != null && respLastMod == record.lastModified;
    }
    return false;
  }

  void Function(int, int) _reportProgress(
    AudioTrack track, {
    required int offset,
    int? knownTotal,
  }) {
    return (received, contentLength) {
      final done = offset + received;
      final totalBytes = knownTotal ??
          (contentLength > 0 ? offset + contentLength : 0);
      final progress = totalBytes > 0 ? done / totalBytes : 0.0;
      _updateEntry(
        track.id,
        (e) => e.copyWith(
          status: AudioDownloadStatus.downloading,
          progress: progress.clamp(0.0, 1.0),
          bytesReceived: done,
          bytesTotal: totalBytes,
        ),
      );
      _notifySafe();
    };
  }

  static bool _isStorageFullError(Object error) {
    if (error is FileSystemException) {
      final code = error.osError?.errorCode;
      // POSIX ENOSPC (28) / Windows ERROR_DISK_FULL (112)
      if (code == 28 || code == 112) return true;
      final msg = error.message.toLowerCase();
      if (msg.contains('no space') || msg.contains('disk full')) return true;
    }
    return false;
  }

  Future<_FetchResult> _downloadOne(AudioTrack track) async {
    if (!isSupportedOnPlatform) return _FetchResult.failed;
    if (!track.downloadAllowed) return _FetchResult.failed;

    // Ensure pinned metadata exists even if downloadOne is reached directly.
    await _library.pinMetadataBeforeDownload(track);

    final target = await _library.pathFor(track);
    final partialFile = File('$target.part');
    final outFile = File(target);
    final relPath = _library.relativePathFor(track);

    if (await outFile.exists() && (await outFile.length()) > 0) {
      final size = await outFile.length();
      final nowMs = DateTime.now().toUtc().millisecondsSinceEpoch;
      await _library.upsertRecord(
        AudioDownloadRecord(
          trackId: track.id,
          seriesId: track.seriesId,
          localRelativePath: relPath,
          status: 'completed',
          bytesReceived: size,
          expectedBytes: size,
          verifiedBytes: size,
          downloadedAtMs: nowMs,
          updatedAtMs: nowMs,
        ),
      );
      _updateEntry(
        track.id,
        (e) => e.copyWith(
          status: AudioDownloadStatus.completed,
          progress: 1.0,
          bytesReceived: size,
          bytesTotal: size,
          clearError: true,
        ),
      );
      await _library.registerDownloaded([track]);
      _notifySafe();
      return _FetchResult.success;
    }

    var record = await _library.getRecord(track.id);
    int offset = 0;
    if (await partialFile.exists()) {
      offset = await partialFile.length();
    }

    final nowMs = DateTime.now().toUtc().millisecondsSinceEpoch;
    record = (record ??
            AudioDownloadRecord(
              trackId: track.id,
              seriesId: track.seriesId,
              localRelativePath: relPath,
              status: 'downloading',
              updatedAtMs: nowMs,
            ))
        .copyWith(
      status: 'downloading',
      bytesReceived: offset,
      clearError: true,
      updatedAtMs: nowMs,
    );
    await _library.upsertRecord(record);

    _updateEntry(
      track.id,
      (e) => e.copyWith(
        status: AudioDownloadStatus.downloading,
        bytesReceived: offset,
        clearError: true,
      ),
    );
    _notifySafe();

    final urls = [
      if (track.streamUrl != null && track.streamUrl!.isNotEmpty)
        track.streamUrl!,
      if (track.audioUrl.isNotEmpty) track.audioUrl,
      if (track.fallbackUrl != null && track.fallbackUrl!.isNotEmpty)
        track.fallbackUrl!,
    ];
    if (urls.isEmpty) return _FetchResult.failed;

    final dio = _injectedDio ??
        Dio(BaseOptions(
          connectTimeout: const Duration(seconds: 30),
          receiveTimeout: const Duration(minutes: 10),
          headers: {'User-Agent': 'ChristianApp/1.32'},
        ));
    final cancelToken = CancelToken();
    _cancelTokens[track.id] = cancelToken;

    int? expectedTotalBytes = record.expectedBytes;

    Future<bool> streamToFile(
      Response<ResponseBody> response, {
      required int writeOffset,
      required String url,
      int? knownTotal,
    }) async {
      final body = response.data;
      if (body == null) return false;

      final contentLength = int.tryParse(
            response.headers.value(Headers.contentLengthHeader) ?? '',
          ) ??
          -1;
      final resolvedTotal = knownTotal ??
          (contentLength > 0 ? writeOffset + contentLength : null);
      if (resolvedTotal != null && resolvedTotal > 0) {
        expectedTotalBytes = resolvedTotal;
      }

      final respEtag = response.headers.value(HttpHeaders.etagHeader);
      final respLastMod =
          response.headers.value(HttpHeaders.lastModifiedHeader);

      record = record!.copyWith(
        status: 'downloading',
        bytesReceived: writeOffset,
        expectedBytes: expectedTotalBytes,
        etag: respEtag ?? record!.etag,
        lastModified: respLastMod ?? record!.lastModified,
        sourceUrl: url,
        updatedAtMs: DateTime.now().toUtc().millisecondsSinceEpoch,
      );
      await _library.upsertRecord(record!);

      final raf = await partialFile.open(
        mode: writeOffset > 0 ? FileMode.writeOnlyAppend : FileMode.write,
      );
      try {
        int received = 0;
        final progress = _reportProgress(
          track,
          offset: writeOffset,
          knownTotal: resolvedTotal,
        );
        await for (final chunk in body.stream) {
          if (cancelToken.isCancelled) {
            throw DioException.requestCancelled(
              requestOptions: response.requestOptions,
              reason: cancelToken.cancelError?.error,
            );
          }
          await raf.writeFrom(chunk);
          received += chunk.length;
          progress(received, contentLength);
        }
        return true;
      } finally {
        await raf.close();
      }
    }

    Future<void> clearPartialAndValidators() async {
      try {
        if (await partialFile.exists()) await partialFile.delete();
      } catch (_) {}
      expectedTotalBytes = null;
      record = record!.copyWith(
        bytesReceived: 0,
        clearExpectedBytes: true,
        clearEtag: true,
        clearLastModified: true,
        clearSourceUrl: true,
        updatedAtMs: DateTime.now().toUtc().millisecondsSinceEpoch,
      );
      await _library.upsertRecord(record!);
    }

    Future<_FetchResult> handleCancel() async {
      if (_pausingTrackIds.remove(track.id)) {
        // Pause retains `.part` bytes and validators.
        var partLen = 0;
        try {
          if (await partialFile.exists()) partLen = await partialFile.length();
        } catch (_) {}
        record = record!.copyWith(
          status: 'paused',
          bytesReceived: partLen,
          updatedAtMs: DateTime.now().toUtc().millisecondsSinceEpoch,
        );
        await _library.upsertRecord(record!);
        return _FetchResult.paused;
      }
      // Explicit cancel deletes `.part`.
      try {
        if (await partialFile.exists()) await partialFile.delete();
      } catch (_) {}
      return _FetchResult.cancelled;
    }

    Future<_FetchResult> fetchFreshFromZero(String url) async {
      await clearPartialAndValidators();
      final response = await dio.get<ResponseBody>(
        url,
        options: Options(responseType: ResponseType.stream),
        cancelToken: cancelToken,
      );
      final ok = await streamToFile(response, writeOffset: 0, url: url);
      return ok ? _FetchResult.success : _FetchResult.failed;
    }

    Future<_FetchResult> fetch(
      String url, {
      required bool isFallbackUrl,
    }) async {
      int fetchOffset = 0;
      if (await partialFile.exists()) {
        fetchOffset = await partialFile.length();
      }

      // Only attempt Range resume when we have a persisted ETag/Last-Modified
      // validator AND we are resuming against the same URL (not a fallback).
      final canResume = fetchOffset > 0 &&
          !isFallbackUrl &&
          record != null &&
          record!.hasResumeValidator &&
          (record!.sourceUrl == null || record!.sourceUrl == url);

      if (fetchOffset > 0 && !canResume) {
        await clearPartialAndValidators();
        fetchOffset = 0;
      }

      final headers = <String, dynamic>{};
      if (canResume) {
        headers[HttpHeaders.rangeHeader] = 'bytes=$fetchOffset-';
        final validator = (record!.etag != null && record!.etag!.isNotEmpty)
            ? record!.etag!
            : record!.lastModified!;
        headers[HttpHeaders.ifRangeHeader] = validator;
      }

      try {
        final response = await dio.get<ResponseBody>(
          url,
          options: Options(headers: headers, responseType: ResponseType.stream),
          cancelToken: cancelToken,
        );

        if (canResume) {
          if (response.statusCode == HttpStatus.ok) {
            // Server returned 200 OK (e.g., If-Range validator changed or
            // Range ignored): restart cleanly from byte 0 using this response.
            await clearPartialAndValidators();
            final ok = await streamToFile(response, writeOffset: 0, url: url);
            return ok ? _FetchResult.success : _FetchResult.failed;
          }

          final rangeInfo = _parseContentRange(response, fetchOffset);
          final validatorOk = _validatorsMatch(response, record);
          if (rangeInfo == null || !validatorOk) {
            // Validator mismatch or invalid Content-Range: discard partial and
            // restart cleanly from byte 0.
            try {
              await response.data?.stream.drain<void>();
            } catch (_) {}
            return await fetchFreshFromZero(url);
          }

          final ok = await streamToFile(
            response,
            writeOffset: fetchOffset,
            url: url,
            knownTotal: rangeInfo.total,
          );
          return ok ? _FetchResult.success : _FetchResult.failed;
        }

        final ok = await streamToFile(response, writeOffset: 0, url: url);
        return ok ? _FetchResult.success : _FetchResult.failed;
      } on DioException catch (e) {
        if (e.type == DioExceptionType.cancel || cancelToken.isCancelled) {
          return handleCancel();
        }
        if (_isStorageFullError(e.error ?? e)) {
          return _FetchResult.storageFull;
        }
        // 416 Range Not Satisfiable or resume failure: restart cleanly from 0.
        if (canResume) {
          try {
            return await fetchFreshFromZero(url);
          } on DioException catch (e2) {
            if (e2.type == DioExceptionType.cancel || cancelToken.isCancelled) {
              return handleCancel();
            }
            if (_isStorageFullError(e2.error ?? e2)) {
              return _FetchResult.storageFull;
            }
            debugPrint('Audio download failed for ${track.id} from $url: $e2');
            return _FetchResult.failed;
          } catch (e2) {
            if (_isStorageFullError(e2)) return _FetchResult.storageFull;
            return _FetchResult.failed;
          }
        }
        debugPrint('Audio download failed for ${track.id} from $url: $e');
        return _FetchResult.failed;
      } catch (e) {
        if (_isStorageFullError(e)) return _FetchResult.storageFull;
        debugPrint('Audio download error for ${track.id} from $url: $e');
        return _FetchResult.failed;
      }
    }

    try {
      for (var i = 0; i < urls.length; i++) {
        final result = await fetch(urls[i], isFallbackUrl: i > 0);
        if (result == _FetchResult.cancelled ||
            result == _FetchResult.paused ||
            result == _FetchResult.storageFull) {
          return result;
        }
        if (result == _FetchResult.failed) continue;

        if (!await partialFile.exists()) continue;
        final actualLength = await partialFile.length();
        if (actualLength <= 0) continue;

        // Verify expected byte length when Content-Length / Content-Range total
        // is known; never commit a truncated `.part` file.
        if (expectedTotalBytes != null &&
            expectedTotalBytes! > 0 &&
            actualLength != expectedTotalBytes) {
          debugPrint(
            'Audio download length mismatch for ${track.id}: '
            'got $actualLength, expected $expectedTotalBytes',
          );
          continue;
        }

        // Atomic rename `.part` -> final file.
        try {
          if (await outFile.exists()) await outFile.delete();
          await partialFile.rename(outFile.path);
        } catch (e) {
          if (_isStorageFullError(e)) return _FetchResult.storageFull;
          try {
            await outFile.writeAsBytes(
              await partialFile.readAsBytes(),
              flush: true,
            );
            await partialFile.delete();
          } catch (e2) {
            if (_isStorageFullError(e2)) return _FetchResult.storageFull;
            debugPrint('Finalize failed for ${track.id}: $e2');
            continue;
          }
        }

        final completedAt = DateTime.now().toUtc().millisecondsSinceEpoch;
        await _library.upsertRecord(
          AudioDownloadRecord(
            trackId: track.id,
            seriesId: track.seriesId,
            localRelativePath: relPath,
            status: 'completed',
            bytesReceived: actualLength,
            expectedBytes: expectedTotalBytes ?? actualLength,
            verifiedBytes: actualLength,
            etag: record?.etag,
            lastModified: record?.lastModified,
            sourceUrl: urls[i],
            downloadedAtMs: completedAt,
            updatedAtMs: completedAt,
          ),
        );
        await _library.registerDownloaded([track]);

        _updateEntry(
          track.id,
          (e) => e.copyWith(
            status: AudioDownloadStatus.completed,
            progress: 1.0,
            bytesReceived: actualLength,
            bytesTotal: actualLength,
            clearError: true,
          ),
        );
        _notifySafe();
        return _FetchResult.success;
      }
    } finally {
      _cancelTokens.remove(track.id);
      _pausingTrackIds.remove(track.id);
    }

    return _FetchResult.failed;
  }

  @visibleForTesting
  Future<void> resetForTest() async {
    _queue.clear();
    _entries.clear();
    _pausingTrackIds.clear();
    for (final token in _cancelTokens.values) {
      if (!token.isCancelled) token.cancel('reset');
    }
    _cancelTokens.clear();
  }

  @override
  void dispose() {
    _isDisposed = true;
    super.dispose();
  }
}
