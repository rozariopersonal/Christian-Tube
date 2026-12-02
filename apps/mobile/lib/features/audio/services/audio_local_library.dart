import 'dart:convert';
import 'dart:io';
import 'dart:isolate';

import 'package:flutter/foundation.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/audio_series.dart';
import '../models/audio_track.dart';
import 'audio_local_store.dart';

/// Persisted device-scoped metadata for a single audio download job or file.
///
/// Strictly free of speaker/person-credit classification.
@immutable
class AudioDownloadRecord {
  final String trackId;
  final String seriesId;
  final String localRelativePath;
  final String status;
  final int bytesReceived;
  final int? expectedBytes;
  final int verifiedBytes;
  final String? etag;
  final String? lastModified;
  final String? sourceUrl;
  final String? error;
  final int? downloadedAtMs;
  final int updatedAtMs;

  const AudioDownloadRecord({
    required this.trackId,
    required this.seriesId,
    required this.localRelativePath,
    required this.status,
    this.bytesReceived = 0,
    this.expectedBytes,
    this.verifiedBytes = 0,
    this.etag,
    this.lastModified,
    this.sourceUrl,
    this.error,
    this.downloadedAtMs,
    required this.updatedAtMs,
  });

  bool get hasResumeValidator =>
      (etag != null && etag!.isNotEmpty) ||
      (lastModified != null && lastModified!.isNotEmpty);

  AudioDownloadRecord copyWith({
    String? seriesId,
    String? localRelativePath,
    String? status,
    int? bytesReceived,
    int? expectedBytes,
    bool clearExpectedBytes = false,
    int? verifiedBytes,
    String? etag,
    bool clearEtag = false,
    String? lastModified,
    bool clearLastModified = false,
    String? sourceUrl,
    bool clearSourceUrl = false,
    String? error,
    bool clearError = false,
    int? downloadedAtMs,
    int? updatedAtMs,
  }) {
    return AudioDownloadRecord(
      trackId: trackId,
      seriesId: seriesId ?? this.seriesId,
      localRelativePath: localRelativePath ?? this.localRelativePath,
      status: status ?? this.status,
      bytesReceived: bytesReceived ?? this.bytesReceived,
      expectedBytes:
          clearExpectedBytes ? null : (expectedBytes ?? this.expectedBytes),
      verifiedBytes: verifiedBytes ?? this.verifiedBytes,
      etag: clearEtag ? null : (etag ?? this.etag),
      lastModified:
          clearLastModified ? null : (lastModified ?? this.lastModified),
      sourceUrl: clearSourceUrl ? null : (sourceUrl ?? this.sourceUrl),
      error: clearError ? null : (error ?? this.error),
      downloadedAtMs: downloadedAtMs ?? this.downloadedAtMs,
      updatedAtMs: updatedAtMs ?? this.updatedAtMs,
    );
  }

  factory AudioDownloadRecord.fromJson(Map<String, dynamic> json) {
    return AudioDownloadRecord(
      trackId: json['trackId'] as String? ?? '',
      seriesId: json['seriesId'] as String? ?? '',
      localRelativePath: json['localRelativePath'] as String? ?? '',
      status: json['status'] as String? ?? 'idle',
      bytesReceived: (json['bytesReceived'] as num?)?.toInt() ?? 0,
      expectedBytes: (json['expectedBytes'] as num?)?.toInt(),
      verifiedBytes: (json['verifiedBytes'] as num?)?.toInt() ?? 0,
      etag: json['etag'] as String?,
      lastModified: json['lastModified'] as String?,
      sourceUrl: json['sourceUrl'] as String?,
      error: json['error'] as String?,
      downloadedAtMs: (json['downloadedAtMs'] as num?)?.toInt(),
      updatedAtMs: (json['updatedAtMs'] as num?)?.toInt() ?? 0,
    );
  }

