import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/audio/controllers/audio_downloads_controller.dart';
import 'package:mobile/features/audio/models/audio_series.dart';
import 'package:mobile/features/audio/models/audio_track.dart';
import 'package:mobile/features/audio/services/audio_download_service.dart';
import 'package:mobile/features/audio/services/audio_local_library.dart';
import 'package:mobile/features/audio/services/audio_local_store.dart';
import 'package:path/path.dart' as p;
import 'package:shared_preferences/shared_preferences.dart';

AudioTrack _makeTrack(
  String id, {
  String seriesId = 'romans_series',
  String seriesTitle = 'Book of Romans',
  String? audioUrl,
  String? streamUrl,
  bool downloadAllowed = true,
  String? coverUrl = 'https://cdn.example.com/covers/romans.jpg',
}) {
  return AudioTrack(
    id: id,
    title: 'Message $id',
    seriesId: seriesId,
    seriesTitle: seriesTitle,
    durationSeconds: 1800,
    audioUrl: audioUrl ?? 'https://example.com/$id.mp3',
    streamUrl: streamUrl,
    downloadAllowed: downloadAllowed,
    coverUrl: coverUrl,
    languages: const ['en'],
    contentKind: 'sermon',
  );
}

AudioSeries _makeSeries(String id) {
  return AudioSeries(
    id: id,
    title: 'Book of Romans',
    description: 'Verse-by-verse study',
    coverUrl: 'https://cdn.example.com/covers/romans.jpg',
    trackCount: 16,
    category: 'Teachings',
    language: 'en',
    languages: const ['en'],
    collectionType: 'series',
  );
}

Future<void> _waitFor(
  bool Function() predicate, {
  Duration timeout = const Duration(seconds: 5),
}) async {
  final deadline = DateTime.now().add(timeout);
  while (DateTime.now().isBefore(deadline)) {
    if (predicate()) return;
    await Future<void>.delayed(const Duration(milliseconds: 20));
  }
  expect(predicate(), isTrue, reason: 'Timed out waiting for condition');
}

