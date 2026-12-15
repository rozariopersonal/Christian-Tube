import 'package:flutter/foundation.dart';

import '../../../core/models/video.dart';

/// Single immutable snapshot of the active video queue and mini-bar state.
@immutable
class VideoQueueState {
  final List<Video> queue;
  final int currentIndex;
  final bool isMiniBarVisible;

  const VideoQueueState({
    this.queue = const [],
    this.currentIndex = -1,
    this.isMiniBarVisible = false,
  });

  /// Currently selected video in [queue], or `null` when empty/unselected.
  Video? get currentVideo {
    if (currentIndex < 0 || currentIndex >= queue.length) {
      return null;
    }
    return queue[currentIndex];
  }

  bool get hasQueue => queue.isNotEmpty;
  int get count => queue.length;
  bool get hasNext => currentIndex >= 0 && currentIndex < queue.length - 1;
  bool get hasPrevious => currentIndex > 0 && currentIndex < queue.length;

  VideoQueueState copyWith({
    List<Video>? queue,
    int? currentIndex,
    bool? isMiniBarVisible,
  }) {
    return VideoQueueState(
      queue: queue ?? this.queue,
      currentIndex: currentIndex ?? this.currentIndex,
      isMiniBarVisible: isMiniBarVisible ?? this.isMiniBarVisible,
    );
  }
}
