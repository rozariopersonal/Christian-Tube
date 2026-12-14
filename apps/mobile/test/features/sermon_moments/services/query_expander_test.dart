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
}
