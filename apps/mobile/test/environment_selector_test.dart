import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:mobile/core/config/app_config.dart';
import 'package:mobile/core/config/app_restart.dart';
import 'package:mobile/features/profile/widgets/environment_selector.dart';
import 'package:mobile/shared/ui/app_choice_chip.dart';
import 'package:mobile/features/auth/services/auth_token_store.dart';
import 'package:mobile/features/auth/services/auth_session_client.dart';
import 'package:mobile/features/profile/services/environment_switch.dart';

class _LocalHttpOverrides extends HttpOverrides {}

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

  test('every build can switch environments', () async {
    for (final channel in ['alpha', 'beta', 'prod']) {
      AppConfig.channel = channel;
      await AppConfig.selectEnvironment(AppEnvironment.beta);
      expect(AppConfig.environment, AppEnvironment.beta);
      expect(AppConfig.apiBaseUrl, 'https://christianapp-beta.onrender.com');
    }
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

  test('startup restores the saved environment on every build', () async {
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
    for (final build in ['beta', 'prod']) {
      channel = build;
      rootBundle.evict('assets/app_config.json');
      await AppConfig.initialize();
      expect(AppConfig.environment, AppEnvironment.beta);
      expect(AppConfig.apiBaseUrl, 'https://beta.example');
    }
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
    expect(find.byType(AppChoiceChip), findsNWidgets(3));
    expect(chips.map((chip) => chip.selected), [true, false, false]);
    await tester.tap(find.text('Beta'));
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
    await tester.tap(find.text('Prod'));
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

  test('logout uses the current environment address', () async {
    final previous = AppConfig.apiBaseUrl;
    final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    addTearDown(() async {
      AppConfig.apiBaseUrl = previous;
      await server.close(force: true);
    });
    final client = AuthSessionClient();
    AppConfig.apiBaseUrl = 'http://${server.address.address}:${server.port}';
    final request = server.first.then((request) async {
      final path = request.uri.path;
      final authorization = request.headers.value(HttpHeaders.authorizationHeader);
      await request.drain<void>();
      await request.response.close();
      return (path, authorization);
    });
    await HttpOverrides.runWithHttpOverrides(
      () => client.logout(accessToken: 'test-token'),
      _LocalHttpOverrides(),
    );
    expect(await request.timeout(const Duration(seconds: 5)),
        ('/api/auth/logout', 'Bearer test-token'));
  });

  test('requests stop when access is denied or revoked after confirmation', () async {
    var allowed = false;
    var confirms = 0;
    var performed = false;
    Future<void> request() => requestEnvironmentSwitch(
      isAllowed: () => allowed,
      confirm: () async {
        confirms++;
        allowed = false;
        return true;
      },
      setBusy: (_) => fail('Unexpected busy state'),
      onError: () => fail('Unexpected error'),
      perform: () async => performed = true,
    );
    await request();
    expect(confirms, 0);
    allowed = true;
    await request();
    expect(confirms, 1);
    expect(performed, isFalse);
  });

  test('cancel leaves the session untouched', () async {
    await requestEnvironmentSwitch(
      isAllowed: () => true,
      confirm: () async => false,
      setBusy: (_) => fail('Unexpected busy state'),
      onError: () => fail('Unexpected error'),
      perform: () async => fail('Unexpected switch'),
    );
  });

  test('switch failure releases busy state and reports the error', () async {
    final states = <bool>[];
    var reported = false;
    await requestEnvironmentSwitch(
      isAllowed: () => true,
      confirm: () async => true,
      setBusy: states.add,
      onError: () => reported = true,
      perform: () async => throw StateError('Failed'),
    );
    expect(states, [true, false]);
    expect(reported, isTrue);
  });

  test('successful request stays busy until restart', () async {
    final states = <bool>[];
    var performed = false;
    await requestEnvironmentSwitch(
      isAllowed: () => true,
      confirm: () async => true,
      setBusy: states.add,
      onError: () => fail('Unexpected error'),
      perform: () async => performed = true,
    );
    expect(states, [true]);
    expect(performed, isTrue);
  });
}
