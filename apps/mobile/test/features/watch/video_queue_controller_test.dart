import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/features/watch/controllers/video_queue_controller.dart';
import 'package:mobile/features/watch/models/video_queue_state.dart';

Video _makeVideo(String id, {String? title}) {
  return Video(
    id: id,
    title: title ?? 'Video $id',
    thumbnailUrl: 'https://example.com/$id.jpg',
    channelId: 'ch-$id',
    channelTitle: 'Channel $id',
    publishedAt: DateTime(2026, 1, 1),
  );
}

void main() {
  late VideoQueueController controller;
  late Video v1;
  late Video v2;
  late Video v3;
  late Video v4;

  setUp(() {
    controller = VideoQueueController();
    v1 = _makeVideo('1');
    v2 = _makeVideo('2');
    v3 = _makeVideo('3');
    v4 = _makeVideo('4');
  });

  tearDown(() {
    controller.dispose();
  });

  group('VideoQueueState', () {
    test('has expected defaults and derived getters when empty', () {
      const state = VideoQueueState();
      expect(state.queue, isEmpty);
      expect(state.currentIndex, -1);
      expect(state.isMiniBarVisible, isFalse);
      expect(state.currentVideo, isNull);
      expect(state.hasQueue, isFalse);
      expect(state.count, 0);
      expect(state.hasNext, isFalse);
      expect(state.hasPrevious, isFalse);
    });

    test('derived getters reflect position in queue and copyWith updates', () {
      final state = VideoQueueState(
        queue: [v1, v2, v3],
        currentIndex: 1,
        isMiniBarVisible: true,
      );
      expect(state.currentVideo?.id, '2');
      expect(state.hasQueue, isTrue);
      expect(state.count, 3);
      expect(state.hasNext, isTrue);
      expect(state.hasPrevious, isTrue);

      final atStart = state.copyWith(currentIndex: 0);
      expect(atStart.hasPrevious, isFalse);
      expect(atStart.hasNext, isTrue);

      final atEnd = state.copyWith(currentIndex: 2);
      expect(atEnd.hasPrevious, isTrue);
      expect(atEnd.hasNext, isFalse);

      final outOfRange = state.copyWith(currentIndex: 99);
      expect(outOfRange.currentVideo, isNull);
      expect(outOfRange.hasNext, isFalse);
      expect(outOfRange.hasPrevious, isFalse);
    });
  });

  group('VideoQueueController', () {
    test('exposes shared singleton instance', () {
      expect(VideoQueueController.instance, isA<VideoQueueController>());
    });

    test('playNow inserts at front when absent and jumps when present', () {
      var notifications = 0;
      controller.addListener(() => notifications++);

      controller.playNow(v1);
      expect(controller.state.queue.map((v) => v.id), ['1']);
      expect(controller.state.currentIndex, 0);
      expect(controller.state.currentVideo?.id, '1');
      expect(controller.state.isMiniBarVisible, isTrue);
      expect(notifications, 1);

      controller.playNow(v2);
      expect(controller.state.queue.map((v) => v.id), ['2', '1']);
      expect(controller.state.currentIndex, 0);
      expect(controller.state.currentVideo?.id, '2');
      expect(notifications, 2);

      controller.dismissMiniBar();
      expect(controller.state.isMiniBarVisible, isFalse);

      controller.playNow(v1);
      expect(controller.state.queue.map((v) => v.id), ['2', '1']);
      expect(controller.state.currentIndex, 1);
      expect(controller.state.currentVideo?.id, '1');
      expect(controller.state.isMiniBarVisible, isTrue);
    });

    test('playNext handles empty queue, insertion, and deduplication', () {
      // Empty queue -> becomes active at index 0 with mini-bar visible.
      controller.playNext(v1);
      expect(controller.state.queue.map((v) => v.id), ['1']);
      expect(controller.state.currentIndex, 0);
      expect(controller.state.isMiniBarVisible, isTrue);

      // Build queue [1, 2, 3, 4] with currentIndex = 1 (v2 playing).
      controller.setQueue([v1, v2, v3, v4], initialIndex: 1);

      // No-op when video is already currentVideo.
      var notifications = 0;
      controller.addListener(() => notifications++);
      controller.playNext(v2);
      expect(notifications, 0);
      expect(controller.state.queue.map((v) => v.id), ['1', '2', '3', '4']);
      expect(controller.state.currentIndex, 1);

      // Deduplicate item located after currentIndex (v4 -> index 2).
      controller.playNext(v4);
      expect(controller.state.queue.map((v) => v.id), ['1', '2', '4', '3']);
      expect(controller.state.currentIndex, 1);
      expect(controller.state.currentVideo?.id, '2');

      // Deduplicate item located before currentIndex (v1 -> after v2).
      controller.playNext(v1);
      expect(controller.state.queue.map((v) => v.id), ['2', '1', '4', '3']);
      expect(controller.state.currentIndex, 0);
      expect(controller.state.currentVideo?.id, '2');

      // Insert brand new video after currentIndex.
      final v5 = _makeVideo('5');
      controller.playNext(v5);
      expect(controller.state.queue.map((v) => v.id), ['2', '5', '1', '4', '3']);
      expect(controller.state.currentIndex, 0);
      expect(controller.state.currentVideo?.id, '2');
    });

    test('addToQueue appends unique items and activates when empty', () {
      controller.addToQueue(v1);
      expect(controller.state.queue.map((v) => v.id), ['1']);
      expect(controller.state.currentIndex, 0);
      expect(controller.state.isMiniBarVisible, isTrue);

      controller.addToQueue(v2);
      expect(controller.state.queue.map((v) => v.id), ['1', '2']);
      expect(controller.state.currentIndex, 0);

      // Duplicate is ignored.
      var notifications = 0;
      controller.addListener(() => notifications++);
      controller.addToQueue(v1);
      expect(notifications, 0);
      expect(controller.state.count, 2);
    });

    test('setQueue replaces queue and clamps initialIndex', () {
      controller.setQueue([v1, v2, v3], initialIndex: 10);
      expect(controller.state.queue.map((v) => v.id), ['1', '2', '3']);
      expect(controller.state.currentIndex, 2);
      expect(controller.state.isMiniBarVisible, isTrue);

      controller.setQueue([v1, v2], initialIndex: -3);
      expect(controller.state.currentIndex, 0);

      controller.setQueue([]);
      expect(controller.state.hasQueue, isFalse);
      expect(controller.state.currentIndex, -1);
      expect(controller.state.isMiniBarVisible, isFalse);
    });

    test('selectAt selects valid index and ignores out-of-bounds', () {
      controller.setQueue([v1, v2, v3]);
      controller.dismissMiniBar();

      controller.selectAt(-1);
      controller.selectAt(3);
      expect(controller.state.currentIndex, 0);
      expect(controller.state.isMiniBarVisible, isFalse);

      controller.selectAt(2);
      expect(controller.state.currentIndex, 2);
      expect(controller.state.currentVideo?.id, '3');
      expect(controller.state.isMiniBarVisible, isTrue);
    });

    test('skipNext and skipPrevious navigate and return null at boundaries', () {
      expect(controller.skipNext(), isNull);
      expect(controller.skipPrevious(), isNull);

      controller.setQueue([v1, v2, v3], initialIndex: 0);
      expect(controller.skipPrevious(), isNull);
      expect(controller.skipNext()?.id, '2');
      expect(controller.skipNext()?.id, '3');
      expect(controller.skipNext(), isNull);
      expect(controller.skipPrevious()?.id, '2');
      expect(controller.skipPrevious()?.id, '1');
      expect(controller.skipPrevious(), isNull);
    });

    test('removeAt keeps currentIndex aligned and resets when empty', () {
      controller.setQueue([v1, v2, v3, v4], initialIndex: 2); // v3 active

      // Out-of-bounds ignored.
      controller.removeAt(-1);
      controller.removeAt(4);
      expect(controller.state.count, 4);

      // Remove before currentIndex -> currentIndex decrements.
      controller.removeAt(0); // [v2, v3, v4], active v3 at 1
      expect(controller.state.queue.map((v) => v.id), ['2', '3', '4']);
      expect(controller.state.currentIndex, 1);
      expect(controller.state.currentVideo?.id, '3');

      // Remove after currentIndex -> currentIndex unchanged.
      controller.removeAt(2); // [v2, v3], active v3 at 1
      expect(controller.state.queue.map((v) => v.id), ['2', '3']);
      expect(controller.state.currentIndex, 1);

      // Remove currentIndex at end -> clamps to new last index.
      controller.removeAt(1); // [v2], active v2 at 0
      expect(controller.state.queue.map((v) => v.id), ['2']);
      expect(controller.state.currentIndex, 0);
      expect(controller.state.currentVideo?.id, '2');

      // Remove last remaining item -> resets state.
      controller.removeAt(0);
      expect(controller.state.hasQueue, isFalse);
      expect(controller.state.currentIndex, -1);
      expect(controller.state.isMiniBarVisible, isFalse);
    });

    test('reorder handles ReorderableListView semantics and keeps currentIndex', () {
      controller.setQueue([v1, v2, v3, v4], initialIndex: 1); // v2 active

      // Out-of-bounds or no-op reorder.
      controller.reorder(-1, 2);
      controller.reorder(1, 1);
      controller.reorder(1, 2); // newIndex > oldIndex adjusts to 1 == oldIndex
      expect(controller.state.queue.map((v) => v.id), ['1', '2', '3', '4']);
      expect(controller.state.currentIndex, 1);

      // Move item before currentIndex (v1 at 0) to after v3 (newIndex = 3 -> target 2).
      controller.reorder(0, 3);
      expect(controller.state.queue.map((v) => v.id), ['2', '3', '1', '4']);
      expect(controller.state.currentIndex, 0);
      expect(controller.state.currentVideo?.id, '2');

      // Move item after currentIndex (v4 at 3) to before v2 (newIndex = 0).
      controller.reorder(3, 0);
      expect(controller.state.queue.map((v) => v.id), ['4', '2', '3', '1']);
      expect(controller.state.currentIndex, 1);
      expect(controller.state.currentVideo?.id, '2');

      // Move active item itself (v2 at 1) to end (newIndex = 4 -> target 3).
      controller.reorder(1, 4);
      expect(controller.state.queue.map((v) => v.id), ['4', '3', '1', '2']);
      expect(controller.state.currentIndex, 3);
      expect(controller.state.currentVideo?.id, '2');
    });

    test('clear, dismissMiniBar, and showMiniBar manage visibility', () {
      // showMiniBar on empty queue is a no-op.
      var notifications = 0;
      controller.addListener(() => notifications++);
      controller.showMiniBar();
      expect(notifications, 0);
      expect(controller.state.isMiniBarVisible, isFalse);

      controller.setQueue([v1, v2]);
      expect(controller.state.isMiniBarVisible, isTrue);

      controller.dismissMiniBar();
      expect(controller.state.isMiniBarVisible, isFalse);
      controller.dismissMiniBar(); // no-op when already hidden
      expect(controller.state.isMiniBarVisible, isFalse);

      controller.showMiniBar();
      expect(controller.state.isMiniBarVisible, isTrue);
      controller.showMiniBar(); // no-op when already visible
      expect(controller.state.isMiniBarVisible, isTrue);

      controller.clear();
      expect(controller.state.hasQueue, isFalse);
      expect(controller.state.currentIndex, -1);
      expect(controller.state.isMiniBarVisible, isFalse);
    });
  });
}
