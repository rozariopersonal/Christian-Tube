
import 'dart:async';
import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/painting.dart' show debugNetworkImageHttpClientProvider;
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/search/search_screen.dart';
import 'package:mobile/features/sermon_moments/controllers/moment_search_controller.dart';
import 'package:mobile/features/sermon_moments/models/sermon_rag_models.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _capture = bool.fromEnvironment('MOMENTS_CAPTURE');
const _surface = ValueKey('moments-search-surface');
const _fallback = ValueKey('compact-moment-thumbnail-fallback');
const _loading = ValueKey('initial-media-search-loader');
const _pictures = [
  SermonMoment(chunkId: 'one', videoId: 'fixture0001', title: 'Overcoming sin through grace', channelName: 'Sample sermon', quote: 'Grace gives us a new way to respond when we face temptation.', startSeconds: 768, endSeconds: 810, score: .95),
  SermonMoment(chunkId: 'two', videoId: 'fixture0002', title: 'Resisting temptation', channelName: 'Sample Bible study', quote: 'Turn to God when temptation comes.', startSeconds: 496, endSeconds: 520, score: .91),
  SermonMoment(chunkId: 'three', videoId: '', title: 'When a thumbnail is unavailable', channelName: 'Sample sermon', quote: 'This entry exercises the missing thumbnail fallback.', startSeconds: 200, endSeconds: 240, score: .84),
  SermonMoment(chunkId: 'four', videoId: 'fixture0003', title: 'Growing in faith', channelName: 'Sample sermon', quote: 'This entry exercises the image request failure fallback.', startSeconds: 270, endSeconds: 312, score: .82),
];

class _ImageClient implements HttpClient {
  final Uint8List pixels;
  final seen = <String>[];
  _ImageClient(this.pixels);

  @override
  Future<HttpClientRequest> getUrl(Uri url) async {
    expect(url.host, 'img.youtube.com');
    expect(url.pathSegments.last, 'hqdefault.jpg');
    final id = url.pathSegments[1];
    seen.add(id);
    return _ImageRequest(id == 'fixture0003' ? null : pixels);
  }

  @override
  dynamic noSuchMethod(Invocation call) => super.noSuchMethod(call);
}

class _ImageRequest implements HttpClientRequest {
  final Uint8List? bytes;
  _ImageRequest(this.bytes);

  @override
  Future<HttpClientResponse> close() async => _ImageResponse(bytes);

  @override
  dynamic noSuchMethod(Invocation call) => super.noSuchMethod(call);
}

class _ImageResponse extends Stream<List<int>> implements HttpClientResponse {
  final Uint8List? bytes;
  _ImageResponse(this.bytes);

  @override
  int get statusCode => bytes == null ? HttpStatus.notFound : HttpStatus.ok;
  @override
  int get contentLength => bytes?.length ?? 0;
  @override
  HttpClientResponseCompressionState get compressionState =>
      HttpClientResponseCompressionState.notCompressed;

  @override
  StreamSubscription<List<int>> listen(void Function(List<int>)? onData,
          {Function? onError, void Function()? onDone, bool? cancelOnError}) =>
      Stream<List<int>>.fromIterable([if (bytes != null) bytes!]).listen(
        onData, onError: onError, onDone: onDone, cancelOnError: cancelOnError,
      );

  @override
  dynamic noSuchMethod(Invocation call) => super.noSuchMethod(call);
}

Future<Uint8List> _illustratedFixture() async {
  final recorder = ui.PictureRecorder();
  final canvas = Canvas(recorder);
  canvas.drawColor(const Color(0xff3b6b90), BlendMode.src);
  canvas.drawCircle(const Offset(82, 23), 13, Paint()..color = const Color(0xffffc478));
  final hills = Path()..moveTo(0, 37)..lineTo(25, 24)..lineTo(64, 44)
    ..lineTo(95, 34)..lineTo(120, 48)..lineTo(120, 68)..lineTo(0, 68)..close();
  canvas.drawPath(hills, Paint()..color = const Color(0xff263d50));
  canvas.drawRect(const Rect.fromLTWH(46, 42, 25, 20), Paint()..color = const Color(0xffd09b70));
  final roof = Path()..moveTo(41, 43)..lineTo(58, 30)..lineTo(76, 43)..close();
  canvas.drawPath(roof, Paint()..color = const Color(0xff5d3f4c));
  final picture = recorder.endRecording();
  final image = await picture.toImage(120, 68);
  final data = (await image.toByteData(format: ui.ImageByteFormat.png))!;
  image.dispose();
  picture.dispose();
  return Uint8List.sublistView(data);
}

void main() {
  if (_capture) {
    setUpAll(() async {
      final chars = FontLoader('Preview Sans')..addFont(File(
        '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
      ).readAsBytes().then(ByteData.sublistView));
      final icons = FontLoader('MaterialIcons')..addFont(File(
        '${Platform.environment['FLUTTER_ROOT']}/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf',
      ).readAsBytes().then(ByteData.sublistView));
      await chars.load();
      await icons.load();
    });
  }

  testWidgets('Moments shows one centered loader, artwork, and missing/failed fallback', (tester) async {
    SharedPreferences.setMockInitialValues({});
    tester.view.physicalSize = const Size(400, 820);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final art = (await tester.runAsync(_illustratedFixture))!;
    final client = _ImageClient(art);
    final previousClientProvider = debugNetworkImageHttpClientProvider;
    debugNetworkImageHttpClientProvider = () => client;
    try {
      final response = Completer<List<SermonMoment>>();
      final moments = MomentSearchController(searcher: (_) => response.future);
      addTearDown(moments.dispose);
      await tester.pumpWidget(RepaintBoundary(
        key: _surface,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: ThemeData(
            colorScheme: ColorScheme.fromSeed(seedColor: AppTokens.light.accent),
            extensions: const [AppTokens.light],
            fontFamily: _capture ? 'Preview Sans' : null,
          ),
          home: SearchScreen(momentController: moments),
        ),
      ));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Moments'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'overcoming sin');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pump(const Duration(milliseconds: 200));
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      expect(find.byKey(_loading), findsOneWidget);
      expect(find.byType(LinearProgressIndicator), findsNothing);
      if (_capture) await expectLater(find.byKey(_surface), matchesGoldenFile('goldens/moments-search/loading.png'));
      response.complete(_pictures);
      await tester.pump();
      final hasImage = find.byWidgetPredicate((widget) => widget is RawImage && widget.image != null);
      for (var i = 0; i < 30 && hasImage.evaluate().length < 2; i++) {
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
        await tester.pump(const Duration(milliseconds: 20));
      }
      expect(hasImage, findsNWidgets(2));
      expect(client.seen, unorderedEquals(['fixture0001', 'fixture0002', 'fixture0003']));
      expect(find.byKey(_fallback), findsNWidgets(2));
      expect(find.byKey(_loading), findsNothing);
      expect(find.text('Ask AI about these moments'), findsOneWidget);
      expect(tester.takeException(), isNull);
      if (_capture) await expectLater(find.byKey(_surface), matchesGoldenFile('goldens/moments-search/results.png'));
    } finally {
      debugNetworkImageHttpClientProvider = previousClientProvider;
    }
  });
}
