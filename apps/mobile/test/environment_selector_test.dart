import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:mobile/core/config/app_config.dart';
import 'package:mobile/core/config/app_restart.dart';
import 'package:mobile/features/profile/widgets/environment_selector.dart';
import 'package:mobile/features/auth/services/auth_token_store.dart';
import 'package:mobile/features/profile/services/environment_switch.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    AppConfig.channel = 'alpha';
    AppConfig.environment = AppEnvironment.alpha;
  });

  test('alpha selection persists and resolves the backend', () async {
    await AppConfig.selectEnvironment(AppEnvironment.beta);
    expect(AppConfig.environment, AppEnvironment.beta);
    expect(AppConfig.apiBaseUrl, 'https://christianapp-beta.onrender.com');
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('ct_selected_environment'), 'beta');
    await AppConfig.selectEnvironment(AppEnvironment.prod);
    expect(AppConfig.apiBaseUrl, 'https://christianapp-zjdh.onrender.com');
  });

  test('other builds cannot switch environments', () async {
    AppConfig.channel = 'prod';
    await expectLater(
      AppConfig.selectEnvironment(AppEnvironment.alpha),
      throwsStateError,
    );
    expect(AppConfig.canSwitchEnvironment, isFalse);
  });

  test('sign out clears session data while retaining the selected environment', () async {
    SharedPreferences.setMockInitialValues({
      AppConfig.environmentStorageKey: 'beta',
      AuthTokenStore.keyDeviceId: 'device',
      AuthTokenStore.keyAccessToken: 'token',
      'ct_device_onboarding_completed_v1': true,
    });
    await AuthTokenStore.instance.clearAllExceptDeviceId();
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString(AppConfig.environmentStorageKey), 'beta');
    expect(prefs.getString(AuthTokenStore.keyDeviceId), 'device');
    expect(prefs.getString(AuthTokenStore.keyAccessToken), isNull);
    expect(prefs.containsKey('ct_device_onboarding_completed_v1'), isFalse);
  });

  test('startup restores saved environment only on alpha builds', () async {
    final messenger = TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    var channel = 'alpha';
    messenger.setMockMessageHandler('flutter/assets', (message) async {
      final key = utf8.decode(message!.buffer.asUint8List());
      if (key != 'assets/app_config.json') return null;
      final bytes = utf8.encode(jsonEncode({
        'channel': channel,
        'apiBaseUrl': 'https://prod.example',
        'prodApiBaseUrl': 'https://prod.example',
        'alphaApiBaseUrl': 'https://alpha.example',
        'betaApiBaseUrl': 'https://beta.example',
      }));
      return ByteData.sublistView(Uint8List.fromList(bytes));
    });
    addTearDown(() {
      messenger.setMockMessageHandler('flutter/assets', null);
      rootBundle.evict('assets/app_config.json');
    });
    SharedPreferences.setMockInitialValues({AppConfig.environmentStorageKey: 'beta'});
    rootBundle.evict('assets/app_config.json');
    await AppConfig.initialize();
    expect(AppConfig.environment, AppEnvironment.beta);
    expect(AppConfig.apiBaseUrl, 'https://beta.example');
    channel = 'prod';
    rootBundle.evict('assets/app_config.json');
    await AppConfig.initialize();
    expect(AppConfig.environment, AppEnvironment.prod);
    expect(AppConfig.apiBaseUrl, 'https://prod.example');
  });

  testWidgets('selector marks current environment and offers the others', (
    tester,
  ) async {
    AppEnvironment? selected;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: EnvironmentSelector(onSelect: (value) => selected = value),
        ),
      ),
    );
    final chips = tester
        .widgetList<ChoiceChip>(find.byType(ChoiceChip))
        .toList();
    expect(chips.map((chip) => chip.selected), [true, false, false]);
    await tester.tap(find.text('BETA'));
    expect(selected, AppEnvironment.beta);
  });

  testWidgets('disabled selector cannot change environment', (tester) async {
    var selected = false;
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(body: EnvironmentSelector(
        enabled: false,
        onSelect: (_) => selected = true,
      )),
    ));
    await tester.tap(find.text('PROD'));
    expect(selected, isFalse);
  });

  testWidgets('confirmation can be cancelled or accepted', (tester) async {
    bool? result;
    await tester.pumpWidget(MaterialApp(home: Builder(
      builder: (context) => Scaffold(body: TextButton(
        onPressed: () async {
          result = await confirmEnvironmentSwitch(context, AppEnvironment.beta);
        },
        child: const Text('Open'),
      )),
    )));
    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();
    expect(find.text('Switch to BETA?'), findsOneWidget);
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(result, isFalse);
    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Switch environment'));
    await tester.pumpAndSettle();
    expect(result, isTrue);
  });

  test('switch clears the session before selecting and restarting', () async {
    final events = <String>[];
    await performEnvironmentSwitch(
      environment: AppEnvironment.prod,
      signOut: () async => events.add('signOut'),
      select: (environment) async => events.add(environment.name),
      restart: () => events.add('restart'),
    );
    expect(events, ['signOut', 'prod', 'restart']);
  });

  test('failed selection does not restart', () async {
    var restarted = false;
    await expectLater(performEnvironmentSwitch(
      environment: AppEnvironment.beta,
      signOut: () async {},
      select: (_) async => throw StateError('storage unavailable'),
      restart: () => restarted = true,
    ), throwsStateError);
    expect(restarted, isFalse);
  });

  test('restart increments the application generation', () {
    final previous = AppRestart.generation.value;
    AppRestart.restart();
    expect(AppRestart.generation.value, previous + 1);
  });
}