  Map<String, dynamic> toJson() => {
        'trackId': trackId,
        'seriesId': seriesId,
        'localRelativePath': localRelativePath,
        'status': status,
        'bytesReceived': bytesReceived,
        if (expectedBytes != null) 'expectedBytes': expectedBytes,
        'verifiedBytes': verifiedBytes,
        if (etag != null) 'etag': etag,
        if (lastModified != null) 'lastModified': lastModified,
        if (sourceUrl != null) 'sourceUrl': sourceUrl,
        if (error != null) 'error': error,
        if (downloadedAtMs != null) 'downloadedAtMs': downloadedAtMs,
        'updatedAtMs': updatedAtMs,
      };
}

/// Summary of startup reconciliation between persisted download records and the
/// local filesystem.
@immutable
class AudioReconciliationResult {
  final Map<String, AudioDownloadRecord> records;
  final List<String> pausedOnRestartIds;
  final List<String> missingTrackIds;
  final List<String> deletedOrphanPartPaths;
  final int totalVerifiedBytes;

  const AudioReconciliationResult({
    this.records = const {},
    this.pausedOnRestartIds = const [],
    this.missingTrackIds = const [],
    this.deletedOrphanPartPaths = const [],
    this.totalVerifiedBytes = 0,
  });
}

/// Pure isolate-safe filesystem scan of [basePath].
/// Returns a map of normalized relative path (using `/`) -> file size in bytes.
Map<String, int> _scanDirectoryFilesSync(String basePath) {
  final root = Directory(basePath);
  if (!root.existsSync()) return const {};
  final found = <String, int>{};
  for (final entity in root.listSync(recursive: true, followLinks: false)) {
    if (entity is File) {
      try {
        final rel = p.relative(entity.path, from: basePath).replaceAll('\\', '/');
        found[rel] = entity.lengthSync();
      } catch (_) {}
    }
  }
  return found;
}

/// Resolves and persists locally-downloaded audio files and their device-scoped
/// download registry.
///
/// Audio files are stored under `downloads/audio/<seriesId>/<trackId>.<ext>`
/// in the application documents directory. Pinned `TrackSnapshot` and
/// `SeriesSnapshot` entries are persisted in [AudioLocalStore] so downloaded
/// tracks remain playable with full metadata on cold offline starts.
class AudioLocalLibrary {
  static const _registryKey = 'audio_downloaded_tracks_v1';
  static const _registrySeriesKey = 'audio_downloaded_series_v1';
  static const _recordsKey = 'audio_download_records_v2';

  final Directory Function()? _overrideBaseDir;
  final AudioLocalStore _localStore;
  final bool? _isSupportedOverride;

  AudioLocalLibrary({
    Directory Function()? overrideBaseDir,
    AudioLocalStore? localStore,
    bool? isSupportedOverride,
  })  : _overrideBaseDir = overrideBaseDir,
        _localStore = localStore ?? AudioLocalStore.instance,
        _isSupportedOverride = isSupportedOverride;

  /// Native file downloads are supported on mobile/desktop platforms only,
  /// never on Web.
  bool get isSupportedOnPlatform => _isSupportedOverride ?? !kIsWeb;

  AudioLocalStore get localStore => _localStore;

  Future<Directory> _baseDir() async {
    if (!isSupportedOnPlatform) {
      throw UnsupportedError('Local audio downloads require a file system.');
    }
    final override = _overrideBaseDir;
    if (override != null) return override();
    final docs = await getApplicationDocumentsDirectory();
    return Directory(p.join(docs.path, 'downloads', 'audio'));
  }

  /// Collapses arbitrary catalog-provided segments into safe, single-directory
  /// names so a malformed `id`/`seriesId` cannot escape the downloads folder.
  static String _safeSegment(String input) =>
      input.replaceAll(RegExp(r'[^A-Za-z0-9._-]'), '_');

  static String _seriesFolderName(String seriesId) {
    final trimmed = seriesId.trim();
    return trimmed.isEmpty ? 'standalone' : _safeSegment(trimmed);
  }

  Future<Directory> _seriesDir(String seriesId) async {
    final base = await _baseDir();
    final dir = Directory(p.join(base.path, _seriesFolderName(seriesId)));
    await dir.create(recursive: true);
    return dir;
  }

