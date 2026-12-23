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
}
