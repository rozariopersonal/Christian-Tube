import 'dart:async';
import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:mocktail/mocktail.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:shared_preferences_platform_interface/shared_preferences_platform_interface.dart';
import 'package:shared_preferences_platform_interface/types.dart';
import 'package:mobile/core/api/api_client.dart';
import 'package:mobile/core/models/user.dart';
import 'package:mobile/core/services/user_sync_service.dart';
import 'package:mobile/features/engines/scripture/models/scripture_card.dart';
import 'package:mobile/features/engines/scripture/services/saved_scripture_service.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/auth/services/auth_session_client.dart';
import 'package:mobile/features/auth/services/auth_token_store.dart';
import 'package:mobile/features/auth/services/refresh_coordinator.dart';
import 'package:mobile/features/auth/services/session_bootstrap.dart';

class MockAuthSessionClient extends Mock implements AuthSessionClient {}
class MockGoogleSignIn extends Mock implements GoogleSignIn {}
class MockGoogleSignInAccount extends Mock implements GoogleSignInAccount {}
class MockGoogleSignInAuthentication extends Mock implements GoogleSignInAuthentication {}

class _FailingBulkClearStore extends InMemorySharedPreferencesStore {
  _FailingBulkClearStore(Map<String, Object> data) : super.withData(data);

  @override
  Future<bool> clearWithParameters(ClearParameters parameters) async => false;
}

