import 'package:flutter/foundation.dart';

import '../../../core/models/video.dart';
import '../models/video_queue_state.dart';

/// Manages the active video playback queue and mini-bar visibility.
///
/// Broadcasts an immutable [VideoQueueState] snapshot via [ChangeNotifier].
class VideoQueueController extends ChangeNotifier {
  static final VideoQueueController instance = VideoQueueController();

  VideoQueueController();

  VideoQueueState _state = const VideoQueueState();
  VideoQueueState get state => _state;

  /// Plays [video] immediately.
  ///
  /// If [video] is already in the queue, jumps to its existing index;
  /// otherwise inserts it at index 0. Always reveals the mini-bar.
  void playNow(Video video) {
    final existingIndex = _state.queue.indexWhere((v) => v.id == video.id);
    if (existingIndex != -1) {
      _state = _state.copyWith(
        currentIndex: existingIndex,
        isMiniBarVisible: true,
      );
    } else {
      final updated = List<Video>.unmodifiable([video, ..._state.queue]);
      _state = _state.copyWith(
        queue: updated,
        currentIndex: 0,
        isMiniBarVisible: true,
      );
    }
    notifyListeners();
  }

  /// Inserts [video] immediately after the currently playing item.
  ///
  /// If the queue is empty, [video] becomes the active item at index 0 and the
  /// mini-bar is shown. If [video] is already queued elsewhere, it is moved
  /// without interrupting the currently playing video.
  void playNext(Video video) {
    if (_state.queue.isEmpty) {
      _state = VideoQueueState(
        queue: List<Video>.unmodifiable([video]),
        currentIndex: 0,
        isMiniBarVisible: true,
      );
      notifyListeners();
      return;
    }

    final existingIndex = _state.queue.indexWhere((v) => v.id == video.id);
    if (existingIndex == _state.currentIndex) {
      return;
    }

    final updated = List<Video>.from(_state.queue);
    var nextCurrentIndex = _state.currentIndex;

    if (existingIndex != -1) {
      updated.removeAt(existingIndex);
      if (existingIndex < nextCurrentIndex) {
        nextCurrentIndex -= 1;
      }
    }

    final insertIndex = (nextCurrentIndex + 1).clamp(0, updated.length);
    updated.insert(insertIndex, video);

    _state = _state.copyWith(
      queue: List<Video>.unmodifiable(updated),
      currentIndex: nextCurrentIndex,
    );
    notifyListeners();
  }

  /// Appends [video] to the end of the queue if not already present.
  ///
  /// If the queue was empty, selects index 0 and shows the mini-bar.
  void addToQueue(Video video) {
    if (_state.queue.any((v) => v.id == video.id)) {
      return;
    }

    if (_state.queue.isEmpty) {
      _state = VideoQueueState(
        queue: List<Video>.unmodifiable([video]),
        currentIndex: 0,
        isMiniBarVisible: true,
      );
    } else {
      _state = _state.copyWith(
        queue: List<Video>.unmodifiable([..._state.queue, video]),
      );
    }
    notifyListeners();
  }

  /// Replaces the entire queue with [videos] starting at [initialIndex].
  void setQueue(List<Video> videos, {int initialIndex = 0}) {
    if (videos.isEmpty) {
      _state = const VideoQueueState();
      notifyListeners();
      return;
    }

    final clampedIndex = initialIndex.clamp(0, videos.length - 1);
    _state = VideoQueueState(
      queue: List<Video>.unmodifiable(videos),
      currentIndex: clampedIndex,
      isMiniBarVisible: true,
    );
    notifyListeners();
  }

  /// Selects the video at [index] if within bounds.
  void selectAt(int index) {
    if (index < 0 || index >= _state.queue.length) {
      return;
    }
    _state = _state.copyWith(
      currentIndex: index,
      isMiniBarVisible: true,
    );
    notifyListeners();
  }

  /// Advances to the next video in the queue, or returns `null` if at the end.
  Video? skipNext() {
    if (!_state.hasNext) {
      return null;
    }
    _state = _state.copyWith(currentIndex: _state.currentIndex + 1);
    notifyListeners();
    return _state.currentVideo;
  }

  /// Moves to the previous video in the queue, or returns `null` if at start.
  Video? skipPrevious() {
    if (!_state.hasPrevious) {
      return null;
    }
    _state = _state.copyWith(currentIndex: _state.currentIndex - 1);
    notifyListeners();
    return _state.currentVideo;
  }

  /// Removes the item at [index], keeping [VideoQueueState.currentIndex] aligned.
  void removeAt(int index) {
    if (index < 0 || index >= _state.queue.length) {
      return;
    }

    final updated = List<Video>.from(_state.queue)..removeAt(index);
    if (updated.isEmpty) {
      _state = const VideoQueueState();
      notifyListeners();
      return;
    }

    var nextCurrentIndex = _state.currentIndex;
    if (nextCurrentIndex != -1) {
      if (index < nextCurrentIndex) {
        nextCurrentIndex -= 1;
      } else if (index == nextCurrentIndex) {
        nextCurrentIndex = nextCurrentIndex.clamp(0, updated.length - 1);
      }
    }

    _state = _state.copyWith(
      queue: List<Video>.unmodifiable(updated),
      currentIndex: nextCurrentIndex,
    );
    notifyListeners();
  }

  /// Reorders an item from [oldIndex] to [newIndex].
  ///
  /// Handles Flutter [ReorderableListView] `newIndex > oldIndex` semantics and
  /// keeps [VideoQueueState.currentIndex] pointing at the same active video.
  void reorder(int oldIndex, int newIndex) {
    if (oldIndex < 0 || oldIndex >= _state.queue.length) {
      return;
    }

    var targetIndex = newIndex;
    if (targetIndex > oldIndex) {
      targetIndex -= 1;
    }
    targetIndex = targetIndex.clamp(0, _state.queue.length - 1);

    if (oldIndex == targetIndex) {
      return;
    }

    final updated = List<Video>.from(_state.queue);
    final moved = updated.removeAt(oldIndex);
    updated.insert(targetIndex, moved);

    var nextCurrentIndex = _state.currentIndex;
    if (nextCurrentIndex != -1) {
      if (nextCurrentIndex == oldIndex) {
        nextCurrentIndex = targetIndex;
      } else if (oldIndex < nextCurrentIndex &&
          targetIndex >= nextCurrentIndex) {
        nextCurrentIndex -= 1;
      } else if (oldIndex > nextCurrentIndex &&
          targetIndex <= nextCurrentIndex) {
        nextCurrentIndex += 1;
      }
    }

    _state = _state.copyWith(
      queue: List<Video>.unmodifiable(updated),
      currentIndex: nextCurrentIndex,
    );
    notifyListeners();
  }

  /// Clears the queue and hides the mini-bar.
  void clear() {
    _state = const VideoQueueState();
    notifyListeners();
  }

  /// Hides the mini-bar without clearing the queue.
  void dismissMiniBar() {
    if (!_state.isMiniBarVisible) {
      return;
    }
    _state = _state.copyWith(isMiniBarVisible: false);
    notifyListeners();
  }

  /// Shows the mini-bar when a queue is present.
  void showMiniBar() {
    if (!_state.hasQueue || _state.isMiniBarVisible) {
      return;
    }
    _state = _state.copyWith(isMiniBarVisible: true);
    notifyListeners();
  }
}
