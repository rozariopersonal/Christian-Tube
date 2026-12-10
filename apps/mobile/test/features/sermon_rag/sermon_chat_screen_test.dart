import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/sermon_rag/controllers/sermon_chat_controller.dart';
import 'package:mobile/features/sermon_rag/screens/sermon_chat_screen.dart';
import 'package:mobile/features/sermon_rag/services/sermon_rag_service.dart';

class _StorageMock extends Mock implements FlutterSecureStorage {}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('streams a grounded response into the chat screen',
      (tester) async {
    final storage = _StorageMock();
    when(() =>
            storage.write(key: any(named: 'key'), value: any(named: 'value')))
        .thenAnswer((_) async {});
    when(() => storage.delete(key: any(named: 'key'))).thenAnswer((_) async {});
    when(() => storage.read(key: any(named: 'key')))
        .thenAnswer((_) async => null);

    final config = Dio();
    config.interceptors.add(InterceptorsWrapper(onRequest: (options, handler) {
      handler.resolve(Response(
        requestOptions: options,
        data: {
          'geminiApiKey': 'gemini-test-key',
          'model': 'gemini-test-model',
          'upstashVector': {
            'restUrl': 'https://vector.example',
            'readOnlyToken': 'readonly-test-token',
            'namespace': 'video-chunks',
          },
        },
      ));
    }));

    final vector = Dio();
    vector.interceptors.add(InterceptorsWrapper(onRequest: (options, handler) {
      handler.resolve(Response(
        requestOptions: options,
        data: {
          'result': [
            {
              'id': 'video-1_chunk-1',
              'score': 0.9,
              'metadata': {
                'videoId': 'video-1',
                'videoTitle': 'Prayer and Hope',
                'channelName': 'CFC India',
                'displayText': 'Prayer anchors us in hope.',
                'startSeconds': 30,
                'endSeconds': 60,
              },
            },
          ],
        },
      ));
    }));

    final gemini = Dio();
    gemini.interceptors.add(InterceptorsWrapper(onRequest: (options, handler) {
      handler.resolve(Response<ResponseBody>(
        requestOptions: options,
        data: ResponseBody.fromString(
          'data: {"event_type":"step.delta","delta":{"type":"text","text":"Prayer builds hope [S1]."}}\n',
          200,
          headers: {
            Headers.contentTypeHeader: ['text/event-stream']
          },
        ),
      ));
    }));

    final controller = SermonChatController(
      service: SermonRagService(
        apiDio: config,
        vectorDio: vector,
        geminiDio: gemini,
        storage: storage,
      ),
    );
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData.light().copyWith(extensions: const [AppTokens.light]),
      home: SermonChatScreen(controller: controller),
    ));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.enterText(
        find.byType(TextField), 'How does prayer build hope?');
    await tester.tap(find.byTooltip('Send question'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));

    expect(find.text('Prayer builds hope [S1].'), findsOneWidget);
    expect(find.text('[S1] 0:30'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}

