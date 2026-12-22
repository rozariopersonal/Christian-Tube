import 'package:sqflite/sqflite.dart';

import '../models/audio_series.dart';
import '../models/audio_track.dart';

/// Writes one series atomically. Delta responses contain only changed tracks.
class SqliteAudioCatalogWriter {
  static const _chunkSize = 500;

  static Future<void> upsertSeries(
    Database db,
    AudioSeries series, {
    required int updatedAtMs,
    required bool replaceTracks,
    required bool updateMetadata,
  }) async {
    if (series.id.isEmpty || series.tracks.any((t) => t.id.isEmpty)) {
      throw const FormatException('Audio IDs must be nonempty');
    }
    await db.transaction((txn) async {
      if (updateMetadata) {
        final values = <String, Object?>{
          'id': series.id,
          'title': series.title,
          'description': series.description,
          'speaker': series.speaker,
          'category': series.category,
          'language': series.language,
          'coverUrl': series.coverUrl,
          'trackCount': series.trackCount,
          'latestPublishedAt': series.latestPublishedAt?.millisecondsSinceEpoch,
          'channelId': series.channelId,
          'channelName': series.channelName,
          'channelThumbnail': series.channelThumbnail,
          'groupId': series.groupId,
          'groupName': series.groupName,
          'groupIconName': series.groupIconName,
          'groupIconColor': series.groupIconColor,
          'updatedAt': updatedAtMs,
        };
        // REPLACE deletes the old row and can cascade to tracks.
        final updated = await txn
            .update('series', values, where: 'id = ?', whereArgs: [series.id]);
        if (updated == 0) await txn.insert('series', values);
      }

      for (var offset = 0;
          offset < series.tracks.length;
          offset += _chunkSize) {
        final tracks = series.tracks.skip(offset).take(_chunkSize).toList();
        final ids = tracks.map((t) => t.id).toList();
        final slots = List.filled(ids.length, '?').join(',');
        final existing = (await txn.query('tracks',
                columns: ['id'], where: 'id IN ($slots)', whereArgs: ids))
            .map((row) => row['id'] as String)
            .toSet();
        final batch = txn.batch();
        for (final track in tracks) {
          final row = _trackRow(track, series, updatedAtMs);
          if (existing.contains(track.id)) {
            batch.update('tracks', row, where: 'id = ?', whereArgs: [track.id]);
          } else {
            batch.insert('tracks', row);
          }
        }
        await batch.commit(noResult: true);
      }

      if (replaceTracks) {
        final keep = series.tracks.map((t) => t.id).toSet();
        final rows = await txn.query('tracks',
            columns: ['id'], where: 'seriesId = ?', whereArgs: [series.id]);
        final removed = rows
            .map((row) => row['id'] as String)
            .where((id) => !keep.contains(id))
            .toList();
        for (var offset = 0; offset < removed.length; offset += _chunkSize) {
          final ids = removed.skip(offset).take(_chunkSize).toList();
          final slots = List.filled(ids.length, '?').join(',');
          await txn.delete('tracks', where: 'id IN ($slots)', whereArgs: ids);
        }
      }
    });
  }

  static Future<void> deleteMissingSeries(Database db, Set<String> keep) async {
    await db.transaction((txn) async {
      if (keep.isEmpty) {
        await txn.delete('tracks');
        await txn.delete('series');
        return;
      }
      final series = await txn.query('series', columns: ['id']);
      final trackSeries = await txn.rawQuery(
          'SELECT DISTINCT seriesId FROM tracks WHERE seriesId IS NOT NULL');
      final removed = <String>{
        ...series.map((row) => row['id'] as String),
        ...trackSeries.map((row) => row['seriesId'] as String),
      }.difference(keep).toList();
      for (var offset = 0; offset < removed.length; offset += _chunkSize) {
        final ids = removed.skip(offset).take(_chunkSize).toList();
        final slots = List.filled(ids.length, '?').join(',');
        await txn.delete('tracks',
            where: 'seriesId IN ($slots)', whereArgs: ids);
        await txn.delete('series', where: 'id IN ($slots)', whereArgs: ids);
      }
    });
  }

  static Map<String, Object?> _trackRow(
    AudioTrack track,
    AudioSeries series,
    int updatedAtMs,
  ) =>
      {
        'id': track.id,
        'seriesId': series.id,
        'seriesTitle': track.seriesTitle,
        'title': track.title,
        'speaker': track.speaker,
        'durationSeconds': track.durationSeconds,
        'audioUrl': track.audioUrl,
        'streamUrl': track.streamUrl,
        'fallbackUrl': track.fallbackUrl,
        'coverUrl': track.coverUrl,
        'thumbnailUrl': track.thumbnailUrl,
        'youtubeVideoId': track.youtubeVideoId,
        'channelName': track.channelName ?? series.channelName,
        'publishedAt': track.publishedAt == null
            ? null
            : DateTime.tryParse(track.publishedAt!)?.millisecondsSinceEpoch,
        'scriptureBook': track.scriptureBook,
        'scriptureChapter': track.scriptureChapter,
        'scriptureVerse': track.scriptureVerse,
        'updatedAt': updatedAtMs,
      };
}
