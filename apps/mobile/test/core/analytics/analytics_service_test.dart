import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/analytics/analytics_catalog.dart';
import 'package:mobile/core/analytics/analytics_event.dart';
import 'package:mobile/core/analytics/analytics_queue.dart';
import 'package:mobile/core/analytics/analytics_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  group('AnalyticsCatalog', () {
    test('maps all canonical routes to featureKeys', () {
      expect(AnalyticsCatalog.featureKeyForRoute('/feed'), 'video_feed');
      expect(AnalyticsCatalog.featureKeyForRoute('/watch/abc123'), 'video_player');
      expect(AnalyticsCatalog.featureKeyForRoute('/watch?start=10'), 'video_player');
      expect(AnalyticsCatalog.featureKeyForRoute('/shorts'), 'shorts');
      expect(AnalyticsCatalog.featureKeyForRoute('/bible/search?q=grace'), 'bible_search');
      expect(AnalyticsCatalog.featureKeyForRoute('/bible?book=John&chapter=3'), 'bible_reader');
      expect(AnalyticsCatalog.featureKeyForRoute('/books'), 'books');
      expect(AnalyticsCatalog.featureKeyForRoute('/books/book-1'), 'books');
      expect(AnalyticsCatalog.featureKeyForRoute('/articles'), 'articles');
      expect(AnalyticsCatalog.featureKeyForRoute('/article/art-1'), 'articles');
      expect(AnalyticsCatalog.featureKeyForRoute('/audio'), 'audio_sermons');
      expect(AnalyticsCatalog.featureKeyForRoute('/audio/series/s1'), 'audio_sermons');
      expect(AnalyticsCatalog.featureKeyForRoute('/songs'), 'songs');
      expect(AnalyticsCatalog.featureKeyForRoute('/song/song-1'), 'songs');
      expect(AnalyticsCatalog.featureKeyForRoute('/words'), 'words_feed');
      expect(AnalyticsCatalog.featureKeyForRoute('/sermon-chat'), 'sermon_rag');
      expect(AnalyticsCatalog.featureKeyForRoute('/sermon-moments'), 'sermon_rag');
      expect(AnalyticsCatalog.featureKeyForRoute('/search'), 'video_search');
      expect(AnalyticsCatalog.featureKeyForRoute('/watch-plans'), 'watch_plans');
      expect(AnalyticsCatalog.featureKeyForRoute('/watch-plans/plan-1'), 'watch_plans');
      expect(AnalyticsCatalog.featureKeyForRoute('/playlists'), 'playlists');
      expect(AnalyticsCatalog.featureKeyForRoute('/watch-later'), 'playlists');
      expect(AnalyticsCatalog.featureKeyForRoute('/channels'), 'channels');
      expect(AnalyticsCatalog.featureKeyForRoute('/subscriptions'), 'channels');
      expect(AnalyticsCatalog.featureKeyForRoute('/downloads'), 'downloads');
      expect(AnalyticsCatalog.featureKeyForRoute('/saved-scriptures'), 'saved_scriptures');
      expect(AnalyticsCatalog.featureKeyForRoute('/history'), 'history');
      expect(AnalyticsCatalog.featureKeyForRoute('/settings'), 'settings');
      expect(AnalyticsCatalog.featureKeyForRoute('/preferences'), 'settings');
      expect(AnalyticsCatalog.featureKeyForRoute('/profile'), isNull);
    });

    test('kSettingDefaults contains all 16 canonical settings', () {
      expect(kSettingDefaults.keys.toSet(), {
        'themeMode',
        'isAmoled',
        'accentColor',
        'appFont',
        'defaultPage',
        'primaryBibleVersionId',
        'languages',
        'dailyReminderEnabled',
        'lockScreenWordFeedEnabled',
        'lockScreenRefreshIntervalMinutes',
        'videoBackgroundAudioHandoff',
        'readerFontSize',
        'readerFontFamily',
        'readerLineHeight',
        'readerUseSerif',
        'autoplayEnabled',
      });
    });
  });

  group('AnalyticsService route & dwell tracking', () {
    test('records screen_view with accurate durationMs on route transitions', () async {
      var now = DateTime.utc(2026, 1, 1, 12, 0, 0);
      final sentBatches = <Map<String, dynamic>>[];

      final service = AnalyticsService.forTesting(
        clock: () => now,
        deviceIdProvider: () async => 'device-123',
        platformOverride: 'android',
        appVersionOverride: '2.0.0',
        sender: (payload) async {
          sentBatches.add(payload);
        },
      );
      await service.initialize();

      service.onRouteChanged('/feed');
      now = now.add(const Duration(seconds: 15));
      // Duplicate route should be ignored without emitting or resetting timer.
      service.onRouteChanged('/feed');
      now = now.add(const Duration(seconds: 10));
      service.onRouteChanged('/bible/search?q=faith');

      expect(service.queuedCount, 1);
      await service.flush();

      expect(sentBatches, hasLength(1));
      final payload = sentBatches.first;
      expect(payload['deviceId'], 'device-123');
      expect(payload['platform'], 'android');
      expect(payload['appVersion'], '2.0.0');

      final events = payload['events'] as List;
      expect(events, hasLength(1));
      final event = events.first as Map<String, dynamic>;
      expect(event['eventType'], 'screen_view');
      expect(event['featureKey'], 'video_feed');
      expect(event['route'], '/feed');
      expect(event['durationMs'], 25000);
      expect(service.queuedCount, 0);
    });

    test('onAppPaused flushes active route dwell time and onAppResumed restarts clock', () async {
      var now = DateTime.utc(2026, 1, 1, 12, 0, 0);
      final sentEvents = <Map<String, dynamic>>[];

      final service = AnalyticsService.forTesting(
        clock: () => now,
        deviceIdProvider: () async => 'device-abc',
        platformOverride: 'ios',
        sender: (payload) async {
          sentEvents.addAll(
            (payload['events'] as List).cast<Map<String, dynamic>>(),
          );
        },
      );
      await service.initialize();

      service.onRouteChanged('/bible');
      now = now.add(const Duration(seconds: 42));
      service.onAppPaused();

      // Let unawaited flush settle.
      await Future<void>.delayed(Duration.zero);
      await Future<void>.delayed(Duration.zero);

      expect(sentEvents, hasLength(1));
      expect(sentEvents.first['eventType'], 'screen_view');
      expect(sentEvents.first['featureKey'], 'bible_reader');
      expect(sentEvents.first['durationMs'], 42000);

      // App sits paused for 10 minutes; onAppResumed resets the dwell start.
      now = now.add(const Duration(minutes: 10));
      service.onAppResumed();
      now = now.add(const Duration(seconds: 8));
      service.onRouteChanged('/shorts');
      await service.flush();

      expect(sentEvents, hasLength(2));
      expect(sentEvents.last['featureKey'], 'bible_reader');
      expect(sentEvents.last['durationMs'], 8000);
    });

    test('emits screen_view with featureKey other for unmapped routes', () async {
      var now = DateTime.utc(2026, 1, 1, 12, 0, 0);
      final sentEvents = <Map<String, dynamic>>[];

      final service = AnalyticsService.forTesting(
        clock: () => now,
        deviceIdProvider: () async => 'device-unmapped',
        platformOverride: 'android',
        sender: (payload) async {
          sentEvents.addAll(
            (payload['events'] as List).cast<Map<String, dynamic>>(),
          );
        },
      );
      await service.initialize();

      service.onRouteChanged('/profile');
      now = now.add(const Duration(seconds: 5));
      service.onRouteChanged('/feed');
      await service.flush();

      expect(sentEvents, hasLength(1));
      final event = sentEvents.first;
      expect(event['eventType'], 'screen_view');
      expect(event['route'], '/profile');
      expect(event['featureKey'], 'other');
      expect((event['featureKey'] as String?)?.isNotEmpty, isTrue);
    });
  });

  group('AnalyticsQueue offline persistence & retry', () {
    test('persists queue in SharedPreferences and retries after failure', () async {
      var now = DateTime.utc(2026, 1, 1, 12, 0, 0);
      var shouldFail = true;
      final sentBatches = <Map<String, dynamic>>[];

      final queue1 = AnalyticsQueue();
      final service1 = AnalyticsService.forTesting(
        queue: queue1,
        clock: () => now,
        deviceIdProvider: () async => 'device-offline',
        platformOverride: 'web',
        sender: (payload) async {
          if (shouldFail) throw Exception('offline');
          sentBatches.add(payload);
        },
      );
      await service1.initialize();

      service1.trackFeatureAction(
        'video_player',
        'video_play',
        metadata: {'videoId': 'vid-1'},
      );
      await service1.flush();

      // Event remains queued and persisted in SharedPreferences.
      expect(service1.queuedCount, 1);
      expect(sentBatches, isEmpty);

      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(AnalyticsQueue.storageKey);
      expect(raw, isNotNull);
      final persisted = jsonDecode(raw!) as List;
      expect(persisted, hasLength(1));

      // Simulate cold app restart reading from the same SharedPreferences.
      shouldFail = false;
      final service2 = AnalyticsService.forTesting(
        queue: AnalyticsQueue(),
        clock: () => now,
        deviceIdProvider: () async => 'device-offline',
        platformOverride: 'web',
        sender: (payload) async {
          sentBatches.add(payload);
        },
      );
      await service2.initialize();
      expect(service2.queuedCount, 1);

      await service2.flush();
      expect(service2.queuedCount, 0);
      expect(sentBatches, hasLength(1));
      expect((sentBatches.first['events'] as List).first['actionName'], 'video_play');
    });

    test('enforces 500-event ring buffer cap dropping oldest events', () async {
      final queue = AnalyticsQueue();
      await queue.load();

      for (var i = 0; i < 510; i++) {
        await queue.enqueue(
          AnalyticsEvent(
            eventType: 'feature_action',
            featureKey: 'video_feed',
            actionName: 'action_$i',
            clientTimestamp: DateTime.utc(2026, 1, 1).toIso8601String(),
          ),
        );
      }

      expect(queue.length, AnalyticsQueue.maxEvents);
      final firstBatch = queue.peekBatch(5);
      expect(firstBatch.first.actionName, 'action_10');
      expect(firstBatch.last.actionName, 'action_14');
    });
  });

  group('AnalyticsService setting & nudge tracking', () {
    test('ignores no-op setting changes and computes isDefaultValue accurately', () async {
      final now = DateTime.utc(2026, 1, 1, 12, 0, 0);
      final events = <Map<String, dynamic>>[];

      final service = AnalyticsService.forTesting(
        clock: () => now,
        deviceIdProvider: () async => 'device-settings',
        platformOverride: 'android',
        sender: (payload) async {
          events.addAll(
            (payload['events'] as List).cast<Map<String, dynamic>>(),
          );
        },
      );
      await service.initialize();

      // Equal values -> no-op
      service.trackSettingChange('themeMode', ThemeMode.system, 'system');
      service.trackSettingChange('languages', const ['en'], ['en']);
      expect(service.queuedCount, 0);

      // Non-default change
      service.trackSettingChange('themeMode', 'system', 'dark');
      // Revert back to default
      service.trackSettingChange('themeMode', 'dark', 'system');
      // Non-default font size
      service.trackSettingChange('readerFontSize', 17.0, 20.0);

      await service.flush();
      expect(events, hasLength(3));

      expect(events[0]['eventType'], 'setting_change');
      expect(events[0]['settingKey'], 'themeMode');
      expect(events[0]['previousValue'], 'system');
      expect(events[0]['settingValue'], 'dark');
      expect(events[0]['isDefaultValue'], isFalse);

      expect(events[1]['settingValue'], 'system');
      expect(events[1]['isDefaultValue'], isTrue);

      expect(events[2]['settingKey'], 'readerFontSize');
      expect(events[2]['settingValue'], '20.0');
      expect(events[2]['isDefaultValue'], isFalse);
    });

    test('serializes list setting values as JSON array strings', () async {
      final now = DateTime.utc(2026, 1, 1, 12, 0, 0);
      final events = <Map<String, dynamic>>[];

      final service = AnalyticsService.forTesting(
        clock: () => now,
        deviceIdProvider: () async => 'device-lang',
        platformOverride: 'android',
        sender: (payload) async {
          events.addAll(
            (payload['events'] as List).cast<Map<String, dynamic>>(),
          );
        },
      );
      await service.initialize();

      service.trackSettingChange('languages', ['en'], ['en', 'ta']);
      await service.flush();

      expect(events, hasLength(1));
      final event = events.first;
      expect(event['eventType'], 'setting_change');
      expect(event['settingKey'], 'languages');
      expect(event['previousValue'], '["en"]');
      expect(event['settingValue'], '["en","ta"]');
      expect(event['isDefaultValue'], isFalse);
    });

    test('tracks nudge events with metadata', () async {
      final events = <Map<String, dynamic>>[];
      final service = AnalyticsService.forTesting(
        deviceIdProvider: () async => 'device-nudge',
        platformOverride: 'android',
        sender: (payload) async {
          events.addAll(
            (payload['events'] as List).cast<Map<String, dynamic>>(),
          );
        },
      );
      await service.initialize();

      service.trackNudgeEvent(
        'nudge_shown',
        'sermon_rag',
        nudgeId: 'nudge-1',
        cohort: 'video_heavy',
        triggerReason: 'post_watch',
      );
      await service.flush();

      expect(events, hasLength(1));
      expect(events.first['eventType'], 'nudge_shown');
      expect(events.first['featureKey'], 'sermon_rag');
      expect(events.first['metadata'], {
        'nudgeId': 'nudge-1',
        'cohort': 'video_heavy',
        'triggerReason': 'post_watch',
      });
    });
  });
}