  /// Extension derived from the track's stream/audio URL path (defaults to `mp3`).
  String _extensionFor(AudioTrack track) {
    final candidates = [
      if (track.streamUrl != null && track.streamUrl!.isNotEmpty)
        track.streamUrl!,
      track.audioUrl,
    ];
    for (final candidate in candidates) {
      try {
        final path = Uri.parse(candidate).path;
        final lastSegment = path.split('/').last;
        final dot = lastSegment.lastIndexOf('.');
        if (dot > 0 && dot < lastSegment.length - 1) {
          return lastSegment.substring(dot + 1).toLowerCase();
        }
      } catch (_) {}
    }
    return 'mp3';
  }

  /// Normalized relative path (`<seriesFolder>/<trackId>.<ext>`) for [track].
  String relativePathFor(AudioTrack track) {
    final ext = _extensionFor(track);
    return '${_seriesFolderName(track.seriesId)}/${_safeSegment(track.id)}.$ext';
  }

  /// Full on-disk path for a normalized relative path.
  Future<String> absolutePathForRelative(String relativePath) async {
    if (!isSupportedOnPlatform) return '';
    final base = await _baseDir();
    final parts = relativePath.split('/').where((s) => s.isNotEmpty).toList();
    return p.joinAll([base.path, ...parts]);
  }

  /// Full on-disk path where [track] should be (or is) stored.
  Future<String> pathFor(AudioTrack track) async {
    if (!isSupportedOnPlatform) return '';
    final dir = await _seriesDir(track.seriesId);
    final ext = _extensionFor(track);
    return p.join(dir.path, '${_safeSegment(track.id)}.$ext');
  }

  /// Full on-disk `.part` path for an in-flight download of [track].
  Future<String> partPathFor(AudioTrack track) async {
    final target = await pathFor(track);
    if (target.isEmpty) return '';
    return '$target.part';
  }

  /// Absolute local file URI for [track], or null when unavailable/web.
  /// Never returns a `.part` file.
  Future<String?> localUriFor(AudioTrack track) async {
    if (!isSupportedOnPlatform) return null;
    try {
      final file = File(await pathFor(track));
      if (await file.exists() && (await file.length()) > 0) {
        return file.uri.toString();
      }
    } catch (_) {}
    return null;
  }

  /// Persists pinned [AudioTrack] and (when applicable) [AudioSeries] snapshots
  /// to [AudioLocalStore] before any download bytes are transferred.
  Future<void> pinMetadataBeforeDownload(
    AudioTrack track, {
    AudioSeries? series,
  }) async {
    if (track.id.isEmpty) return;
    await _localStore.pinTrack(track, AudioPinReason.download);

    if (series != null && series.id.isNotEmpty) {
      await _localStore.pinSeries(series);
    } else if (track.seriesId.isNotEmpty) {
      final existingSeries =
          await _localStore.getSeriesSnapshot(track.seriesId);
      if (existingSeries == null) {
        await _localStore.pinSeries(
          AudioSeries(
            id: track.seriesId,
            title: track.seriesTitle.isNotEmpty
                ? track.seriesTitle
                : track.seriesId,
            description: '',
            coverUrl: track.coverUrl ?? track.thumbnailUrl,
            trackCount: 0,
            category: track.contentKind ?? 'Teachings',
            language: track.language ??
                (track.languages.isNotEmpty ? track.languages.first : 'en'),
            languages: track.languages,
            topics: track.topics,
            channelName: track.channelName,
          ),
        );
      }
    }
  }

