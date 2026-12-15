import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/api/api_client.dart';
import 'package:mobile/core/models/local_short_item.dart';
import 'package:mobile/core/models/short.dart';
import 'package:mobile/features/shorts/services/local_shorts_storage.dart';
import 'package:mobile/features/shorts/services/shorts_orchestrator_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _MockShortsAdapter implements HttpClientAdapter {
  final Future<ResponseBody> Function(RequestOptions options) handler;
  final List<RequestOptions> requests = [];

  _MockShortsAdapter(this.handler);

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    return handler(options);
  }

  @override
  void close({bool force = false}) {}
}

ResponseBody _jsonResponse(Object data) => ResponseBody.fromString(
      jsonEncode(data),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('Short Model Duration Tests (Up to 3 minutes)', () {
    test('Short duration parsing handles mm:ss and hh:mm:ss', () {
      expect(Short.parseDurationInSeconds('01:30'), 90);
      expect(Short.parseDurationInSeconds('03:00'), 180);
      expect(Short.parseDurationInSeconds('00:45'), 45);
      expect(Short.parseDurationInSeconds('01:00:00'), 3600);
    });

    test('isShort classifies strictly by explicit type == SHORT', () {
      expect(
        Short.isShort({
          'type': 'SHORT',
          'duration': '02:30',
          'title': 'Test Clip',
        }),
        isTrue,
      );

      expect(
        Short.isShort({
          'type': 'VIDEO',
          'duration': '02:30',
          'title': 'Short Regular Video #shorts',
        }),
        isFalse,
      );

      expect(
        Short.isShort({
          'duration': '03:00',
          'title': 'No Explicit Type',
        }),
        isFalse,
      );
    });

    test('Short.fromJson correctly parses creator metadata & sourceVideoId', () {
      final json = {
        'id': 'short_yt_123',
        'title': 'Finding Peace #Shorts',
        'duration': '01:15',
        'sourceVideoId': 'sermon_full_999',
        'clipStartTime': 120.0,
        'clipEndTime': 195.0,
        'creatorName': 'Brother Mark',
        'creatorEmail': 'mark@test.com',
      };

      final short = Short.fromJson(json);
      expect(short.id, 'short_yt_123');
      expect(short.durationSeconds, 75);
      expect(short.sourceVideoId, 'sermon_full_999');
      expect(short.clipStartTime, 120.0);
      expect(short.clipEndTime, 195.0);
      expect(short.creatorName, 'Brother Mark');
      expect(short.creatorEmail, 'mark@test.com');
    });
  });

  group('LocalShortItem Model Lifecycle Tests', () {
    test('statusFromApi maps API statuses into the 3 UI statuses', () {
      expect(LocalShortItem.statusFromApi('PUBLISHED'),
          ShortCreationStatus.published);
      expect(
          LocalShortItem.statusFromApi('FAILED'), ShortCreationStatus.failed);
      expect(LocalShortItem.statusFromApi('PENDING'),
          ShortCreationStatus.submitted);
      expect(LocalShortItem.statusFromApi('PROCESSING'),
          ShortCreationStatus.submitted);
      expect(LocalShortItem.statusFromApi('UPLOADING'),
          ShortCreationStatus.submitted);
      expect(LocalShortItem.statusFromApi('QUOTA_DEFERRED'),
          ShortCreationStatus.submitted);
      expect(LocalShortItem.statusFromApi('SUBMITTED'),
          ShortCreationStatus.submitted);
      expect(LocalShortItem.statusFromApi(null), ShortCreationStatus.submitted);
    });

    test('LocalShortItem serialization, status labels, isPlayable, and toShort',
        () {
      final item = LocalShortItem(
        id: 'req_1',
        sourceVideoId: 'sermon_abc',
        sourceVideoTitle: 'Walking in the Spirit',
        sourceChannelId: 'ch_cfc',
        sourceChannelName: 'CFC Messages',
        sourceChannelThumbnail: 'https://example.com/avatar.jpg',
        language: 'en',
        title: 'Spirit Clip #Shorts',
        creatorName: 'Sister Sarah',
        creatorEmail: 'sarah@test.com',
        clipStartTime: 60.0,
        clipEndTime: 150.0,
        duration: 90.0,
        status: ShortCreationStatus.submitted,
        createdAt: DateTime(2026, 8, 28),
        cropOffsetX: -0.4,
        framingMode: ShortsFramingMode.portrait9x16,
      );

      expect(item.statusLabel, 'Submitted');
      expect(item.statusStageName, 'Submitted');
      expect(item.statusDisplay, contains('Submitted'));
      expect(item.statusIcon, Icons.schedule_rounded);
      expect(item.isPlayable, isFalse);
      expect(item.cropOffsetX, -0.4);
      expect(item.framingMode, ShortsFramingMode.portrait9x16);

      final publishedWithoutYtId = item.copyWith(
        status: ShortCreationStatus.published,
      );
      expect(publishedWithoutYtId.isPlayable, isFalse);

      final publishedItem = publishedWithoutYtId.copyWith(
        youtubeVideoId: 'ytShort1234',
      );
      expect(publishedItem.isPlayable, isTrue);
      expect(publishedItem.statusLabel, 'Published');
      expect(publishedItem.statusStageName, 'Published');

      final converted = publishedItem.toShort();
      expect(converted.id, 'ytShort1234');
      expect(converted.channelId, 'ch_cfc');
      expect(converted.channelTitle, 'CFC Messages');
      expect(converted.channelAvatarUrl, 'https://example.com/avatar.jpg');

      final failedItem = item.copyWith(
        status: ShortCreationStatus.failed,
        errorMessage: 'Source video unavailable',
      );
      expect(failedItem.isPlayable, isFalse);
      expect(failedItem.statusLabel, 'Failed');
      expect(failedItem.statusDisplay, 'Source video unavailable');

      // JSON roundtrip preserves channel & language metadata
      final json = publishedItem.toJson();
      final revived = LocalShortItem.fromJson(json);
      expect(revived.id, item.id);
      expect(revived.title, item.title);
      expect(revived.sourceChannelId, 'ch_cfc');
      expect(revived.sourceChannelName, 'CFC Messages');
      expect(revived.sourceChannelThumbnail, 'https://example.com/avatar.jpg');
      expect(revived.language, 'en');
      expect(revived.duration, 90.0);
      expect(revived.cropOffsetX, -0.4);
      expect(revived.framingMode, ShortsFramingMode.portrait9x16);
      expect(revived.status, ShortCreationStatus.published);
      expect(revived.youtubeVideoId, 'ytShort1234');
      expect(revived.isPlayable, isTrue);
    });
  });

  group('ShortsOrchestratorService server-backed tests', () {
    test('createShort posts to /shorts/requests and caches submitted item',
        () async {
      final apiClient = ApiClient();
      final adapter = _MockShortsAdapter((options) async {
        expect(options.method, 'POST');
        expect(options.path, '/shorts/requests');
        expect(options.data['sourceVideoId'], 'vid_1');
        expect(options.data['sourceChannelId'], 'ch_1');
        expect(options.data['sourceChannelName'], 'Channel One');
        expect(options.data['language'], 'ta');
        expect(options.data['framingMode'], 'portrait9x16');
        return _jsonResponse({
          'id': 'req_server_1',
          'status': 'PENDING',
          'createdAt': '2026-12-14T05:00:00.000Z',
        });
      });
      apiClient.dio.httpClientAdapter = adapter;

      final orchestrator = ShortsOrchestratorService.forTesting(
        apiClient: apiClient,
        initialItems: [],
      );

      final reqId = await orchestrator.createShort(
        sourceVideoId: 'vid_1',
        sourceVideoTitle: 'Faith Sermon',
        sourceVideoThumbnail: 'https://img.youtube.com/vi/vid_1/hqdefault.jpg',
        sourceChannelId: 'ch_1',
        sourceChannelName: 'Channel One',
        sourceChannelThumbnail: 'https://example.com/ch1.jpg',
        language: 'ta',
        title: 'Faith Clip #Shorts',
        creatorName: 'Arul',
        creatorEmail: 'arul@example.com',
        clipStartTime: 10,
        clipEndTime: 40,
        cropOffsetX: 0.25,
      );

      expect(reqId, 'req_server_1');
      expect(orchestrator.localShorts, hasLength(1));
      expect(orchestrator.localShorts.first.status,
          ShortCreationStatus.submitted);
      expect(orchestrator.localShorts.first.sourceChannelId, 'ch_1');
      expect(orchestrator.activeJobsCount, 1);

      final cached = await LocalShortsStorage.loadShorts();
      expect(cached, hasLength(1));
      expect(cached.first.id, 'req_server_1');
    });

    test('createShort rethrows API errors without adding item', () async {
      final apiClient = ApiClient();
      apiClient.dio.httpClientAdapter = _MockShortsAdapter((options) async {
        throw DioException(
          requestOptions: options,
          response: Response(requestOptions: options, statusCode: 400),
          type: DioExceptionType.badResponse,
        );
      });

      final orchestrator = ShortsOrchestratorService.forTesting(
        apiClient: apiClient,
        initialItems: [],
      );

      await expectLater(
        orchestrator.createShort(
          sourceVideoId: 'vid_1',
          sourceVideoTitle: 'Faith Sermon',
          title: 'Bad Request',
          creatorName: 'Arul',
          creatorEmail: 'arul@example.com',
          clipStartTime: 0,
          clipEndTime: 30,
        ),
        throwsA(isA<DioException>()),
      );
      expect(orchestrator.localShorts, isEmpty);
    });

    test('fetchCloudCreations maps statuses, sorts newest first, and caches',
        () async {
      final apiClient = ApiClient();
      apiClient.dio.httpClientAdapter = _MockShortsAdapter((options) async {
        expect(options.method, 'GET');
        expect(options.path, '/shorts/my-creations');
        return _jsonResponse([
          {
            'id': 'req_old',
            'sourceVideoId': 'v1',
            'sourceVideoTitle': 'Old Sermon',
            'title': 'Old Clip',
            'status': 'PROCESSING',
            'createdAt': '2026-12-01T10:00:00.000Z',
          },
          {
            'id': 'req_new',
            'sourceVideoId': 'v2',
            'sourceVideoTitle': 'New Sermon',
            'title': 'New Published',
            'status': 'PUBLISHED',
            'youtubeVideoId': 'yt_pub_1',
            'createdAt': '2026-12-10T10:00:00.000Z',
          },
          {
            'id': 'req_fail',
            'sourceVideoId': 'v3',
            'sourceVideoTitle': 'Failed Sermon',
            'title': 'Failed Clip',
            'status': 'FAILED',
            'errorMessage': 'Quota error',
            'createdAt': '2026-12-05T10:00:00.000Z',
          },
        ]);
      });

      final orchestrator = ShortsOrchestratorService.forTesting(
        apiClient: apiClient,
        initialItems: [],
      );

      await orchestrator.fetchCloudCreations();

      expect(orchestrator.localShorts.map((e) => e.id).toList(),
          ['req_new', 'req_fail', 'req_old']);
      expect(orchestrator.localShorts[0].status, ShortCreationStatus.published);
      expect(orchestrator.localShorts[0].isPlayable, isTrue);
      expect(orchestrator.localShorts[1].status, ShortCreationStatus.failed);
      expect(orchestrator.localShorts[2].status, ShortCreationStatus.submitted);
      expect(orchestrator.activeJobsCount, 1);
    });

    test('deleteShort calls DELETE /shorts/requests/:id and removes item',
        () async {
      final apiClient = ApiClient();
      final adapter = _MockShortsAdapter((options) async {
        return _jsonResponse({'deleted': true});
      });
      apiClient.dio.httpClientAdapter = adapter;

      final orchestrator = ShortsOrchestratorService.forTesting(
        apiClient: apiClient,
        initialItems: [
          LocalShortItem(
            id: 'req_del_1',
            sourceVideoId: 'v1',
            sourceVideoTitle: 'Sermon',
            title: 'Pending Clip',
            creatorName: 'User',
            creatorEmail: 'u@test.com',
            clipStartTime: 0,
            clipEndTime: 30,
            duration: 30,
            status: ShortCreationStatus.submitted,
            createdAt: DateTime(2026, 12, 1),
          ),
        ],
      );

      await orchestrator.deleteShort('req_del_1');

      expect(orchestrator.localShorts, isEmpty);
      expect(
        adapter.requests
            .any((r) => r.method == 'DELETE' && r.path == '/shorts/requests/req_del_1'),
        isTrue,
      );
    });
  });
}