void main() {
  late Directory tempDir;
  late AudioLocalStore localStore;
  late AudioLocalLibrary library;
  late HttpServer server;
  late int port;

  // Dynamic request handler overridden per test.
  FutureOr<void> Function(HttpRequest request)? requestHandler;

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    tempDir = await Directory.systemTemp.createTemp('audio_downloads_t8_');
    localStore = AudioLocalStore.forTesting();
    library = AudioLocalLibrary(
      overrideBaseDir: () => tempDir,
      localStore: localStore,
      isSupportedOverride: true,
    );
    requestHandler = null;
    server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    port = server.port;
    server.listen((req) async {
      final handler = requestHandler;
      if (handler != null) {
        await handler(req);
      } else {
        req.response.statusCode = HttpStatus.notFound;
        await req.response.close();
      }
    });
  });

  tearDown(() async {
    try {
      await server.close(force: true);
    } catch (_) {}
    try {
      if (await tempDir.exists()) {
        await tempDir.delete(recursive: true);
      }
    } catch (_) {}
  });

  String serverUrl(String path) => 'http://127.0.0.1:$port/$path';

  group('Pinned metadata before transfer', () {
    test('persists TrackSnapshot and SeriesSnapshot before bytes arrive',
        () async {
      final requestArrived = Completer<void>();
      requestHandler = (req) async {
        if (!requestArrived.isCompleted) requestArrived.complete();
        // Hold open without sending bytes.
      };

      final service = AudioDownloadService(
        library: library,
        localStore: localStore,
        isSupportedOverride: true,
      );
      addTearDown(service.dispose);

      final track = _makeTrack('pin_1', audioUrl: serverUrl('pin_1.mp3'));
      final series = _makeSeries(track.seriesId);

      await service.downloadTracks([track], series: series);
      await requestArrived.future;

      final pinnedTrack = await localStore.getTrackSnapshot('pin_1');
      final pinnedSeries = await localStore.getSeriesSnapshot(track.seriesId);

      expect(pinnedTrack, isNotNull);
      expect(pinnedTrack!.title, 'Message pin_1');
      expect(pinnedTrack.seriesTitle, 'Book of Romans');
      expect(pinnedTrack.coverUrl, 'https://cdn.example.com/covers/romans.jpg');
      expect(pinnedTrack.toJson().containsKey('speaker'), isFalse);

      expect(pinnedSeries, isNotNull);
      expect(pinnedSeries!.title, 'Book of Romans');
      expect(pinnedSeries.toJson().containsKey('speaker'), isFalse);

      await service.cancelDownload('pin_1');
    });

    test('cold offline startup restores completed track from pinned snapshots',
        () async {
      final payload = Uint8List.fromList(List<int>.generate(2048, (i) => i % 251));
      requestHandler = (req) async {
        req.response.statusCode = HttpStatus.ok;
        req.response.headers.set(HttpHeaders.contentLengthHeader, payload.length);
        req.response.headers.set(HttpHeaders.etagHeader, '"v1-cold"');
        req.response.add(payload);
        await req.response.close();
      };

      final firstService = AudioDownloadService(
        library: library,
        localStore: localStore,
        isSupportedOverride: true,
      );
      final track = _makeTrack('cold_1', audioUrl: serverUrl('cold_1.mp3'));
      await firstService.downloadTracks([track], series: _makeSeries(track.seriesId));
      await _waitFor(() => firstService.isDownloaded('cold_1'));
      firstService.dispose();

      // Simulate fresh process start offline with zero catalog data.
      final coldService = AudioDownloadService(
        library: library,
        localStore: localStore,
        isSupportedOverride: true,
      );
      final controller = AudioDownloadsController(downloadService: coldService);
      addTearDown(() {
        controller.dispose();
        coldService.dispose();
      });

      await controller.reconcileOnStartup();

      expect(controller.state.downloadedTracks, hasLength(1));
      expect(controller.state.downloadedTracks.first.track.id, 'cold_1');
      expect(controller.state.downloadedTracks.first.track.title, 'Message cold_1');
      expect(controller.state.downloadedTracks.first.track.seriesTitle, 'Book of Romans');
      expect(controller.state.totalBytes, payload.length);
    });
  });

  group('Resumable .part transfers & atomic rename', () {
    test('downloads to .part, verifies Content-Length, and atomically renames',
        () async {
      final payload = Uint8List.fromList(List<int>.generate(4096, (i) => i % 256));
      requestHandler = (req) async {
        req.response.statusCode = HttpStatus.ok;
        req.response.headers.set(HttpHeaders.contentLengthHeader, payload.length);
        req.response.headers.set(HttpHeaders.etagHeader, '"etag-atomic"');
        req.response.add(payload);
        await req.response.close();
      };

      final service = AudioDownloadService(
        library: library,
        localStore: localStore,
        isSupportedOverride: true,
      );
      addTearDown(service.dispose);

      final track = _makeTrack('atomic_1', audioUrl: serverUrl('atomic_1.mp3'));
      await service.downloadTracks([track]);
      await _waitFor(() => service.isDownloaded('atomic_1'));

      final finalPath = await library.pathFor(track);
      final partPath = await library.partPathFor(track);
      expect(await File(finalPath).exists(), isTrue);
      expect(await File(partPath).exists(), isFalse);
      expect(await File(finalPath).readAsBytes(), equals(payload));
      expect(service.entryFor('atomic_1')!.bytesTotal, payload.length);
    });

    test('resumes .part with HTTP Range when ETag validator matches', () async {
      final fullPayload =
          Uint8List.fromList(List<int>.generate(4000, (i) => (i * 7) % 256));
      final firstHalf = fullPayload.sublist(0, 1500);
      final receivedRanges = <String?>[];
      final receivedIfRanges = <String?>[];

      requestHandler = (req) async {
        final range = req.headers.value(HttpHeaders.rangeHeader);
        final ifRange = req.headers.value(HttpHeaders.ifRangeHeader);
        receivedRanges.add(range);
        receivedIfRanges.add(ifRange);

        if (range == 'bytes=1500-' && ifRange == '"etag-match"') {
          final rest = fullPayload.sublist(1500);
          req.response.statusCode = HttpStatus.partialContent;
          req.response.headers.set(HttpHeaders.etagHeader, '"etag-match"');
          req.response.headers.set(
            HttpHeaders.contentRangeHeader,
            'bytes 1500-${fullPayload.length - 1}/${fullPayload.length}',
          );
          req.response.headers.set(HttpHeaders.contentLengthHeader, rest.length);
          req.response.add(rest);
          await req.response.close();
        } else {
          req.response.statusCode = HttpStatus.ok;
          req.response.headers.set(HttpHeaders.etagHeader, '"etag-match"');
          req.response.headers
              .set(HttpHeaders.contentLengthHeader, fullPayload.length);
          req.response.add(fullPayload);
          await req.response.close();
        }
      };

      final track = _makeTrack('resume_ok', audioUrl: serverUrl('resume_ok.mp3'));
      final partPath = await library.partPathFor(track);
      await File(partPath).writeAsBytes(firstHalf);
      await library.pinMetadataBeforeDownload(track);
      await library.upsertRecord(
        AudioDownloadRecord(
          trackId: track.id,
          seriesId: track.seriesId,
          localRelativePath: library.relativePathFor(track),
          status: 'paused',
          bytesReceived: firstHalf.length,
          expectedBytes: fullPayload.length,
          etag: '"etag-match"',
          sourceUrl: track.audioUrl,
          updatedAtMs: DateTime.now().toUtc().millisecondsSinceEpoch,
        ),
      );

      final service = AudioDownloadService(
        library: library,
        localStore: localStore,
        isSupportedOverride: true,
      );
      addTearDown(service.dispose);

      await service.reconcileOnStartup();
      expect(service.entryFor('resume_ok')!.status, AudioDownloadStatus.paused);

      await service.resumeDownload('resume_ok');
      await _waitFor(() => service.isDownloaded('resume_ok'));

      expect(receivedRanges, ['bytes=1500-']);
      expect(receivedIfRanges, ['"etag-match"']);

      final finalFile = File(await library.pathFor(track));
      expect(await finalFile.exists(), isTrue);
      expect(await File(partPath).exists(), isFalse);
      expect(await finalFile.readAsBytes(), equals(fullPayload));
    });

    test('restarts cleanly from byte 0 when ETag validator changes', () async {
      final stalePart = Uint8List.fromList(List<int>.filled(1000, 99));
      final newPayload =
          Uint8List.fromList(List<int>.generate(2500, (i) => (i + 3) % 256));
      var requestCount = 0;

      requestHandler = (req) async {
        requestCount++;
        final ifRange = req.headers.value(HttpHeaders.ifRangeHeader);
        // Server sees stale ETag under If-Range and replies 200 OK with new file.
        expect(ifRange, '"etag-old"');
        req.response.statusCode = HttpStatus.ok;
        req.response.headers.set(HttpHeaders.etagHeader, '"etag-new"');
        req.response.headers
            .set(HttpHeaders.contentLengthHeader, newPayload.length);
        req.response.add(newPayload);
        await req.response.close();
      };

      final track =
          _makeTrack('resume_stale', audioUrl: serverUrl('resume_stale.mp3'));
      final partPath = await library.partPathFor(track);
      await File(partPath).writeAsBytes(stalePart);
      await library.pinMetadataBeforeDownload(track);
      await library.upsertRecord(
        AudioDownloadRecord(
          trackId: track.id,
          seriesId: track.seriesId,
          localRelativePath: library.relativePathFor(track),
          status: 'paused',
          bytesReceived: stalePart.length,
          expectedBytes: 3000,
          etag: '"etag-old"',
          sourceUrl: track.audioUrl,
          updatedAtMs: DateTime.now().toUtc().millisecondsSinceEpoch,
        ),
      );

      final service = AudioDownloadService(
        library: library,
        localStore: localStore,
        isSupportedOverride: true,
      );
      addTearDown(service.dispose);

      await service.reconcileOnStartup();
      await service.resumeDownload('resume_stale');
      await _waitFor(() => service.isDownloaded('resume_stale'));

      expect(requestCount, 1);
      final finalFile = File(await library.pathFor(track));
      expect(await finalFile.readAsBytes(), equals(newPayload));
    });

    test('never commits .part to final file when Content-Length mismatches',
        () async {
      requestHandler = (req) async {
        final socket = await req.response.detachSocket(writeHeaders: false);
        socket.write(
          'HTTP/1.1 200 OK\r\n'
          'Content-Length: 2000\r\n'
          'Connection: close\r\n'
          '\r\n',
        );
        socket.add(List<int>.filled(500, 42));
        await socket.flush();
        await socket.close();
      };

      final service = AudioDownloadService(
        library: library,
        localStore: localStore,
        isSupportedOverride: true,
      );
      addTearDown(service.dispose);

      final track = _makeTrack('trunc_1', audioUrl: serverUrl('trunc_1.mp3'));
      await service.downloadTracks([track]);
      await _waitFor(
        () => service.entryFor('trunc_1')?.status == AudioDownloadStatus.failed,
      );

      expect(service.isDownloaded('trunc_1'), isFalse);
      expect(await File(await library.pathFor(track)).exists(), isFalse);
    });
  });

  group('downloadAllowed: false enforcement', () {
    test('rejects disallowed track cleanly without network or .part file',
        () async {
      var httpCalls = 0;
      requestHandler = (req) async {
        httpCalls++;
        req.response.statusCode = HttpStatus.ok;
        await req.response.close();
      };

      final service = AudioDownloadService(
        library: library,
        localStore: localStore,
        isSupportedOverride: true,
      );
      final controller = AudioDownloadsController(downloadService: service);
      addTearDown(() {
        controller.dispose();
        service.dispose();
      });

      final disallowed = _makeTrack(
        'no_dl_1',
        audioUrl: serverUrl('no_dl_1.mp3'),
        downloadAllowed: false,
      );

      await controller.downloadTrack(disallowed);

      expect(httpCalls, 0);
      expect(service.entryFor('no_dl_1')?.status, AudioDownloadStatus.failed);
      expect(
        service.entryFor('no_dl_1')?.error,
        AudioDownloadService.downloadNotAllowedMessage,
      );
      expect(controller.state.failedJobs, hasLength(1));
      expect(await File(await library.partPathFor(disallowed)).exists(), isFalse);
      expect(await File(await library.pathFor(disallowed)).exists(), isFalse);
    });
  });

  group('Startup reconciliation & process restart', () {
    test(
        'reconciles in-flight jobs to paused, flags missing completed files, '
        'and cleans orphaned .part files', () async {
      final nowMs = DateTime.now().toUtc().millisecondsSinceEpoch;

      // 1. Track that was `downloading` before process restart (has .part)
      final inFlightTrack =
          _makeTrack('inflight_1', audioUrl: serverUrl('inflight_1.mp3'));
      final inFlightPart = File(await library.partPathFor(inFlightTrack));
      await inFlightPart.writeAsBytes(List<int>.filled(777, 1));
      await library.pinMetadataBeforeDownload(inFlightTrack);
      await library.upsertRecord(
        AudioDownloadRecord(
          trackId: inFlightTrack.id,
          seriesId: inFlightTrack.seriesId,
          localRelativePath: library.relativePathFor(inFlightTrack),
          status: 'downloading',
          bytesReceived: 100,
          expectedBytes: 2000,
          etag: '"etag-inflight"',
          sourceUrl: inFlightTrack.audioUrl,
          updatedAtMs: nowMs,
        ),
      );

      // 2. Track marked `completed` whose file was deleted externally
      final missingTrack =
          _makeTrack('missing_1', audioUrl: serverUrl('missing_1.mp3'));
      await library.pinMetadataBeforeDownload(missingTrack);
      await library.registerDownloaded([missingTrack]);
      await library.upsertRecord(
        AudioDownloadRecord(
          trackId: missingTrack.id,
          seriesId: missingTrack.seriesId,
          localRelativePath: library.relativePathFor(missingTrack),
          status: 'completed',
          bytesReceived: 1024,
          expectedBytes: 1024,
          verifiedBytes: 1024,
          downloadedAtMs: nowMs,
          updatedAtMs: nowMs,
        ),
      );

      // 3. Orphaned `.part` file with no record
      final orphanDir = Directory(p.join(tempDir.path, 'romans_series'));
      await orphanDir.create(recursive: true);
      final orphanPart = File(p.join(orphanDir.path, 'orphan_99.mp3.part'));
      await orphanPart.writeAsBytes([1, 2, 3, 4]);

      var httpCalls = 0;
      requestHandler = (req) async {
        httpCalls++;
        req.response.statusCode = HttpStatus.ok;
        await req.response.close();
      };

      final service = AudioDownloadService(
        library: library,
        localStore: localStore,
        isSupportedOverride: true,
      );
      final controller = AudioDownloadsController(downloadService: service);
      addTearDown(() {
        controller.dispose();
        service.dispose();
      });

      final result = await controller.reconcileOnStartup();

      // Never auto-restarts metered transfers on process restart
      expect(httpCalls, 0);
      expect(result.pausedOnRestartIds, contains('inflight_1'));
      expect(result.missingTrackIds, contains('missing_1'));
      expect(
        result.deletedOrphanPartPaths,
        contains('romans_series/orphan_99.mp3.part'),
      );
      expect(await orphanPart.exists(), isFalse);
      // In-flight `.part` is preserved for manual resume
      expect(await inFlightPart.exists(), isTrue);

      expect(controller.state.pausedJobs.map((e) => e.track.id), ['inflight_1']);
      expect(controller.state.pausedJobs.first.bytesReceived, 777);
      expect(controller.state.failedJobs.map((e) => e.track.id), ['missing_1']);
      expect(await library.isDownloaded('missing_1'), isFalse);
    });
  });

  group('AudioDownloadsController active-file deletion & lifecycle', () {
    test('deleteDownload gates currently playing track until paused', () async {
      final payload = Uint8List.fromList(List<int>.generate(512, (i) => i % 255));
      requestHandler = (req) async {
        req.response.statusCode = HttpStatus.ok;
        req.response.headers.set(HttpHeaders.contentLengthHeader, payload.length);
        req.response.add(payload);
        await req.response.close();
      };

      final service = AudioDownloadService(
        library: library,
        localStore: localStore,
        isSupportedOverride: true,
      );
      final controller = AudioDownloadsController(downloadService: service);
      addTearDown(() {
        controller.dispose();
        service.dispose();
      });

      final track = _makeTrack('playing_1', audioUrl: serverUrl('playing_1.mp3'));
      await controller.downloadTrack(track);
      await _waitFor(() => service.isDownloaded('playing_1'));

      final filePath = await library.pathFor(track);
      expect(await File(filePath).exists(), isTrue);

      // Without pause callback, active file is NOT deleted and UI is prompted.
      final blocked = await controller.deleteDownload(
        'playing_1',
        isCurrentlyPlaying: true,
      );
      expect(blocked, isFalse);
      expect(controller.state.pendingActiveDeleteTrackId, 'playing_1');
      expect(await File(filePath).exists(), isTrue);
      expect(controller.state.downloadedTracks, hasLength(1));

      // With pause callback, playback is paused first, then file & registry removed.
      var pausedFirst = false;
      final deleted = await controller.deleteDownload(
        'playing_1',
        isCurrentlyPlaying: true,
        onPauseActivePlayback: () async {
          // File must still exist while pausing playback.
          expect(await File(filePath).exists(), isTrue);
          pausedFirst = true;
        },
      );
      expect(pausedFirst, isTrue);
      expect(deleted, isTrue);
      expect(controller.state.pendingActiveDeleteTrackId, isNull);
      expect(await File(filePath).exists(), isFalse);
      expect(controller.state.downloadedTracks, isEmpty);
      expect(controller.state.totalBytes, 0);
    });
  });

  group('Web capability gating', () {
    test('disables downloads and reports isSupportedOnPlatform == false on Web',
        () async {
      var httpCalls = 0;
      requestHandler = (req) async {
        httpCalls++;
        req.response.statusCode = HttpStatus.ok;
        await req.response.close();
      };

      final webLibrary = AudioLocalLibrary(
        overrideBaseDir: () => tempDir,
        localStore: localStore,
        isSupportedOverride: false,
      );
      final webService = AudioDownloadService(
        library: webLibrary,
        localStore: localStore,
        isSupportedOverride: false,
      );
      final controller = AudioDownloadsController(downloadService: webService);
      addTearDown(() {
        controller.dispose();
        webService.dispose();
      });

      expect(controller.state.isSupportedOnPlatform, isFalse);

      final track = _makeTrack('web_1', audioUrl: serverUrl('web_1.mp3'));
      await controller.downloadTrack(track);
      final reconcile = await controller.reconcileOnStartup();
      final deleted = await controller.deleteDownload('web_1');

      expect(httpCalls, 0);
      expect(deleted, isFalse);
      expect(reconcile.records, isEmpty);
      expect(controller.state.downloadedTracks, isEmpty);
      expect(controller.state.activeJobs, isEmpty);
      expect(controller.state.totalBytes, 0);
      expect(await webLibrary.localUriFor(track), isNull);
    });
  });
}
