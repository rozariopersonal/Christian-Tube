import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/sermon_moments/services/query_expander.dart';

void main() {
  test('returns original query when apiKey is missing or empty', () async {
    var calls = 0;
    final dio = Dio()
      ..interceptors.add(InterceptorsWrapper(
        onRequest: (options, handler) {
          calls++;
          handler.reject(DioException(requestOptions: options));
        },
      ));
    final expander = QueryExpander(dio: dio);

    expect(
      await expander.expand('sermon on the mount',
          apiKey: null, model: 'gemini-2.5-flash'),
      'sermon on the mount',
    );
    expect(
      await expander.expand('sermon on the mount',
          apiKey: '  ', model: 'gemini-2.5-flash'),
      'sermon on the mount',
    );
    expect(calls, 0);
  });

  test('expands query via Gemini and caches subsequent calls', () async {
    var calls = 0;
    RequestOptions? captured;
    final dio = Dio()
      ..interceptors.add(InterceptorsWrapper(
        onRequest: (options, handler) {
          calls++;
          captured = options;
          handler.resolve(Response(
            requestOptions: options,
            data: {
              'candidates': [
                {
                  'content': {
                    'parts': [
                      {
                        'text':
                            'Matthew 5 6 7 Beatitudes blessed are the poor in spirit',
                      }
                    ],
                  },
                }
              ],
            },
          ));
        },
      ));
    final expander = QueryExpander(dio: dio);

    final first = await expander.expand(
      'sermon on the mount',
      apiKey: 'test-key',
      model: 'gemini-2.5-flash',
    );
    final second = await expander.expand(
      '  Sermon On The Mount ',
      apiKey: 'test-key',
      model: 'gemini-2.5-flash',
    );

    expect(first, 'Matthew 5 6 7 Beatitudes blessed are the poor in spirit');
    expect(second, first);
    expect(calls, 1);
    expect(captured?.queryParameters['key'], 'test-key');
    expect(captured?.path, contains('gemini-2.5-flash:generateContent'));
    expect(
      (captured?.data as Map)['generationConfig']['thinkingConfig'],
      {'thinkingBudget': 0},
    );
  });

  test('falls back to original query on network error', () async {
    final dio = Dio()
      ..interceptors.add(InterceptorsWrapper(
        onRequest: (options, handler) => handler.reject(
          DioException(
            requestOptions: options,
            type: DioExceptionType.connectionTimeout,
          ),
        ),
      ));
    final expander = QueryExpander(dio: dio);

    final result = await expander.expand(
      'faith without works',
      apiKey: 'test-key',
      model: 'gemini-3.8-flash',
    );
    expect(result, 'faith without works');
  });

  test('falls back through models in pricing order when earlier ones fail',
      () async {
    final modelsCalled = <String>[];
    final dio = Dio()
      ..interceptors.add(InterceptorsWrapper(
        onRequest: (options, handler) {
          modelsCalled.add(options.path);
          if (!options.path.contains('gemini-2.5-flash:generateContent')) {
            handler.reject(DioException(
              requestOptions: options,
              response: Response(requestOptions: options, statusCode: 503),
              type: DioExceptionType.badResponse,
            ));
            return;
          }
          handler.resolve(Response(
            requestOptions: options,
            data: {
              'candidates': [
                {
                  'content': {
                    'parts': [
                      {'text': 'Matthew 5 Beatitudes'}
                    ],
                  },
                }
              ],
            },
          ));
        },
      ));
    final expander = QueryExpander(dio: dio);

    final result = await expander.expand(
      'sermon on the mount',
      apiKey: 'test-key',
      model: 'gemini-2.5-flash-lite',
    );

    expect(result, 'Matthew 5 Beatitudes');
    expect(modelsCalled.length, 3);
    expect(modelsCalled[0], contains('gemini-2.5-flash-lite'));
    expect(modelsCalled[1], contains('gemini-3.5-flash-lite'));
    expect(modelsCalled[2], contains('gemini-2.5-flash:generateContent'));
  });

  group('LLM telemetry', () {
    test('records skipped when query is empty, key is missing, or query >= 120',
        () async {
      final events = <Map<String, dynamic>>[];
      final expander = QueryExpander(
        dio: Dio(),
        onLlmTelemetry: events.add,
      );

      await expander.expand('   ', apiKey: 'key', model: '');
      await expander.expand('grace', apiKey: null, model: 'gemini-2.5-flash');
      await expander.expand('a' * 120, apiKey: 'key', model: 'gemini-2.5-flash');

      expect(events, hasLength(3));
      expect(events[0]['status'], 'skipped');
      expect(events[0]['model'], QueryExpander.fallbackModels.first);
      expect(events[0]['inputLength'], 0);
      expect(events[0]['outputLength'], 0);
      expect(events[0]['changedQuery'], isFalse);

      expect(events[1]['status'], 'skipped');
      expect(events[1]['inputLength'], 5);
      expect(events[2]['status'], 'skipped');
      expect(events[2]['inputLength'], 120);
      for (final ev in events) {
        expect(ev.toString(), isNot(contains('grace')));
        expect(ev.toString(), isNot(contains('aaaa')));
      }
    });

    test('records ok with usageMetadata, unchanged query, and cache_hit',
        () async {
      final events = <Map<String, dynamic>>[];
      final dio = Dio()
        ..interceptors.add(InterceptorsWrapper(
          onRequest: (options, handler) {
            final text = ((options.data as Map)['contents'] as List).first['parts']
                .first['text'] as String;
            handler.resolve(Response(
              requestOptions: options,
              data: {
                'usageMetadata': {
                  'promptTokenCount': 42,
                  'candidatesTokenCount': 18,
                  'totalTokenCount': 60,
                },
                'candidates': [
                  {
                    'content': {
                      'parts': [
                        {
                          'text': text == 'John 3:16'
                              ? 'John 3:16'
                              : 'Matthew 5 Beatitudes blessed are the poor',
                        }
                      ],
                    },
                  }
                ],
              },
            ));
          },
        ));
      final expander = QueryExpander(dio: dio, onLlmTelemetry: events.add);

      await expander.expand(
        'sermon on the mount',
        apiKey: 'k',
        model: 'gemini-2.5-flash',
      );
      await expander.expand(
        'SERMON ON THE MOUNT',
        apiKey: 'k',
        model: 'gemini-2.5-flash',
      );
      await expander.expand(
        'John 3:16',
        apiKey: 'k',
        model: 'gemini-2.5-flash',
      );

      expect(events, hasLength(3));
      expect(events[0]['status'], 'ok');
      expect(events[0]['provider'], 'gemini');
      expect(events[0]['operation'], 'query_expansion');
      expect(events[0]['model'], 'gemini-2.5-flash');
      expect(events[0]['fallbackAttempts'], 0);
      expect(events[0]['promptTokens'], 42);
      expect(events[0]['completionTokens'], 18);
      expect(events[0]['totalTokens'], 60);
      expect(events[0]['inputLength'], 19);
      expect(events[0]['outputLength'], 41);
      expect(events[0]['changedQuery'], isTrue);
      expect(events[0]['latencyMs'], isA<int>());
      expect(events[0].toString(), isNot(contains('sermon on the mount')));
      expect(events[0].toString(), isNot(contains('Beatitudes')));

      expect(events[1]['status'], 'cache_hit');
      expect(events[1]['changedQuery'], isTrue);
      expect(events[1]['outputLength'], 41);

      expect(events[2]['status'], 'ok');
      expect(events[2]['changedQuery'], isFalse);
      expect(events[2]['inputLength'], 9);
      expect(events[2]['outputLength'], 9);
      expect(events[2].toString(), isNot(contains('John 3:16')));
    });

    test('records fallbackAttempts on fallback success and timeout/rate_limited/error failures',
        () async {
      final events = <Map<String, dynamic>>[];

      final fallbackDio = Dio()
        ..interceptors.add(InterceptorsWrapper(
          onRequest: (options, handler) {
            if (!options.path.contains('gemini-2.5-flash:generateContent')) {
              handler.reject(DioException(
                requestOptions: options,
                response: Response(requestOptions: options, statusCode: 503),
                type: DioExceptionType.badResponse,
              ));
              return;
            }
            handler.resolve(Response(
              requestOptions: options,
              data: {
                'candidates': [
                  {
                    'content': {
                      'parts': [
                        {'text': 'Grace and peace'}
                      ],
                    },
                  }
                ],
              },
            ));
          },
        ));
      final fallbackExpander =
          QueryExpander(dio: fallbackDio, onLlmTelemetry: events.add);
      await fallbackExpander.expand(
        'grace',
        apiKey: 'k',
        model: 'gemini-2.5-flash-lite',
      );
      expect(events.last['status'], 'ok');
      expect(events.last['model'], 'gemini-2.5-flash');
      expect(events.last['fallbackAttempts'], 2);

      // Rate limited (429)
      final rateLimitDio = Dio()
        ..interceptors.add(InterceptorsWrapper(
          onRequest: (options, handler) => handler.reject(DioException(
            requestOptions: options,
            response: Response(requestOptions: options, statusCode: 429),
            type: DioExceptionType.badResponse,
          )),
        ));
      final rateExpander =
          QueryExpander(dio: rateLimitDio, onLlmTelemetry: events.add);
      final rateRes = await rateExpander.expand(
        'peace',
        apiKey: 'k',
        model: 'gemini-2.5-flash-lite',
      );
      expect(rateRes, 'peace');
      expect(events.last['status'], 'rate_limited');
      expect(events.last['errorCode'], 'http_429');
      expect(events.last['fallbackAttempts'], 2);
      expect(events.last['outputLength'], 0);
      expect(events.last['changedQuery'], isFalse);

      // Timeout
      final timeoutDio = Dio()
        ..interceptors.add(InterceptorsWrapper(
          onRequest: (options, handler) => handler.reject(DioException(
            requestOptions: options,
            type: DioExceptionType.receiveTimeout,
          )),
        ));
      final timeoutExpander =
          QueryExpander(dio: timeoutDio, onLlmTelemetry: events.add);
      await timeoutExpander.expand(
        'hope',
        apiKey: 'k',
        model: 'gemini-2.5-flash-lite',
      );
      expect(events.last['status'], 'timeout');
      expect(events.last['errorCode'], 'receiveTimeout');

      // TimeoutException wrapped by Dio
      final dartTimeoutDio = Dio()
        ..interceptors.add(InterceptorsWrapper(
          onRequest: (options, handler) => throw TimeoutException('slow'),
        ));
      final dartTimeoutExpander =
          QueryExpander(dio: dartTimeoutDio, onLlmTelemetry: events.add);
      await dartTimeoutExpander.expand(
        'joy',
        apiKey: 'k',
        model: 'gemini-2.5-flash-lite',
      );
      expect(events.last['status'], 'timeout');
      expect(events.last['errorCode'], 'timeout');

      // Empty response error
      final emptyDio = Dio()
        ..interceptors.add(InterceptorsWrapper(
          onRequest: (options, handler) => handler.resolve(Response(
            requestOptions: options,
            data: {'candidates': []},
          )),
        ));
      final emptyExpander =
          QueryExpander(dio: emptyDio, onLlmTelemetry: events.add);
      await emptyExpander.expand(
        'faith',
        apiKey: 'k',
        model: 'gemini-2.5-flash-lite',
      );
      expect(events.last['status'], 'error');
      expect(events.last['errorCode'], 'empty_response');

      // Dio-wrapped unexpected exception & failing telemetry callback safety
      final crashDio = Dio()
        ..interceptors.add(InterceptorsWrapper(
          onRequest: (options, handler) => throw StateError('boom'),
        ));
      final crashExpander =
          QueryExpander(dio: crashDio, onLlmTelemetry: events.add);
      await crashExpander.expand(
        'love',
        apiKey: 'k',
        model: 'gemini-2.5-flash-lite',
      );
      expect(events.last['status'], 'error');
      expect(events.last['errorCode'], 'unknown');

      final badTelemetryExpander = QueryExpander(
        dio: emptyDio,
        onLlmTelemetry: (_) => throw StateError('telemetry down'),
      );
      expect(
        await badTelemetryExpander.expand(
          'mercy',
          apiKey: 'k',
          model: 'gemini-2.5-flash',
        ),
        'mercy',
      );
    });
  });
}