  Future<Map<String, AudioDownloadRecord>> readRecords() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_recordsKey);
    if (raw == null || raw.isEmpty) return {};
    try {
      final decoded = jsonDecode(raw);
      if (decoded is Map) {
        final result = <String, AudioDownloadRecord>{};
        for (final entry in decoded.entries) {
          if (entry.value is Map) {
            final record = AudioDownloadRecord.fromJson(
              Map<String, dynamic>.from(entry.value as Map),
            );
            if (record.trackId.isNotEmpty) {
              result[record.trackId] = record;
            }
          }
        }
        return result;
      }
    } catch (_) {}
    return {};
  }

  Future<void> _writeRecords(Map<String, AudioDownloadRecord> records) async {
    final prefs = await SharedPreferences.getInstance();
    final encoded = records.map((k, v) => MapEntry(k, v.toJson()));
    await prefs.setString(_recordsKey, jsonEncode(encoded));
  }

  Future<AudioDownloadRecord?> getRecord(String trackId) async {
    if (trackId.isEmpty) return null;
    final records = await readRecords();
    return records[trackId];
  }

  Future<void> upsertRecord(AudioDownloadRecord record) async {
    if (record.trackId.isEmpty) return;
    final records = await readRecords();
    records[record.trackId] = record;
    await _writeRecords(records);
  }

  Future<void> removeRecord(String trackId) async {
    if (trackId.isEmpty) return;
    final records = await readRecords();
    if (records.remove(trackId) != null) {
      await _writeRecords(records);
    }
  }

  Future<bool> isDownloaded(String trackId) async {
    if (!isSupportedOnPlatform) return false;
    final prefs = await SharedPreferences.getInstance();
    return (prefs.getStringList(_registryKey) ?? []).contains(trackId);
  }

  Future<Set<String>> downloadedIds() async {
    if (!isSupportedOnPlatform) return const {};
    final prefs = await SharedPreferences.getInstance();
    return (prefs.getStringList(_registryKey) ?? []).toSet();
  }

  Future<Set<String>> downloadedSeriesIds() async {
    if (!isSupportedOnPlatform) return const {};
    final prefs = await SharedPreferences.getInstance();
    return (prefs.getStringList(_registrySeriesKey) ?? []).toSet();
  }

  /// Returns pinned downloaded track snapshots from [AudioLocalStore] so cold
  /// offline startup can list and play downloaded tracks without network or
  /// catalog mirror access.
  Future<List<AudioTrack>> getDownloadedTrackSnapshots() async {
    if (!isSupportedOnPlatform) return const [];
    final pinned = await _localStore.getPinnedTracks(AudioPinReason.download);
    final completedIds = await downloadedIds();
    return pinned.where((t) => completedIds.contains(t.id)).toList();
  }

  /// Total verified downloaded bytes across all completed tracks.
  Future<int> totalDownloadedBytes() async {
    if (!isSupportedOnPlatform) return 0;
    final records = await readRecords();
    var total = 0;
    for (final record in records.values) {
      if (record.status == 'completed') {
        total += record.verifiedBytes;
      }
    }
    return total;
  }

  /// Marks all [tracks]' series as having local copies and records each track id.
  Future<void> registerDownloaded(List<AudioTrack> tracks) async {
    if (!isSupportedOnPlatform || tracks.isEmpty) return;
    final prefs = await SharedPreferences.getInstance();
    final ids = prefs.getStringList(_registryKey) ?? [];
    final series = prefs.getStringList(_registrySeriesKey) ?? [];
    for (final t in tracks) {
      if (!ids.contains(t.id)) ids.add(t.id);
      if (t.seriesId.isNotEmpty && !series.contains(t.seriesId)) {
        series.add(t.seriesId);
      }
    }
    await prefs.setStringList(_registryKey, ids);
    await prefs.setStringList(_registrySeriesKey, series);
  }

  /// Reconciles persisted download records against the local filesystem off the
  /// UI thread:
  /// - In-flight (`downloading`/`queued`) records transition to `paused` on
  ///   process restart (never silently auto-restarting metered transfers).
  /// - `completed` records whose files are missing or corrupt transition to
  ///   `failed` with a clear redownload prompt and are removed from the active
  ///   completed registry.
  /// - Orphaned `.part` files with no active/paused/failed job are cleaned up.
  Future<AudioReconciliationResult> reconcileOnStartup() async {
    if (!isSupportedOnPlatform) {
      return const AudioReconciliationResult();
    }

    final base = await _baseDir();
    final records = await readRecords();
    final scannedFiles = await Isolate.run(
      () => _scanDirectoryFilesSync(base.path),
    );

    final nowMs = DateTime.now().toUtc().millisecondsSinceEpoch;
    final pausedOnRestartIds = <String>[];
    final missingTrackIds = <String>[];
    final deletedOrphanPartPaths = <String>[];
    final activePartPaths = <String>{};
    final validCompletedIds = <String>{};
    final validSeriesIds = <String>{};
    var totalVerifiedBytes = 0;

    final updated = <String, AudioDownloadRecord>{};

    for (final entry in records.entries) {
      final trackId = entry.key;
      final rec = entry.value;
      final relPath = rec.localRelativePath;
      final partRelPath = '$relPath.part';

      if (rec.status == 'downloading' || rec.status == 'queued') {
        final partSize = scannedFiles[partRelPath] ?? 0;
        if (partSize > 0) {
          activePartPaths.add(partRelPath);
        }
        updated[trackId] = rec.copyWith(
          status: 'paused',
          bytesReceived: partSize,
          clearEtag: partSize == 0,
          clearLastModified: partSize == 0,
          updatedAtMs: nowMs,
        );
        pausedOnRestartIds.add(trackId);
      } else if (rec.status == 'paused') {
        final partSize = scannedFiles[partRelPath] ?? 0;
        if (partSize > 0) {
          activePartPaths.add(partRelPath);
        }
        updated[trackId] = rec.copyWith(
          bytesReceived: partSize,
          clearEtag: partSize == 0,
          clearLastModified: partSize == 0,
          updatedAtMs: nowMs,
        );
      } else if (rec.status == 'completed') {
        final fileSize = scannedFiles[relPath];
        final isLengthValid = fileSize != null &&
            fileSize > 0 &&
            (rec.expectedBytes == null ||
                rec.expectedBytes! <= 0 ||
                fileSize == rec.expectedBytes);
        if (isLengthValid) {
          updated[trackId] = rec.copyWith(
            verifiedBytes: fileSize,
            bytesReceived: fileSize,
            clearError: true,
          );
          validCompletedIds.add(trackId);
          if (rec.seriesId.isNotEmpty) {
            validSeriesIds.add(rec.seriesId);
          }
          totalVerifiedBytes += fileSize;
        } else {
          updated[trackId] = rec.copyWith(
            status: 'failed',
            verifiedBytes: 0,
            bytesReceived: 0,
            error: 'Downloaded file missing. Tap to redownload.',
            updatedAtMs: nowMs,
          );
          missingTrackIds.add(trackId);
        }
      } else if (rec.status == 'failed') {
        final partSize = scannedFiles[partRelPath] ?? 0;
        if (partSize > 0) {
          activePartPaths.add(partRelPath);
        }
        updated[trackId] = rec.copyWith(bytesReceived: partSize);
      }
    }

    // Delete orphaned `.part` files (not associated with any paused/failed job).
    for (final relPath in scannedFiles.keys) {
      if (!relPath.endsWith('.part')) continue;
      if (activePartPaths.contains(relPath)) continue;
      final absPath = await absolutePathForRelative(relPath);
      try {
        final file = File(absPath);
        if (await file.exists()) {
          await file.delete();
          deletedOrphanPartPaths.add(relPath);
        }
      } catch (_) {}
    }

    await _writeRecords(updated);

    // Sync legacy registry keys so `isDownloaded` / `downloadedIds` stay exact.
    final prefs = await SharedPreferences.getInstance();
    final existingIds = (prefs.getStringList(_registryKey) ?? []).toSet();
    for (final missingId in missingTrackIds) {
      existingIds.remove(missingId);
    }
    existingIds.addAll(validCompletedIds);
    await prefs.setStringList(_registryKey, existingIds.toList());

    final existingSeries =
        (prefs.getStringList(_registrySeriesKey) ?? []).toSet();
    existingSeries.addAll(validSeriesIds);
    await prefs.setStringList(_registrySeriesKey, existingSeries.toList());

    return AudioReconciliationResult(
      records: Map.unmodifiable(updated),
      pausedOnRestartIds: List.unmodifiable(pausedOnRestartIds),
      missingTrackIds: List.unmodifiable(missingTrackIds),
      deletedOrphanPartPaths: List.unmodifiable(deletedOrphanPartPaths),
      totalVerifiedBytes: totalVerifiedBytes,
    );
  }

  /// Deletes a downloaded track file from disk and removes its registry entry
  /// ONLY after filesystem deletion succeeds.
  ///
  /// Returns `true` if the file was deleted (or did not exist) and the registry
  /// was cleaned up; returns `false` if filesystem deletion failed.
  Future<bool> deleteDownloadedFile(
    String trackId, {
    AudioTrack? track,
  }) async {
    if (!isSupportedOnPlatform) return false;

    final record = await getRecord(trackId);
    String? targetPath;
    if (track != null) {
      targetPath = await pathFor(track);
    } else if (record != null && record.localRelativePath.isNotEmpty) {
      targetPath = await absolutePathForRelative(record.localRelativePath);
    }

    if (targetPath != null && targetPath.isNotEmpty) {
      final file = File(targetPath);
      try {
        if (await file.exists()) {
          await file.delete();
        }
        if (await file.exists()) {
          return false;
        }
      } catch (_) {
        return false;
      }

      final temp = File('$targetPath.part');
      try {
        if (await temp.exists()) {
          await temp.delete();
        }
      } catch (_) {}
    }

    await removeRecord(trackId);

    final prefs = await SharedPreferences.getInstance();
    final ids = prefs.getStringList(_registryKey) ?? [];
    ids.remove(trackId);
    await prefs.setStringList(_registryKey, ids);

    await _localStore.unpinTrack(trackId, AudioPinReason.download);
    return true;
  }

  /// Removes a track from the registry and deletes its file from disk.
  Future<void> removeDownloaded(String trackId, AudioTrack track) async {
    await deleteDownloadedFile(trackId, track: track);
  }

  /// Removes an entire downloaded series directory and purges its series and
  /// track registrations.
  Future<void> removeSeries(String seriesId) async {
    if (!isSupportedOnPlatform) return;
    final removedTrackIds = <String>[];
    try {
      final dir = await _seriesDir(seriesId);
      if (await dir.exists()) {
        final trackFiles = dir.listSync();
        final prefs = await SharedPreferences.getInstance();
        final ids = prefs.getStringList(_registryKey) ?? [];
        for (final f in trackFiles) {
          if (f is File) {
            final trackId = p.basenameWithoutExtension(
              f.path.endsWith('.part')
                  ? f.path.substring(0, f.path.length - 5)
                  : f.path,
            );
            ids.remove(trackId);
            removedTrackIds.add(trackId);
          }
        }
        await prefs.setStringList(_registryKey, ids);
        await dir.delete(recursive: true);
      }
    } catch (_) {}

    final records = await readRecords();
    final toRemove = records.values
        .where((r) => r.seriesId == seriesId)
        .map((r) => r.trackId)
        .toList();
    for (final id in {...removedTrackIds, ...toRemove}) {
      records.remove(id);
      await _localStore.unpinTrack(id, AudioPinReason.download);
    }
    await _writeRecords(records);

    final prefs = await SharedPreferences.getInstance();
    final series = prefs.getStringList(_registrySeriesKey) ?? [];
    series.remove(seriesId);
    await prefs.setStringList(_registrySeriesKey, series);
  }

  /// Clears all downloaded audio files from disk and resets registries.
  Future<void> removeAll() async {
    if (!isSupportedOnPlatform) return;
    final records = await readRecords();
    try {
      final base = await _baseDir();
      if (await base.exists()) await base.delete(recursive: true);
    } catch (_) {}

    for (final trackId in records.keys) {
      await _localStore.unpinTrack(trackId, AudioPinReason.download);
    }

    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_registryKey);
    await prefs.remove(_registrySeriesKey);
    await prefs.remove(_recordsKey);
  }
}
