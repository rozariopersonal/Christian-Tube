import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:mobile/core/api/api_client.dart';
import 'package:mobile/core/models/channel.dart';
import 'package:mobile/core/models/user.dart';
import 'package:mobile/core/models/user_preference.dart';
import 'package:mobile/core/services/user_preference_service.dart';
import 'package:mobile/core/services/user_sync_service.dart';
import 'package:mobile/core/theme/theme_service.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/channels/channel_service.dart';
import 'package:mobile/features/onboarding/controllers/onboarding_controller.dart';
import 'package:mobile/shared/services/reader_appearance.dart';

class _StubAdapter implements HttpClientAdapter {
  _StubAdapter({this.onFetch, this.fail = false});

  final FutureOr<ResponseBody> Function(RequestOptions options)? onFetch;
  final bool fail;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    if (fail) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'offline',
      );
    }
    if (onFetch != null) {
      return await onFetch!(options);
    }
    return ResponseBody.fromString(
      '{}',
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

class _FakeAuthService extends AuthService {
  User? _user;
  String? _error;
  User? signInResult;

  _FakeAuthService({User? initialUser})
      : _user = initialUser,
        super(skipInitialLoad: true, registerAsShared: false);

  @override
  User? get currentUser => _user;

  @override
  bool get isAuthenticated => _user != null;

  @override
  bool get canSync => _user != null;

  @override
  String? get lastError => _error;

  void setSignInFailure(String error) {
    signInResult = null;
    _error = error;
  }

  @override
  Future<User?> signInWithGoogle({
    AccountSwitchConfirmCallback? onConfirmAccountSwitch,
  }) async {
    if (signInResult != null) {
      _error = null;
      _user = signInResult;
      notifyListeners();
      return _user;
    }
    notifyListeners();
    return null;
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  Dio buildDio(_StubAdapter adapter) =>
      Dio(BaseOptions(baseUrl: 'http://localhost:3000'))
        ..httpClientAdapter = adapter;

  ApiClient buildApiClient(_StubAdapter adapter) =>
      ApiClient()..dio.httpClientAdapter = adapter;

  List<Channel> sampleChannels() => List.generate(
        6,
        (i) => Channel(
          id: 'ch_${i + 1}',
          title: 'Channel ${i + 1}',
          avatarUrl: '',
          language: i < 4 ? 'ta' : 'en',
          hasShorts: i.isEven,
        ),
      );

  test('setup waits for exactly one offline Bible before completing', () async {
    final requested = <String>[];
    final installed = Completer<bool>();
    final auth = _FakeAuthService();
    final prefService = UserPreferenceService.forTesting(
      apiClient: buildApiClient(_StubAdapter()),
    );
    final controller = OnboardingController(
      authService: auth,
      channelService: ChannelService.forTesting(dio: buildDio(_StubAdapter())),
      preferenceService: prefService,
      deviceLanguageCode: 'en',
      prepareBible: (version) {
        requested.add(version.id);
        return installed.future;
      },
    );
    addTearDown(controller.dispose);
    controller.toggleLanguage('ta');
    final finishing = controller.startExploring();
    expect(requested, ['WEB']);
    expect(controller.preparingBible?.id, 'WEB');
    expect(prefService.preferences.hasCompletedOnboarding, isFalse);
    expect(controller.state.pendingNavigationRoute, isNull);
    installed.complete(true);
    expect(await finishing, isTrue);
    expect(controller.preparingBible, isNull);
    expect(prefService.preferences.primaryBibleVersionId, 'WEB');
    expect(controller.state.pendingNavigationRoute, isNotNull);
  });

  test('failed Bible setup remains on onboarding and can be retried', () async {
    final auth = _FakeAuthService();
    final prefService = UserPreferenceService.forTesting(
      apiClient: buildApiClient(_StubAdapter()),
    );
    var attempts = 0;
    final controller = OnboardingController(
      authService: auth,
      channelService: ChannelService.forTesting(dio: buildDio(_StubAdapter())),
      preferenceService: prefService,
      deviceLanguageCode: 'ta',
      prepareBible: (version) async {
        expect(version.id, 'TAOBVSI');
        if (++attempts == 1) throw StateError('Storage unavailable');
        return attempts == 3;
      },
    );
    addTearDown(controller.dispose);
    expect(await controller.startExploring(), isFalse);
    expect(controller.preparingBible, isNull);
    expect(controller.state.errorMessage, contains('Could not download'));
    expect(controller.state.pendingNavigationRoute, isNull);
    expect(prefService.preferences.hasCompletedOnboarding, isFalse);
    expect(await controller.startExploring(), isFalse);
    expect(controller.state.errorMessage, contains('Could not download'));
    expect(controller.state.pendingNavigationRoute, isNull);
    expect(await controller.startExploring(), isTrue);
    expect(prefService.preferences.primaryBibleVersionId, 'TAOBVSI');
    expect(attempts, 3);
  });

  test('an explicitly chosen online edition can finish without a download',
      () async {
    final prefService = UserPreferenceService.forTesting(
      apiClient: buildApiClient(_StubAdapter()),
    );
    final controller = OnboardingController(
      authService: _FakeAuthService(),
      channelService: ChannelService.forTesting(dio: buildDio(_StubAdapter())),
      preferenceService: prefService,
      deviceLanguageCode: 'en',
      prepareBible: (_) async =>
          throw StateError('Must not download online edition'),
    );
    addTearDown(controller.dispose);
    controller.selectPrimaryBible('NLT');
    expect(await controller.startExploring(), isTrue);
    expect(prefService.preferences.primaryBibleVersionId, 'NLT');
    expect(controller.preparingBible, isNull);
  });

  group('OnboardingController unit tests', () {
    test('defaults to device language and a matching Bible version', () {
      final auth = _FakeAuthService();
      final channelService = ChannelService.forTesting(
        dio: buildDio(_StubAdapter()),
      );
      final prefService = UserPreferenceService.forTesting(
        apiClient: buildApiClient(_StubAdapter()),
      );

      final controller = OnboardingController(
        prepareBible: (_) async => true,
        authService: auth,
        channelService: channelService,
        preferenceService: prefService,
        deviceLanguageCode: 'en-US',
      );

      expect(controller.state.selectedLanguages, equals({'en'}));
      expect(controller.state.primaryBibleVersionId, equals('WEB'));
      expect(controller.state.isSaving, isFalse);
      expect(controller.state.pendingNavigationRoute, isNull);

      controller.dispose();
    });

    test(
      'toggling languages enforces at least 1 and derives matching Bible',
      () {
        final auth = _FakeAuthService();
        final channelService = ChannelService.forTesting(
          dio: buildDio(_StubAdapter()),
        );
        final prefService = UserPreferenceService.forTesting(
          apiClient: buildApiClient(_StubAdapter()),
        );

        final controller = OnboardingController(
          prepareBible: (_) async => true,
          authService: auth,
          channelService: channelService,
          preferenceService: prefService,
        );

        // Adding another language keeps the current valid English selection.
        expect(controller.toggleLanguage('ta'), isTrue);
        expect(controller.state.selectedLanguages, equals({'en', 'ta'}));
        expect(controller.state.primaryBibleVersionId, equals('WEB'));

        // Remove English -> derives Tamil Bible (TAOBVSI)
        expect(controller.toggleLanguage('en'), isTrue);
        expect(controller.state.selectedLanguages, equals({'ta'}));
        expect(controller.state.primaryBibleVersionId, equals('TAOBVSI'));

        // Cannot remove the last remaining language
        expect(controller.toggleLanguage('ta'), isFalse);
        expect(controller.state.selectedLanguages, equals({'ta'}));

        // A language with no catalog Bible never receives an unrelated version.
        expect(controller.toggleLanguage('ro'), isTrue);
        expect(controller.toggleLanguage('ta'), isTrue);
        expect(controller.state.selectedLanguages, equals({'ro'}));
        expect(controller.state.primaryBibleVersionId, isEmpty);

        // Adding Spanish derives SSE
        expect(controller.toggleLanguage('es'), isTrue);
        expect(controller.state.primaryBibleVersionId, equals('SSE'));

        controller.dispose();
      },
    );

    test(
      'initializes from a supported device language and falls back safely',
      () async {
        final channelService = ChannelService.forTesting(
          dio: buildDio(_StubAdapter()),
        );
        final prefService = UserPreferenceService.forTesting(
          apiClient: buildApiClient(_StubAdapter()),
        );

        final tamilController = OnboardingController(
          prepareBible: (_) async => true,
          authService: _FakeAuthService(),
          channelService: channelService,
          preferenceService: prefService,
          deviceLanguageCode: 'ta-IN',
        );
        expect(tamilController.state.selectedLanguages, equals({'ta'}));
        expect(tamilController.state.primaryBibleVersionId, equals('TAOBVSI'));
        await tamilController.initialize();
        expect(
          tamilController.state.selectedLanguages,
          equals({'ta'}),
          reason: 'unsaved defaults must not replace the device locale',
        );

        final unsupportedController = OnboardingController(
          prepareBible: (_) async => true,
          authService: _FakeAuthService(),
          channelService: channelService,
          preferenceService: prefService,
          deviceLanguageCode: 'zz',
        );
        expect(unsupportedController.state.selectedLanguages, equals({'en'}));
        expect(
          unsupportedController.state.primaryBibleVersionId,
          equals('WEB'),
        );

        tamilController.dispose();
        unsupportedController.dispose();
      },
    );

    test('persists an empty Bible choice for unsupported-only languages',
        () async {
      final channelService = ChannelService.forTesting(
        dio: buildDio(_StubAdapter()),
      );
      final prefService = UserPreferenceService.forTesting(
        apiClient: buildApiClient(_StubAdapter()),
      );
      final controller = OnboardingController(
        prepareBible: (_) async => true,
        authService: _FakeAuthService(),
        channelService: channelService,
        preferenceService: prefService,
        deviceLanguageCode: 'en',
      );

      expect(controller.toggleLanguage('ro'), isTrue);
      expect(controller.toggleLanguage('en'), isTrue);
      expect(controller.state.primaryBibleVersionId, isEmpty);
      expect(await controller.startExploring(), isTrue);
      expect(prefService.preferences.languages, equals(['ro']));
      expect(prefService.preferences.primaryBibleVersionId, isEmpty);

      controller.dispose();
    });

    test(
        'startExploring auto-follows top 4 channels, persists preferences, and signals navigation',
        () async {
      final auth = _FakeAuthService();
      final channelService = ChannelService.forTesting(
        dio: buildDio(_StubAdapter()),
      );
      channelService.setChannelsForTesting(sampleChannels());
      final prefService = UserPreferenceService.forTesting(
        apiClient: buildApiClient(_StubAdapter()),
      );

      final controller = OnboardingController(
        prepareBible: (_) async => true,
        authService: auth,
        channelService: channelService,
        preferenceService: prefService,
      );
      await controller.initialize();

      controller.toggleLanguage('ta');
      controller.toggleLanguage('en'); // only 'ta' selected

      final ok = await controller.startExploring();
      expect(ok, isTrue);

      // Auto-followed first 4 popular channels
      expect(
        channelService.subscribedChannelIds,
        equals({'ch_1', 'ch_2', 'ch_3', 'ch_4'}),
      );

      // Persisted preferences and device completion flag
      expect(prefService.hasCompletedOnboarding, isTrue);
      expect(prefService.preferences.hasCompletedOnboarding, isTrue);
      expect(prefService.preferences.languages, equals(['ta']));
      expect(prefService.preferences.primaryBibleVersionId, equals('TAOBVSI'));
      expect(controller.state.pendingNavigationRoute, equals('/feed'));

      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getBool('ct_device_onboarding_completed_v1'), isTrue);

      controller.dispose();
    });

    test(
        '6-step navigation, language-filtered channels, reader fonts, and theme preferences persist on startExploring',
        () async {
      final auth = _FakeAuthService();
      final themeService = ThemeService();
      final channelService = ChannelService.forTesting(
        dio: buildDio(_StubAdapter()),
      );
      channelService.setChannelsForTesting(sampleChannels());
      final prefService = UserPreferenceService.forTesting(
        apiClient: buildApiClient(_StubAdapter()),
      );

      final controller = OnboardingController(
        prepareBible: (_) async => true,
        authService: auth,
        channelService: channelService,
        preferenceService: prefService,
        themeService: themeService,
      );
      await controller.initialize();

      expect(controller.state.currentStep, 1);
      controller.nextStep();
      expect(controller.state.currentStep, 2);

      // Default 'en' only shows 'en' channels (ch_5, ch_6)
      expect(controller.filteredChannels.map((c) => c.id),
          equals(['ch_5', 'ch_6']));

      // Add Tamil -> shows both en and ta channels
      controller.toggleLanguage('ta');
      expect(controller.filteredChannels.length, 6);

      controller.jumpToStep(3);
      controller.toggleAllFilteredChannels();
      expect(controller.state.selectedChannelIds.length, 6);

      controller.nextStep();
      expect(controller.state.currentStep, 4);
      controller.selectPrimaryBible('KJV');
      expect(controller.state.primaryBibleVersionId, 'KJV');
      expect(controller.availableBibles.any((bible) => bible.id == 'BSB'),
          isFalse);

      controller.nextStep();
      expect(controller.state.currentStep, 5);
      controller.selectReaderFont('ta', 'NotoSerifTamil');
      controller.setReaderFontSize(20.0);

      for (var i = 0; i < controller.state.selectedLanguages.length + 1; i++) {
        controller.nextStep();
      }
      expect(controller.state.currentStep, 6);
      await controller.setThemeMode('amoled');
      await controller.setAccentColor(AppColorTheme.green);
      controller.setDefaultPage('bible');

      final ok = await controller.startExploring();
      expect(ok, isTrue);
      expect(prefService.preferences.defaultPage, 'bible');
      expect(controller.state.pendingNavigationRoute, '/bible');

      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getDouble(ReaderAppearance.prefFontSize), 20.0);
      expect(
        prefs.getString(ReaderAppearance.fontPrefKey('ta')),
        'NotoSerifTamil',
      );

      controller.dispose();
      themeService.dispose();
    });

    test(
      'startExploring completes cleanly offline when channels fail to load',
      () async {
        final auth = _FakeAuthService();
        final offlineAdapter = _StubAdapter(fail: true);
        final channelService = ChannelService.forTesting(
          dio: buildDio(offlineAdapter),
        );
        final prefService = UserPreferenceService.forTesting(
          apiClient: buildApiClient(offlineAdapter),
        );

        final controller = OnboardingController(
          prepareBible: (_) async => true,
          authService: auth,
          channelService: channelService,
          preferenceService: prefService,
        );
        await controller.initialize();

        final ok = await controller.startExploring();
        expect(ok, isTrue);
        expect(channelService.subscribedChannelIds, isEmpty);
        expect(prefService.hasCompletedOnboarding, isTrue);
        expect(controller.state.pendingNavigationRoute, equals('/feed'));

        controller.dispose();
      },
    );

    test(
        'returning user signInWithGoogle restores preferences and signals immediate navigation',
        () async {
      const returningUser = User(
        id: 'user_123',
        email: 'reader@example.com',
        displayName: 'Returning Reader',
      );
      final auth = _FakeAuthService()..signInResult = returningUser;

      final adapter = _StubAdapter(
        onFetch: (options) {
          if (options.path.contains('/preferences')) {
            return ResponseBody.fromString(
              jsonEncode({
                'languages': ['en', 'hi'],
                'primaryBibleVersionId': 'NASB',
                'defaultPage': 'bible',
                'hasCompletedOnboarding': true,
              }),
              200,
              headers: {
                Headers.contentTypeHeader: [Headers.jsonContentType],
              },
            );
          }
          if (options.path.contains('/subscriptions')) {
            return ResponseBody.fromString(
              jsonEncode({
                'channelIds': ['ch_2', 'ch_5'],
              }),
              200,
              headers: {
                Headers.contentTypeHeader: [Headers.jsonContentType],
              },
            );
          }
          return ResponseBody.fromString(
            '{}',
            200,
            headers: {
              Headers.contentTypeHeader: [Headers.jsonContentType],
            },
          );
        },
      );

      final syncService = UserSyncService.forTesting(
        dio: buildDio(adapter),
        canSyncCheck: () => true,
      );
      final channelService = ChannelService.forTesting(
        dio: buildDio(adapter),
        authService: auth,
        syncService: syncService,
      );
      final prefService = UserPreferenceService.forTesting(
        apiClient: buildApiClient(adapter),
      );

      final controller = OnboardingController(
        prepareBible: (_) async => true,
        authService: auth,
        channelService: channelService,
        preferenceService: prefService,
      );
      await controller.initialize();

      final signedIn = await controller.signInWithGoogle();
      expect(signedIn, isTrue);
      expect(controller.state.isReturningUser, isTrue);
      expect(controller.state.pendingNavigationRoute, equals('/bible'));
      expect(prefService.hasCompletedOnboarding, isTrue);
      expect(channelService.subscribedChannelIds, equals({'ch_2', 'ch_5'}));

      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getBool('ct_device_onboarding_completed_v1'), isTrue);

      controller.dispose();
    });

    test(
        '6-step navigation, language-filtered channels, reader fonts, and theme preferences persist on startExploring',
        () async {
      final auth = _FakeAuthService();
      final themeService = ThemeService();
      final channelService = ChannelService.forTesting(
        dio: buildDio(_StubAdapter()),
      );
      channelService.setChannelsForTesting(sampleChannels());
      final prefService = UserPreferenceService.forTesting(
        apiClient: buildApiClient(_StubAdapter()),
      );

      final controller = OnboardingController(
        prepareBible: (_) async => true,
        authService: auth,
        channelService: channelService,
        preferenceService: prefService,
        themeService: themeService,
      );
      await controller.initialize();

      expect(controller.state.currentStep, 1);
      controller.nextStep();
      expect(controller.state.currentStep, 2);

      // Default 'en' only shows 'en' channels (ch_5, ch_6)
      expect(controller.filteredChannels.map((c) => c.id),
          equals(['ch_5', 'ch_6']));

      // Add Tamil -> shows both en and ta channels
      controller.toggleLanguage('ta');
      expect(controller.filteredChannels.length, 6);

      controller.jumpToStep(3);
      controller.toggleAllFilteredChannels();
      expect(controller.state.selectedChannelIds.length, 6);

      controller.nextStep();
      expect(controller.state.currentStep, 4);
      controller.selectPrimaryBible('KJV');
      expect(controller.state.primaryBibleVersionId, 'KJV');

      controller.nextStep();
      expect(controller.state.currentStep, 5);
      controller.selectReaderFont('ta', 'NotoSerifTamil');
      controller.setReaderFontSize(20.0);

      for (var i = 0; i < controller.state.selectedLanguages.length + 1; i++) {
        controller.nextStep();
      }
      expect(controller.state.currentStep, 6);
      await controller.setThemeMode('amoled');
      await controller.setAccentColor(AppColorTheme.green);
      controller.setDefaultPage('bible');

      final ok = await controller.startExploring();
      expect(ok, isTrue);
      expect(prefService.preferences.defaultPage, 'bible');
      expect(controller.state.pendingNavigationRoute, '/bible');

      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getDouble(ReaderAppearance.prefFontSize), 20.0);
      expect(
        prefs.getString(ReaderAppearance.fontPrefKey('ta')),
        'NotoSerifTamil',
      );

      controller.dispose();
      themeService.dispose();
    });

    test(
      'new Google user stays on Quick Start without auto-navigating',
      () async {
        const newUser = User(
          id: 'user_new',
          email: 'new@example.com',
          displayName: 'New Reader',
        );
        final auth = _FakeAuthService()..signInResult = newUser;

        final adapter = _StubAdapter(
          onFetch: (options) {
            if (options.path.contains('/preferences')) {
              return ResponseBody.fromString(
                jsonEncode(const UserPreference().toJson()),
                200,
                headers: {
                  Headers.contentTypeHeader: [Headers.jsonContentType],
                },
              );
            }
            return ResponseBody.fromString(
              '{}',
              200,
              headers: {
                Headers.contentTypeHeader: [Headers.jsonContentType],
              },
            );
          },
        );

        final channelService = ChannelService.forTesting(
          dio: buildDio(adapter),
          authService: auth,
        );
        final prefService = UserPreferenceService.forTesting(
          apiClient: buildApiClient(adapter),
        );

        final controller = OnboardingController(
          prepareBible: (_) async => true,
          authService: auth,
          channelService: channelService,
          preferenceService: prefService,
        );
        await controller.initialize();

        final signedIn = await controller.signInWithGoogle();
        expect(signedIn, isTrue);
        expect(controller.state.isReturningUser, isFalse);
        expect(controller.state.pendingNavigationRoute, isNull);
        expect(prefService.hasCompletedOnboarding, isFalse);

        controller.dispose();
      },
    );

    test(
      'failed Google sign-in surfaces auth error without crashing',
      () async {
        final auth = _FakeAuthService()
          ..setSignInFailure('Google Sign-In failed: network error');
        final channelService = ChannelService.forTesting(
          dio: buildDio(_StubAdapter()),
        );
        final prefService = UserPreferenceService.forTesting(
          apiClient: buildApiClient(_StubAdapter()),
        );

        final controller = OnboardingController(
          prepareBible: (_) async => true,
          authService: auth,
          channelService: channelService,
          preferenceService: prefService,
        );

        final signedIn = await controller.signInWithGoogle();
        expect(signedIn, isFalse);
        expect(
          controller.state.errorMessage,
          equals('Google Sign-In failed: network error'),
        );
        expect(controller.state.pendingNavigationRoute, isNull);

        controller.dispose();
      },
    );

    test(
        'signed-in returning user re-opening onboarding from Settings is not auto-redirected and pre-fills preferences',
        () async {
      const returningUser = User(
        id: 'user_cached',
        email: 'cached@example.com',
        displayName: 'Cached Reader',
      );
      final auth = _FakeAuthService(initialUser: returningUser);

      final adapter = _StubAdapter(
        onFetch: (options) {
          if (options.path.contains('/preferences')) {
            return ResponseBody.fromString(
              jsonEncode({
                'languages': ['ta'],
                'primaryBibleVersionId': 'TAOBVSI',
                'defaultPage': 'shorts',
                'hasCompletedOnboarding': true,
              }),
              200,
              headers: {
                Headers.contentTypeHeader: [Headers.jsonContentType],
              },
            );
          }
          return ResponseBody.fromString(
            '{"channelIds":[]}',
            200,
            headers: {
              Headers.contentTypeHeader: [Headers.jsonContentType],
            },
          );
        },
      );

      final channelService = ChannelService.forTesting(
        dio: buildDio(adapter),
        authService: auth,
      );
      final prefService = UserPreferenceService.forTesting(
        apiClient: buildApiClient(adapter),
      );
      await prefService.savePreferences(
        const UserPreference(
          languages: ['ta'],
          primaryBibleVersionId: 'TAOBVSI',
          defaultPage: 'shorts',
          hasCompletedOnboarding: true,
        ),
      );

      final controller = OnboardingController(
        prepareBible: (_) async => true,
        authService: auth,
        channelService: channelService,
        preferenceService: prefService,
      );
      await controller.initialize();

      expect(controller.state.isReturningUser, isFalse);
      expect(controller.state.pendingNavigationRoute, isNull);
      expect(controller.state.selectedLanguages, equals({'ta'}));
      expect(controller.state.primaryBibleVersionId, equals('TAOBVSI'));

      // Even if checkReturningUser() is triggered while already signed in on
      // entry, the user must not be kicked out of Settings re-onboarding.
      await controller.checkReturningUser();
      expect(controller.state.pendingNavigationRoute, isNull);

      controller.dispose();
    });

    test(
        'startExploring awaits in-flight fetchChannels and auto-follows popular channels',
        () async {
      final auth = _FakeAuthService();
      final channelsCompleter = Completer<ResponseBody>();

      final adapter = _StubAdapter(
        onFetch: (options) {
          if (options.path.contains('/channels')) {
            return channelsCompleter.future;
          }
          return ResponseBody.fromString(
            '{}',
            200,
            headers: {
              Headers.contentTypeHeader: [Headers.jsonContentType],
            },
          );
        },
      );

      final channelService = ChannelService.forTesting(dio: buildDio(adapter));
      final prefService = UserPreferenceService.forTesting(
        apiClient: buildApiClient(adapter),
      );

      final controller = OnboardingController(
        prepareBible: (_) async => true,
        authService: auth,
        channelService: channelService,
        preferenceService: prefService,
      );
      await controller.initialize();

      // Channels are still in-flight when the user taps Start Exploring.
      expect(channelService.channels, isEmpty);
      final exploreFuture = controller.startExploring();

      // Complete the in-flight channels request shortly after.
      channelsCompleter.complete(
        ResponseBody.fromString(
          jsonEncode(
            List.generate(
              5,
              (i) => {
                'id': 'ch_${i + 1}',
                'title': 'Channel ${i + 1}',
                'avatarUrl': '',
                'hasShorts': i.isEven,
              },
            ),
          ),
          200,
          headers: {
            Headers.contentTypeHeader: [Headers.jsonContentType],
          },
        ),
      );

      final ok = await exploreFuture;
      expect(ok, isTrue);
      expect(
        channelService.subscribedChannelIds,
        equals({'ch_1', 'ch_2', 'ch_3', 'ch_4'}),
      );
      expect(controller.state.pendingNavigationRoute, equals('/feed'));

      controller.dispose();
    });

    test(
      'multi-language selection seeds Lora for English and NotoSansTamil for Tamil independently',
      () async {
        final auth = _FakeAuthService();
        final adapter = _StubAdapter();
        final channelService = ChannelService.forTesting(
          dio: buildDio(adapter),
          authService: auth,
        );
        final prefService = UserPreferenceService.forTesting(
          apiClient: buildApiClient(adapter),
        );

        final controller = OnboardingController(
          prepareBible: (_) async => true,
          authService: auth,
          channelService: channelService,
          preferenceService: prefService,
          deviceLanguageCode: 'en',
        );
        await controller.initialize();

        expect(controller.state.readerFontsByLanguage['en'], 'Lora');

        controller.toggleLanguage('ta');
        expect(controller.state.selectedLanguages, equals({'en', 'ta'}));
        expect(controller.state.readerFontsByLanguage['en'], 'Lora');
        expect(controller.state.readerFontsByLanguage['ta'], 'NotoSansTamil');

        controller.selectReaderFont('en', 'Merriweather');
        expect(controller.state.readerFontsByLanguage['en'], 'Merriweather');
        expect(controller.state.readerFontsByLanguage['ta'], 'NotoSansTamil');

        final ok = await controller.startExploring();
        expect(ok, isTrue);

        final prefs = await SharedPreferences.getInstance();
        expect(
          prefs.getString(ReaderAppearance.fontPrefKey('en')),
          'Merriweather',
        );
        expect(
          prefs.getString(ReaderAppearance.fontPrefKey('ta')),
          'NotoSansTamil',
        );

        controller.dispose();
      },
    );
  });
}
