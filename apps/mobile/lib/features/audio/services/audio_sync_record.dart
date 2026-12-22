import '../models/audio_series.dart';
import '../models/audio_track.dart';

/// Decodes the shared series shape used by full, delta and detail responses.
class AudioSyncRecord {
  final AudioSeries series;
  final int? latestTimestamp;
  final bool hasAllTimestamps;

  const AudioSyncRecord(
      this.series, this.latestTimestamp, this.hasAllTimestamps);

  static int? _timestamp(Object? value) {
    if (value is num) return value.toInt();
    if (value is String)
      return DateTime.tryParse(value)?.millisecondsSinceEpoch;
    return null;
  }

  factory AudioSyncRecord.fromJson(Map<String, dynamic> json) {
    final id = json['id'] as String?;
    final rawTracks = json['tracks'];
    if (id == null || id.isEmpty || rawTracks is! List) {
      throw const FormatException('Invalid audio series');
    }
    final title = json['title'] as String? ?? '';
    final speaker = json['speaker'] as String? ??
        json['channelName'] as String? ??
        json['groupName'] as String? ??
        '';
    var latest = _timestamp(json['updatedAt']);
    var complete = latest != null;
    final ids = <String>{};
    final tracks = <AudioTrack>[];
    for (final raw in rawTracks) {
      final track = Map<String, dynamic>.from(raw as Map);
      final trackId = track['id'] as String?;
      if (trackId == null || trackId.isEmpty || !ids.add(trackId)) {
        throw const FormatException('Invalid audio track ID');
      }
      final trackTime = _timestamp(track['updatedAt']);
      if (trackTime == null) {
        complete = false;
      } else if (latest == null || trackTime > latest) {
        latest = trackTime;
      }
      track['seriesId'] = id;
      track['seriesTitle'] ??= title;
      track['speaker'] ??= speaker;
      track['coverUrl'] ??= track['ifCoverUrl'];
      tracks.add(AudioTrack.fromJson(track));
    }

    final latestPublished = json['latestPublishedAt'];
    return AudioSyncRecord(
      AudioSeries(
        id: id,
        title: title,
        description: json['description'] as String? ?? '',
        speaker: speaker,
        category: json['category'] as String? ?? '',
        language: json['language'] as String? ?? '',
        coverUrl: json['coverUrl'] as String?,
        trackCount: json['trackCount'] as int? ?? 0,
        latestPublishedAt: latestPublished is String
            ? DateTime.tryParse(latestPublished)?.toUtc()
            : null,
        channelId: json['channelId'] as String?,
        channelName: json['channelName'] as String?,
        channelThumbnail: json['channelThumbnail'] as String?,
        groupId: json['groupId'] as String?,
        groupName: json['groupName'] as String?,
        groupIconName: json['groupIconName'] as String?,
        groupIconColor: json['groupIconColor'] as String?,
        tracks: tracks,
      ),
      latest,
      complete,
    );
  }
}
