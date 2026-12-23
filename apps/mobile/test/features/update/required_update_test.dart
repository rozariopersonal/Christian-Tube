import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/update/services/required_update_policy.dart';
import 'package:mobile/features/update/update_service.dart';
import 'package:mobile/features/update/widgets/mobile_update_gate.dart';
import 'package:shared_preferences/shared_preferences.dart';

final requiredUpdate = <String, dynamic>{
  'mandatory': true,
  'minimumSupportedVersion': '2.4.9',
  'latestVersion': 'v2.5.0',
  'downloadUrl': 'https://example.com/app.apk',
  'sizeBytes': 100,
};

void main() {
  test(
      'loads skipped-version highlights and keeps updates usable if history fails',
      () async {
    final requests = <String>[];
    var historyFails = false;
    var mandatory = false;
    final client = Dio()
      ..interceptors.add(InterceptorsWrapper(
        onRequest: (options, handler) {
          requests.add(options.path);
          if (options.path == '/releases') {
            handler.resolve(
                Response(requestOptions: options, statusCode: 200, data: {
              'tag_name': 'v2.5.0',
              'body': mandatory
                  ? '<!-- christianapp-minimum-supported: 2.4.9 -->'
                  : '',
              'assets': [
                {
                  'name': 'christian-app.apk',
                  'browser_download_url': 'https://example.com/app.apk'
                },
                {
                  'name': 'whats_new_history.json',
                  'browser_download_url': 'https://example.com/history'
                },
              ],
            }));
          } else if (historyFails) {
            handler.reject(DioException(requestOptions: options));
          } else {
            handler.resolve(
                Response(requestOptions: options, statusCode: 200, data: {
              'releases': [
                {
                  'version': '2.5.0',
                  'showOnUpdate': true,
                  'items': [
                    {
                      'id': 'new',
                      'badge': 'new',
                      'title': 'New feature',
                      'summary': 'A useful feature'
                    },
                  ]
                },
                {
                  'version': '2.4.9',
                  'showOnUpdate': true,
                  'items': [
                    {'id': 'fix', 'badge': 'fix', 'title': 'A fix'},
                  ]
                },
              ],
            }));
          }
        },
      ));
    Future<Map<String, dynamic>?> check() =>
        UpdateService.checkReleaseWithClient(
          client,
          '2.4.8',
          releasesUrl: '/releases',
          channel: 'prod',
          isBeta: false,
          apkFileName: 'christian-app.apk',
          appName: 'ChristianApp',
        );

    final update = await check();
    expect(update!['highlights'], ['New feature — A useful feature', 'A fix']);
    expect(requests, ['/releases', 'https://example.com/history']);

    requests.clear();
    historyFails = true;
    final fallback = await check();
    expect(fallback!['highlights'], isNull);
    expect(fallback['downloadUrl'], isNotEmpty);

    requests.clear();
    mandatory = true;
    expect((await check())!['mandatory'], isTrue);
    expect(requests, ['/releases']);
    client.close();
  });

  test('only requires an available version that meets the declared minimum',
      () {
    expect(
        RequiredUpdatePolicy.minimumFromNotes(
            '<!-- christianapp-minimum-supported: 2.4.9 -->'),
        '2.4.9');
    expect(RequiredUpdatePolicy.minimumFromNotes('No policy'), isNull);
    expect(
        RequiredUpdatePolicy.minimumFromNotes(
            '<!-- christianapp-minimum-supported: invalid -->'),
        isNull);
    expect(
        RequiredUpdatePolicy.requiresUpdate(
            current: '2.4.8', available: '2.5.0', minimum: '2.4.9'),
        isTrue);
    expect(
        RequiredUpdatePolicy.requiresUpdate(
            current: '2.4.9', available: '2.5.0', minimum: '2.4.9'),
        isFalse);
    expect(
        RequiredUpdatePolicy.requiresUpdate(
            current: '2.4.8', available: '2.4.8', minimum: '2.4.9'),
        isFalse);
    expect(
        RequiredUpdatePolicy.requiresUpdate(
            current: 'bad', available: '2.5.0', minimum: null),
        isFalse);
  });

  test(
      'release metadata controls mandatory status and identifies history asset',
      () {
    final selected = UpdateService.selectUpdateRelease([
      {
        'tag_name': 'v2.5.0',
        'prerelease': false,
        'body': '<!-- christianapp-minimum-supported: 2.4.9 -->',
        'assets': [
          {
            'name': 'christian-app.apk',
            'browser_download_url': 'https://example.com/app.apk'
          },
          {
            'name': 'whats_new_history.json',
            'browser_download_url': 'https://example.com/history'
          },
        ],
      }
    ], '2.4.8',
        channel: 'prod', isBeta: false, apkFileName: 'christian-app.apk');
    expect(selected!['mandatory'], isTrue);
    expect(selected['historyUrl'], 'https://example.com/history');
  });

  test('a saved requirement survives offline until the app is updated',
      () async {
    SharedPreferences.setMockInitialValues({});
    await RequiredUpdatePolicy.remember(requiredUpdate);
    expect(await RequiredUpdatePolicy.cached('2.4.8'), isNotNull);
    expect(await RequiredUpdatePolicy.cached('2.4.9'), isNull);
    expect(await RequiredUpdatePolicy.cached('2.4.8'), isNull);
  });

  testWidgets(
      'required updates block all routes at supported widths and themes',
      (tester) async {
    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      for (final tokens in [AppTokens.light, AppTokens.dark]) {
        SharedPreferences.setMockInitialValues({});
        await tester.binding.setSurfaceSize(Size(width, 800));
        await tester.pumpWidget(MaterialApp(
          theme: ThemeData(extensions: [tokens]),
          home: MobileUpdateGate(
            key: UniqueKey(),
            enabled: true,
            currentVersion: '2.4.8',
            checkForUpdate: () async => requiredUpdate,
            child: const Scaffold(body: Text('App content')),
          ),
        ));
        await tester.pumpAndSettle();
        expect(find.text('Update Required'), findsOneWidget);
        expect(find.text('App content'), findsNothing);
        expect(find.text('Skip version'), findsNothing);
        expect(find.text('Later'), findsNothing);
        await tester.binding.handlePopRoute();
        await tester.pumpAndSettle();
        expect(find.text('Update Required'), findsOneWidget);
        expect(tester.takeException(), isNull);
      }
    }
    await tester.binding.setSurfaceSize(null);
  });

  testWidgets('optional and unknown offline policies allow entry',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(MaterialApp(
      home: MobileUpdateGate(
        enabled: true,
        currentVersion: '2.4.9',
        checkForUpdate: () async => throw StateError('offline'),
        child: const Scaffold(body: Text('App content')),
      ),
    ));
    await tester.pumpAndSettle();
    expect(find.text('App content'), findsOneWidget);
  });

  testWidgets('a newer optional release clears a cached requirement',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    await RequiredUpdatePolicy.remember(requiredUpdate);
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData(extensions: [AppTokens.light]),
      home: MobileUpdateGate(
        enabled: true,
        currentVersion: '2.4.8',
        checkForUpdate: () async =>
            {'mandatory': false, 'latestVersion': '2.5.1'},
        child: const Scaffold(body: Text('App content')),
      ),
    ));
    await tester.pumpAndSettle();
    expect(find.text('App content'), findsOneWidget);
    expect(await RequiredUpdatePolicy.cached('2.4.8'), isNull);
  });

  testWidgets('a slow check allows startup and still gates a later requirement',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    final result = Completer<Map<String, dynamic>?>();
    var checks = 0;
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData(extensions: [AppTokens.light]),
      home: MobileUpdateGate(
        enabled: true,
        currentVersion: '2.4.8',
        checkForUpdate: () {
          checks++;
          return result.future;
        },
        child: const Scaffold(body: Text('App content')),
      ),
    ));
    await tester.pump();
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pump(const Duration(seconds: 9));
    expect(find.text('App content'), findsOneWidget);
    expect(checks, 1);
    result.complete(requiredUpdate);
    await tester.pumpAndSettle();
    expect(find.text('Update Required'), findsOneWidget);
    expect(find.text('App content'), findsNothing);
  });

  testWidgets('the default gate is disabled in debug builds', (tester) async {
    await tester.pumpWidget(const MaterialApp(
      home: MobileUpdateGate(child: Scaffold(body: Text('App content'))),
    ));
    expect(find.text('App content'), findsOneWidget);
  });
}