class _FakeDioAdapter implements HttpClientAdapter {
  final Future<ResponseBody> Function(RequestOptions options) handler;
  _FakeDioAdapter(this.handler);

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) =>
      handler(options);

  @override
  void close({bool force = false}) {}
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    AuthTokenStore.instance.resetForTesting();
  });

  group('AuthService State and Storage', () {
    test('clears preferences individually when bulk clear fails', () async {
      SharedPreferences.setMockInitialValues({});
      SharedPreferencesStorePlatform.instance = _FailingBulkClearStore({
        'flutter.${AuthTokenStore.keyUser}': '{"id":"user_1"}',
        'flutter.${AuthTokenStore.keyAccessToken}': 'access',
        'flutter.${AuthTokenStore.keyDeviceId}': 'device-1',
        'flutter.${AuthTokenStore.keyDeviceOnboardingCompleted}': true,
        'flutter.theme_mode_preference': 'dark',
      });
      final prefs = await SharedPreferences.getInstance();

      await AuthTokenStore.instance.clearAllExceptDeviceId();

      expect(prefs.getString(AuthTokenStore.keyUser), isNull);
      expect(prefs.getString(AuthTokenStore.keyAccessToken), isNull);
      expect(prefs.getString(AuthTokenStore.keyDeviceId), 'device-1');
      expect(
        prefs.getBool(AuthTokenStore.keyDeviceOnboardingCompleted),
        isNull,
      );
      expect(prefs.getString('theme_mode_preference'), isNull);
    });

    test('account picker errors leave sign-in idle and report an error', () async {
      final googleSignIn = MockGoogleSignIn();
      when(() => googleSignIn.signOut()).thenThrow(Exception('provider error'));
      final authService = AuthService(
        googleSignInForTesting: googleSignIn,
        registerAsShared: false,
        skipInitialLoad: true,
      );

      final user = await authService.switchGoogleAccount(
        onConfirmAccountSwitch: (_, __) async => true,
      );

      expect(user, isNull);
      expect(authService.isLoading, isFalse);
      expect(authService.lastError, contains('Could not open'));
      verifyNever(() => googleSignIn.signIn());
      authService.dispose();
    });

    test('initializes with unauthenticated state', () {
      final authService = AuthService(registerAsShared: false);
      expect(authService.isAuthenticated, isFalse);
      expect(authService.currentUser, isNull);
      expect(authService.isAdmin, isFalse);
      expect(authService.isLoading, isFalse);
      expect(authService.sessionExpired, isFalse);
      expect(authService.canSync, isFalse);
      expect(authService.lastError, isNull);
    });

    test('loads cached user from storage on creation and migrates legacy auth_token', () async {
      const mockUser = User(
        id: '12345',
        email: 'test@example.com',
        displayName: 'Test User',
        idToken: 'mock_token',
      );
      SharedPreferences.setMockInitialValues({
        'current_user': jsonEncode(mockUser.toJson()),
        'auth_token': 'mock_token',
      });

      final authService = AuthService(registerAsShared: false);
      await Future<void>.delayed(const Duration(milliseconds: 50));

      expect(authService.isAuthenticated, isTrue);
      expect(authService.currentUser?.email, 'test@example.com');
      expect(authService.currentUser?.displayName, 'Test User');
      expect(await AuthTokenStore.instance.getAccessToken(), 'mock_token');
    });

    test(
      'signOut clears user, tokens, and onboarding state while preserving auth_device_id',
      () async {
      const mockUser = User(
        id: '12345',
        email: 'test@example.com',
        displayName: 'Test User',
      );
      await AuthTokenStore.instance.saveSession(
        user: mockUser,
        accessToken: 'acc_1',
        refreshToken: 'ref_1',
        sessionId: 'sid_1',
      );
      final deviceId = await AuthTokenStore.instance.getOrCreateDeviceId();
      final prefsBefore = await SharedPreferences.getInstance();
      await prefsBefore.setBool('ct_device_onboarding_completed_v1', true);
      await prefsBefore.setString('user_watch_history_v1', '[{"id":"old"}]');
      await prefsBefore.setString('video_playheads_map_v1', '{"old":{}}');
      await prefsBefore.setString('theme_mode_preference', 'dark');
      final savedScripture = SavedScriptureService();
      await savedScripture.clearAll();
      await savedScripture.toggleSave(
        ScriptureCard(
          id: 'john-3-16',
          bookNumber: 43,
          bookName: 'John',
          chapter: 3,
          startVerse: 16,
          endVerse: 16,
          referenceLabel: 'John 3:16',
        ),
        'kjv',
      );
      expect(savedScripture.getSavedCards(), hasLength(1));

      final mockClient = MockAuthSessionClient();
      when(() => mockClient.logout(accessToken: any(named: 'accessToken')))
          .thenAnswer((_) async {});

      final authService = AuthService(
        sessionClient: mockClient,
        registerAsShared: false,
      );
      await Future<void>.delayed(const Duration(milliseconds: 50));
      expect(authService.isAuthenticated, isTrue);

      await authService.signOut();

      expect(authService.isAuthenticated, isFalse);
      expect(authService.currentUser, isNull);
      expect(authService.sessionExpired, isFalse);

      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getString(AuthTokenStore.keyUser), isNull);
      expect(prefs.getString(AuthTokenStore.keyAccessToken), isNull);
      expect(prefs.getString(AuthTokenStore.keyDeviceId), deviceId);
      expect(prefs.getBool('ct_device_onboarding_completed_v1'), isNull);
      expect(prefs.getString('user_watch_history_v1'), isNull);
      expect(prefs.getString('video_playheads_map_v1'), isNull);
      expect(prefs.getString('theme_mode_preference'), isNull);
      expect(await AuthTokenStore.instance.getRefreshToken(), isNull);
      expect(savedScripture.getSavedCards(), isEmpty);
      expect(savedScripture.savedCountNotifier.value, 0);
    });

    test('signOut removes the cached account before provider cleanup completes', () async {
      const user = User(id: 'signed-in', email: '', displayName: 'Reader');
      final store = AuthTokenStore.instance;
      await store.saveSession(user: user, accessToken: 'access');

      final providerStarted = Completer<void>();
      final providerCompleted = Completer<void>();
      final google = MockGoogleSignIn();
      when(() => google.signOut()).thenAnswer((_) async {
        providerStarted.complete();
        await providerCompleted.future;
        return null;
      });

      final auth = AuthService(
        googleSignInForTesting: google,
        initialUserForTesting: user,
        skipInitialLoad: true,
        registerAsShared: false,
      );
      addTearDown(auth.dispose);

      final signOut = auth.signOut();
      await providerStarted.future;
      try {
        expect(await store.readUser(), isNull);
        expect(auth.isAuthenticated, isFalse);
      } finally {
        providerCompleted.complete();
        await signOut;
      }
      expect(await store.getAccessToken(), isNull);
    });

    test('a delayed legacy exchange cannot persist after sign-out', () async {
      const user = User(id: 'reader-id', email: '', displayName: 'Reader');
      final store = AuthTokenStore.instance;
      await store.saveSession(user: user, accessToken: 'old-access');
      final started = Completer<void>();
      final exchange = Completer<AuthSessionResult>();
      final client = MockAuthSessionClient();
      when(() => client.exchangeGoogle(
            idToken: any(named: 'idToken'),
            deviceId: any(named: 'deviceId'),
            deviceLabel: any(named: 'deviceLabel'),
          )).thenAnswer((_) {
        started.complete();
        return exchange.future;
      });
      var signedIn = true;
      final migration = SessionBootstrap(store: store, client: client)
          .bootstrapIfNeeded(
        cachedUser: user,
        fetchSilentGoogleIdToken: () async => 'provider-token',
        commitLocalChange: (change) async {
          if (signedIn) await change();
        },
      );
      await started.future;
      signedIn = false;
      await store.clearAllExceptDeviceId();
      exchange.complete(const AuthSessionResult(
        accessToken: 'stale-token',
        refreshToken: 'stale-refresh',
        sessionId: 'stale-session',
        expiresIn: 900,
        user: user,
      ));
      await migration;

      expect(await store.readUser(), isNull);
      expect(await store.getAccessToken(), isNull);
      expect(await store.getRefreshToken(), isNull);
    });

    test('refresh can renew an intended sign-in through the silent Google fallback', () async {
      const user = User(id: 'reader-refresh', email: '', displayName: 'Reader');
      final google = MockGoogleSignIn();
      final account = MockGoogleSignInAccount();
      final identity = MockGoogleSignInAuthentication();
      final client = MockAuthSessionClient();
      when(() => google.signInSilently()).thenAnswer((_) async => account);
      when(() => account.authentication).thenAnswer((_) async => identity);
      when(() => identity.idToken).thenReturn('silent-provider-token');
      when(() => client.exchangeGoogle(
            idToken: 'silent-provider-token',
            deviceId: any(named: 'deviceId'),
            deviceLabel: any(named: 'deviceLabel'),
          )).thenAnswer((_) async => const AuthSessionResult(
            accessToken: 'renewed-access',
            refreshToken: 'renewed-refresh',
            sessionId: 'renewed-session',
            expiresIn: 900,
            user: user,
          ));

      final coordinator = RefreshCoordinator.forTesting(client: client);
      final auth = AuthService(
        sessionClient: client,
        refreshCoordinator: coordinator,
        googleSignInForTesting: google,
        registerAsShared: false,
      );
      addTearDown(auth.dispose);

      expect(await coordinator.refresh(), 'renewed-access');
      expect(auth.currentUser?.id, user.id);
      final store = AuthTokenStore.instance;
      expect(await store.getAccessToken(), 'renewed-access');
      expect(await store.getRefreshToken(), 'renewed-refresh');
      expect(await store.getSessionId(), 'renewed-session');
      expect(await store.readSessionExpired(), isFalse);
    });

    test('startup expires a cached account with no tokens or silent Google login', () async {
      const user = User(id: 'reader-tokenless', email: '', displayName: 'Reader');
      SharedPreferences.setMockInitialValues({
        AuthTokenStore.keyUser: jsonEncode(user.toJson()),
        AuthTokenStore.keySessionId: 'obsolete-session',
      });

      final google = MockGoogleSignIn();
      final client = MockAuthSessionClient();
      when(() => google.signInSilently()).thenAnswer((_) async => null);
      final auth = AuthService(
        googleSignInForTesting: google,
        sessionClient: client,
        refreshCoordinator: RefreshCoordinator.forTesting(client: client),
        registerAsShared: false,
      );
      addTearDown(auth.dispose);
      final expired = Completer<void>();
      auth.addListener(() {
        if (auth.sessionExpired && !expired.isCompleted) expired.complete();
      });

      await expired.future.timeout(const Duration(seconds: 5));
      expect(auth.currentUser?.id, user.id);
      expect(await AuthTokenStore.instance.getSessionId(), isNull);
      expect(await AuthTokenStore.instance.readSessionExpired(), isTrue);
      verifyNever(() => client.exchangeGoogle(
        idToken: any(named: 'idToken'),
        deviceId: any(named: 'deviceId'),
        deviceLabel: any(named: 'deviceLabel'),
      ));
    });

    test('unrecoverable legacy exchange clears obsolete session tokens', () async {
      const user = User(id: 'reader-expired', email: '', displayName: 'Reader');
      final store = AuthTokenStore.instance;
      await store.saveSession(user: user, accessToken: 'old-token', sessionId: 'old-session');
      final client = MockAuthSessionClient();
      when(() => client.exchangeGoogle(
            idToken: 'rejected-provider-token',
            deviceId: any(named: 'deviceId'),
            deviceLabel: any(named: 'deviceLabel'),
          )).thenThrow(SessionUnrecoverableException(401, 'Revoked'));

      final result = await SessionBootstrap(store: store, client: client).bootstrapIfNeeded(
        cachedUser: user,
        fetchSilentGoogleIdToken: () async => 'rejected-provider-token',
      );
      expect(result.sessionExpired, isTrue);
      expect(result.user?.id, user.id);
      expect(await store.getAccessToken(), isNull);
      expect(await store.getSessionId(), isNull);
    });

    test('account switching preserves selected Google account for exchange', () async {
      const oldUser = User(id: 'old-user', email: 'old@example.com', displayName: 'Old User');
      const nextUser = User(id: 'new-user', email: 'new@example.com', displayName: 'New User');
      await AuthTokenStore.instance.saveSession(
        user: oldUser,
        accessToken: 'old-access',
        refreshToken: 'old-refresh',
        sessionId: 'old-session',
      );

      final googleSignIn = MockGoogleSignIn();
      final account = MockGoogleSignInAccount();
      final googleAuth = MockGoogleSignInAuthentication();
      when(() => googleSignIn.signOut()).thenAnswer((_) async => null);
      when(() => googleSignIn.signIn()).thenAnswer((_) async => account);
      when(() => account.authentication).thenAnswer((_) async => googleAuth);
      when(() => account.id).thenReturn(nextUser.id);
      when(() => account.email).thenReturn(nextUser.email);
      when(() => account.displayName).thenReturn(nextUser.displayName);
      when(() => account.photoUrl).thenReturn(null);
      when(() => googleAuth.idToken).thenReturn('new-google-id-token');

      final sessionClient = MockAuthSessionClient();
      when(() => sessionClient.logout(accessToken: any(named: 'accessToken')))
          .thenAnswer((_) async {});
      when(() => sessionClient.exchangeGoogle(
            idToken: any(named: 'idToken'),
            deviceId: any(named: 'deviceId'),
            deviceLabel: any(named: 'deviceLabel'),
          )).thenAnswer((_) async => const AuthSessionResult(
            accessToken: 'new-access',
            refreshToken: 'new-refresh',
            sessionId: 'new-session',
            expiresIn: 3600,
            user: nextUser,
          ));
      final apiClient = ApiClient();
      apiClient.dio.httpClientAdapter = _FakeDioAdapter((options) async =>
          ResponseBody.fromString(
            options.path == '/channels/check-admin'
                ? '{"isAdmin":false}'
                : '{}',
            200,
            headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
          ));
      final authService = AuthService(
        apiClient: apiClient,
        sessionClient: sessionClient,
        googleSignInForTesting: googleSignIn,
        registerAsShared: false,
        skipInitialLoad: true,
        initialUserForTesting: oldUser,
      );

      final user = await authService.switchGoogleAccount(
        onConfirmAccountSwitch: (_, __) async => true,
      );

      verifyInOrder([
        () => googleSignIn.signOut(),
        () => googleSignIn.signIn(),
      ]);
      verify(() => sessionClient.exchangeGoogle(
            idToken: 'new-google-id-token',
            deviceId: any(named: 'deviceId'),
            deviceLabel: any(named: 'deviceLabel'),
          )).called(1);
      expect(user?.id, nextUser.id);
      expect(authService.currentUser?.id, nextUser.id);
      authService.dispose();
    });

    test(
      'signOut invalidates an interactive sign-in still waiting on Google',
      () async {
        final googleSignIn = MockGoogleSignIn();
        final pendingAccount = Completer<GoogleSignInAccount?>();
        when(() => googleSignIn.signIn())
            .thenAnswer((_) => pendingAccount.future);
        when(() => googleSignIn.signOut()).thenAnswer((_) async => null);
        final authService = AuthService(
          googleSignInForTesting: googleSignIn,
          registerAsShared: false,
          skipInitialLoad: true,
        );

        final signIn = authService.signInWithGoogle();
        expect(authService.isLoading, isTrue);
        await authService.signOut();
        pendingAccount.complete(null);

        expect(await signIn, isNull);
        expect(authService.isAuthenticated, isFalse);
        expect(authService.isLoading, isFalse);
        expect(await AuthTokenStore.instance.readUser(), isNull);
        authService.dispose();
      },
    );

    test('signOut revokes a session returned by a stale exchange', () async {
      const nextUser = User(
        id: 'next-user',
        email: 'next@example.com',
        displayName: 'Next User',
      );
      final googleSignIn = MockGoogleSignIn();
      final account = MockGoogleSignInAccount();
      final googleAuth = MockGoogleSignInAuthentication();
      when(() => googleSignIn.signIn()).thenAnswer((_) async => account);
      when(() => googleSignIn.signOut()).thenAnswer((_) async => null);
      when(() => account.authentication).thenAnswer((_) async => googleAuth);
      when(() => account.id).thenReturn(nextUser.id);
      when(() => account.email).thenReturn(nextUser.email);
      when(() => account.displayName).thenReturn(nextUser.displayName);
      when(() => account.photoUrl).thenReturn(null);
      when(() => googleAuth.idToken).thenReturn('google-token');

      final exchangeStarted = Completer<void>();
      final exchangeResult = Completer<AuthSessionResult>();
      final sessionClient = MockAuthSessionClient();
      when(() => sessionClient.exchangeGoogle(
            idToken: any(named: 'idToken'),
            deviceId: any(named: 'deviceId'),
            deviceLabel: any(named: 'deviceLabel'),
          )).thenAnswer((_) {
        exchangeStarted.complete();
        return exchangeResult.future;
      });
      when(() => sessionClient.logout(accessToken: any(named: 'accessToken')))
          .thenAnswer((_) async {});

      final authService = AuthService(
        sessionClient: sessionClient,
        googleSignInForTesting: googleSignIn,
        registerAsShared: false,
        skipInitialLoad: true,
      );

      final signIn = authService.signInWithGoogle();
      await exchangeStarted.future;
      await authService.signOut();
      exchangeResult.complete(const AuthSessionResult(
        accessToken: 'stale-access',
        refreshToken: 'stale-refresh',
        sessionId: 'stale-session',
        expiresIn: 900,
        user: nextUser,
      ));

      expect(await signIn, isNull);
      expect(authService.isAuthenticated, isFalse);
      verify(() => sessionClient.logout(accessToken: 'stale-access')).called(1);
      authService.dispose();
    });

    test('AuthService clears legacy guest cached user on startup', () async {
      SharedPreferences.setMockInitialValues({
        AuthTokenStore.keyUser: jsonEncode({
          'id': 'guest_legacy_1',
          'email': '',
          'displayName': 'Legacy Guest',
          'isGuest': true,
        }),
        AuthTokenStore.keyAccessToken: 'old_guest_jwt',
        AuthTokenStore.keyDeviceId: 'dev_keep_1',
        'ct_device_onboarding_completed_v1': true,
      });

      final authService = AuthService(registerAsShared: false);
      await Future<void>.delayed(const Duration(milliseconds: 50));

      expect(authService.isAuthenticated, isFalse);
      expect(authService.currentUser, isNull);

      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getString(AuthTokenStore.keyUser), isNull);
      expect(prefs.getString(AuthTokenStore.keyAccessToken), isNull);
      expect(prefs.getString(AuthTokenStore.keyDeviceId), 'dev_keep_1');
      expect(prefs.getBool('ct_device_onboarding_completed_v1'), isTrue);
    });
  });

  group('RefreshCoordinator', () {
    test('coalesces concurrent refresh calls into a single backend request', () async {
      await AuthTokenStore.instance.saveSession(
        accessToken: 'old_acc',
        refreshToken: 'old_ref',
        sessionId: 'sid_1',
      );
      final mockClient = MockAuthSessionClient();
      final gate = Completer<AuthSessionResult>();
      when(() => mockClient.refresh(sessionId: 'sid_1', refreshToken: 'old_ref'))
          .thenAnswer((_) => gate.future);

      final coordinator = RefreshCoordinator.forTesting(client: mockClient);
      final f1 = coordinator.refresh();
      final f2 = coordinator.refresh();
      await Future<void>.delayed(const Duration(milliseconds: 10));

      gate.complete(const AuthSessionResult(
        accessToken: 'new_acc',
        refreshToken: 'new_ref',
        sessionId: 'sid_1',
        expiresIn: 900,
      ));

      expect(await f1, 'new_acc');
      expect(await f2, 'new_acc');
      verify(() => mockClient.refresh(sessionId: 'sid_1', refreshToken: 'old_ref'))
          .called(1);
    });

    test('marks sessionExpired on 401/403 while preserving current_user', () async {
      const user = User(id: 'u1', email: 'u1@example.com', displayName: 'U1');
      await AuthTokenStore.instance.saveSession(
        user: user,
        accessToken: 'old_acc',
        refreshToken: 'bad_ref',
        sessionId: 'sid_1',
      );
      final mockClient = MockAuthSessionClient();
      when(() => mockClient.refresh(sessionId: 'sid_1', refreshToken: 'bad_ref'))
          .thenThrow(SessionUnrecoverableException(401, 'Revoked'));

      bool? listenerExpired;
      final coordinator = RefreshCoordinator.forTesting(client: mockClient);
      coordinator.addSessionListener(({required expired}) => listenerExpired = expired);

      final tok = await coordinator.refresh();
      expect(tok, isNull);
      expect(listenerExpired, isTrue);
      expect(await AuthTokenStore.instance.readSessionExpired(), isTrue);
      expect((await AuthTokenStore.instance.readUser())?.id, 'u1');
    });

    test('does NOT expire session on transient network error and backs off', () async {
      await AuthTokenStore.instance.saveSession(
        accessToken: 'old_acc',
        refreshToken: 'ref_1',
        sessionId: 'sid_1',
      );
      final mockClient = MockAuthSessionClient();
      when(() => mockClient.refresh(sessionId: 'sid_1', refreshToken: 'ref_1'))
          .thenThrow(SessionTransientException('Timeout'));

      bool listenerCalled = false;
      final coordinator = RefreshCoordinator.forTesting(
        client: mockClient,
        backoffDuration: const Duration(seconds: 30),
      );
      coordinator.addSessionListener(({required expired}) => listenerCalled = true);

      expect(await coordinator.refresh(), isNull);
      expect(listenerCalled, isFalse);
      expect(await AuthTokenStore.instance.readSessionExpired(), isFalse);

      // Second immediate call hits 30s backoff without hitting client again
      expect(await coordinator.refresh(), isNull);
      verify(() => mockClient.refresh(sessionId: 'sid_1', refreshToken: 'ref_1'))
          .called(1);
    });
  });

  group('SessionBootstrap', () {
    test('clears legacy guest_ and user_ cached sessions cleanly while preserving local preferences, channels, device id and onboarding flag', () async {
      for (final legacyId in ['guest_1', 'user_legacy_1']) {
        SharedPreferences.setMockInitialValues({
          AuthTokenStore.keyUser: jsonEncode({'id': legacyId, 'email': '', 'displayName': 'Old Guest'}),
          AuthTokenStore.keyAccessToken: 'old_acc',
          AuthTokenStore.keyDeviceId: 'device_123',
          'ct_device_onboarding_completed_v1': true,
          'ct_user_preferences_v1': jsonEncode({'languages': ['ta'], 'primaryBibleVersionId': 'TAOBVSI'}),
          'subscribed_channel_ids': ['ch_1', 'ch_2'],
          'mobile_last_guest_id_v1': legacyId,
          'mobile_sync_pending_v2_$legacyId': '{"k":"v"}',
        });
        final mockClient = MockAuthSessionClient();
        final bootstrap = SessionBootstrap(client: mockClient);
        final res = await bootstrap.bootstrapIfNeeded(
          cachedUser: User(
            id: legacyId,
            email: '',
            displayName: 'Old Guest',
          ),
          fetchSilentGoogleIdToken: () async => null,
        );

        expect(res.cleared, isTrue);
        expect(res.migrated, isFalse);
        expect(res.user, isNull);
        final prefs = await SharedPreferences.getInstance();
        expect(prefs.getString(AuthTokenStore.keyUser), isNull);
        expect(prefs.getString(AuthTokenStore.keyAccessToken), isNull);
        expect(prefs.getString('mobile_last_guest_id_v1'), isNull);
        expect(prefs.getString('mobile_sync_pending_v2_$legacyId'), isNull);
        expect(prefs.getString(AuthTokenStore.keyDeviceId), 'device_123');
        expect(prefs.getBool('ct_device_onboarding_completed_v1'), isTrue);
        expect(prefs.getString('ct_user_preferences_v1'), isNotNull);
        expect(prefs.getStringList('subscribed_channel_ids'), ['ch_1', 'ch_2']);
      }
    });

    test('exchanges silent Google idToken for upgraded Google users', () async {
      final mockClient = MockAuthSessionClient();
      when(
        () => mockClient.exchangeGoogle(
          idToken: 'silent.google.jwt',
          deviceId: any(named: 'deviceId'),
          deviceLabel: any(named: 'deviceLabel'),
        ),
      ).thenAnswer(
        (_) async => const AuthSessionResult(
          accessToken: 'acc_new',
          refreshToken: 'ref_new',
          sessionId: 'sid_new',
          expiresIn: 900,
          user: User(id: 'g_1', email: 'g@example.com', displayName: 'G'),
        ),
      );

      final bootstrap = SessionBootstrap(client: mockClient);
      final res = await bootstrap.bootstrapIfNeeded(
        cachedUser: const User(id: 'g_1', email: 'g@example.com', displayName: 'G'),
        fetchSilentGoogleIdToken: () async => 'silent.google.jwt',
      );

      expect(res.migrated, isTrue);
      expect(res.sessionExpired, isFalse);
      expect(await AuthTokenStore.instance.getAccessToken(), 'acc_new');
    });
  });

  group('ApiClient 401 retry & UserSyncService gating', () {
    test('ApiClient refreshes once on 401 and retries the request', () async {
      await AuthTokenStore.instance.saveSession(
        accessToken: 'stale_jwt',
        refreshToken: 'ref_1',
        sessionId: 'sid_1',
      );
      final mockClient = MockAuthSessionClient();
      when(() => mockClient.refresh(sessionId: 'sid_1', refreshToken: 'ref_1'))
          .thenAnswer(
        (_) async => const AuthSessionResult(
          accessToken: 'fresh_jwt',
          refreshToken: 'ref_2',
          sessionId: 'sid_1',
          expiresIn: 900,
        ),
      );

      final coordinator = RefreshCoordinator.forTesting(client: mockClient);
      final api = ApiClient(refreshCoordinator: coordinator);
      final seenAuthHeaders = <String?>[];

      api.dio.httpClientAdapter = _FakeDioAdapter((options) async {
        seenAuthHeaders.add(options.headers['Authorization'] as String?);
        if (options.headers['Authorization'] == 'Bearer stale_jwt') {
          return ResponseBody.fromString('{"message":"expired"}', 401, headers: {
            Headers.contentTypeHeader: ['application/json'],
          });
        }
        return ResponseBody.fromString('{"ok":true}', 200, headers: {
          Headers.contentTypeHeader: ['application/json'],
        });
      });

      final response = await api.dio.get('/api/videos');
      expect(response.statusCode, 200);
      expect(seenAuthHeaders, ['Bearer stale_jwt', 'Bearer fresh_jwt']);
    });

    test('UserSyncService does not hit network when canSync is false', () async {
      bool canSync = false;
      final dio = Dio();
      int networkCalls = 0;
      dio.httpClientAdapter = _FakeDioAdapter((options) async {
        networkCalls++;
        return ResponseBody.fromString('{"serverTime":1000}', 200, headers: {
          Headers.contentTypeHeader: ['application/json'],
        });
      });

      final sync = UserSyncService.forTesting(
        dio: dio,
        canSyncCheck: () => canSync,
      );
      sync.setActiveUserForTesting('u_1');
      await sync.enqueuePreference('themeMode', 'dark');
      await sync.pullAndFlush(force: true);
      expect(networkCalls, 0);

      canSync = true;
      await sync.pullAndFlush(force: true);
      expect(networkCalls, greaterThan(0));
    });
  });

  group('AuthSessionClient & AuthService transient errors', () {
    test('maps receiveTimeout DioException to a user-friendly SessionTransientException', () async {
      final dio = Dio(BaseOptions(baseUrl: 'https://example.com'));
      dio.httpClientAdapter = _FakeDioAdapter((options) async {
        throw DioException(
          requestOptions: options,
          type: DioExceptionType.receiveTimeout,
          message:
              'The request took longer than 0:00:20.000000 to receive data. It was aborted.',
        );
      });

      final client = AuthSessionClient(dio: dio);
      await expectLater(
        client.exchangeGoogle(idToken: 'tok', deviceId: 'dev_1'),
        throwsA(
          isA<SessionTransientException>()
              .having(
                (e) => e.message,
                'message',
                contains('taking too long to respond'),
              )
              .having(
                (e) => e.message,
                'message',
                isNot(contains('RequestOptions.receiveTimeout')),
              ),
        ),
      );
    });

    test('maps connectionError, cancel, badResponse, and unknown DioExceptions cleanly', () async {
      final cases = <(DioExceptionType, int?, String)>[
        (DioExceptionType.connectionError, null, 'internet connection'),
        (DioExceptionType.cancel, null, 'cancelled'),
        (DioExceptionType.badResponse, 503, 'Server error (503)'),
        (DioExceptionType.unknown, null, 'Network or server error'),
      ];

      for (final (type, statusCode, expectedSubstring) in cases) {
        final dio = Dio(BaseOptions(baseUrl: 'https://example.com'));
        dio.httpClientAdapter = _FakeDioAdapter((options) async {
          throw DioException(
            requestOptions: options,
            type: type,
            response: statusCode != null
                ? Response(requestOptions: options, statusCode: statusCode)
                : null,
          );
        });

        final client = AuthSessionClient(dio: dio);
        await expectLater(
          client.exchangeGoogle(idToken: 'tok', deviceId: 'dev_1'),
          throwsA(
            isA<SessionTransientException>().having(
              (e) => e.message,
              'message',
              contains(expectedSubstring),
            ),
          ),
        );
      }
    });

    test('signInWithGoogle surfaces SessionTransientException message without raw prefix', () async {
      final mockGoogle = MockGoogleSignIn();
      final mockAccount = MockGoogleSignInAccount();
      final mockAuth = MockGoogleSignInAuthentication();
      final mockSessionClient = MockAuthSessionClient();

      when(() => mockAccount.id).thenReturn('g_timeout');
      when(() => mockAccount.email).thenReturn('timeout@example.com');
      when(() => mockAccount.displayName).thenReturn('Timeout User');
      when(() => mockAccount.photoUrl).thenReturn(null);
      when(() => mockAuth.idToken).thenReturn('id_tok');
      when(() => mockAccount.authentication).thenAnswer((_) async => mockAuth);
      when(() => mockGoogle.signIn()).thenAnswer((_) async => mockAccount);
      when(() => mockSessionClient.exchangeGoogle(
            idToken: any(named: 'idToken'),
            deviceId: any(named: 'deviceId'),
            deviceLabel: any(named: 'deviceLabel'),
          )).thenThrow(
        SessionTransientException(
          'The server is taking too long to respond (it may be waking up). Please try again.',
        ),
      );

      final service = AuthService(
        sessionClient: mockSessionClient,
        googleSignInForTesting: mockGoogle,
        registerAsShared: false,
        skipInitialLoad: true,
      );

      final user = await service.signInWithGoogle();
      expect(user, isNull);
      expect(
        service.lastError,
        'The server is taking too long to respond (it may be waking up). Please try again.',
      );
      expect(service.lastError, isNot(contains('SessionTransient')));
    });
  });
}
