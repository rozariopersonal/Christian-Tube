import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../../core/models/video.dart';
import '../../profile/user_service.dart';

/// Playback information retained while the watch page is minimized.
@immutable
class VideoMiniPlayerSession {
  final int id;
  final String videoId;
  final String title;
  final Video? video;
  final double position;
  final bool isPlaying;
  final List<Video>? playlist;
  final String? playlistTitle;
  final int playlistIndex;

  const VideoMiniPlayerSession({
    required this.id,
    required this.videoId,
    required this.title,
    required this.position,
    required this.isPlaying,
    this.video,
    this.playlist,
    this.playlistTitle,
    this.playlistIndex = 0,
  });

  VideoMiniPlayerSession copyWith({double? position, bool? isPlaying}) =>
      VideoMiniPlayerSession(
        id: id,
        videoId: videoId,
        title: title,
        video: video,
        position: position ?? this.position,
        isPlaying: isPlaying ?? this.isPlaying,
        playlist: playlist,
        playlistTitle: playlistTitle,
        playlistIndex: playlistIndex,
      );
}

class VideoMiniPlayerController extends ChangeNotifier {
  static final instance = VideoMiniPlayerController(
    onSavePosition: (id, position) =>
        UserService().saveVideoPosition(id, position),
    onComplete: (id) => UserService().markVideoCompleted(id),
  );

  final Future<void> Function(String, double)? onSavePosition;
  final Future<void> Function(String)? onComplete;
  VideoMiniPlayerController({this.onSavePosition, this.onComplete});

  VideoMiniPlayerSession? _session;
  VideoMiniPlayerSession? get session => _session;
  int _nextId = 0;
  Timer? _saveTimer;
  double? _lastSavedPosition;

  void minimize({
    required String videoId,
    required double position,
    required bool isPlaying,
    Video? video,
    List<Video>? playlist,
    String? playlistTitle,
    int playlistIndex = 0,
  }) {
    _flushPosition();
    _lastSavedPosition = null;
    _session = VideoMiniPlayerSession(
      id: ++_nextId,
      videoId: videoId,
      title: video?.title ?? 'Video',
      video: video,
      position: position.isFinite && position > 0 ? position : 0,
      isPlaying: isPlaying,
      playlist: playlist == null ? null : List<Video>.unmodifiable(playlist),
      playlistTitle: playlistTitle,
      playlistIndex: playlistIndex,
    );
    notifyListeners();
  }

  void updatePosition(int id, Duration position) {
    final current = _session;
    if (current == null || current.id != id || position.isNegative) return;
    _session = current.copyWith(position: position.inMilliseconds / 1000);
    if (onSavePosition != null && !(_saveTimer?.isActive ?? false)) {
      _saveTimer = Timer(const Duration(seconds: 30), _flushPosition);
    }
  }

  void updatePlayback(int id, bool isPlaying) {
    final current = _session;
    if (current == null || current.id != id || current.isPlaying == isPlaying) {
      return;
    }
    _session = current.copyWith(isPlaying: isPlaying);
    if (!isPlaying) _flushPosition();
    notifyListeners();
  }

  VideoMiniPlayerSession? take() {
    final current = _session;
    _flushPosition();
    if (current != null) {
      _session = null;
      notifyListeners();
    }
    return current;
  }

  void dismiss() => take();

  void complete(int id) {
    final current = _session;
    if (current == null || current.id != id) return;
    _saveTimer?.cancel();
    _saveTimer = null;
    _session = null;
    notifyListeners();
    final complete = onComplete;
    if (complete != null) {
      unawaited(complete(current.videoId).catchError((Object _) {}));
    }
  }

  void _flushPosition() {
    _saveTimer?.cancel();
    _saveTimer = null;
    final current = _session;
    final save = onSavePosition;
    if (current != null &&
        current.position > 0 &&
        current.position != _lastSavedPosition &&
        save != null) {
      _lastSavedPosition = current.position;
      unawaited(
          save(current.videoId, current.position).catchError((Object _) {}));
    }
  }

  @override
  void dispose() {
    _flushPosition();
    super.dispose();
  }
}
