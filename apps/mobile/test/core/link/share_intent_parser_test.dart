import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/link/share_intent_controller.dart';
import 'package:mobile/core/link/share_intent_parser.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mocktail/mocktail.dart';

class _MockAuthService extends Mock implements AuthService {}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('ShareIntentParser', () {
    test('extracts youtu.be video from YouTube share text with title', () {
      final parsed = ShareIntentParser.parse(
        '"Walking in the Spirit"\nhttps://youtu.be/K9xT4mQ2pLw?si=ytShare01',
      );
      expect(parsed, isNotNull);
      expect(parsed!.kind, ShareTargetKind.video);
      expect(parsed.videoId, 'K9xT4mQ2pLw');
      expect(parsed.normalizedUrl, 'https://www.youtube.com/watch?v=K9xT4mQ2pLw');
      expect(parsed.defaultMediaKind, 'VIDEO');
    });

    test('parses youtube.com/watch?v= and /live/ URLs as video', () {
      final watch = ShareIntentParser.parse(
        'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s',
      );
      expect(watch?.kind, ShareTargetKind.video);
      expect(watch?.videoId, 'dQw4w9WgXcQ');

      final live = ShareIntentParser.parse(
        'https://youtube.com/live/dQw4w9WgXcQ?feature=share',
      );
      expect(live?.kind, ShareTargetKind.video);
      expect(live?.videoId, 'dQw4w9WgXcQ');
    });

    test('parses /shorts/ URL as shortVideo with SHORT defaultMediaKind', () {
      final parsed = ShareIntentParser.parse(
        'https://youtube.com/shorts/Jm8vR2nQx9E?feature=share',
      );
      expect(parsed, isNotNull);
      expect(parsed!.kind, ShareTargetKind.shortVideo);
      expect(parsed.isShort, isTrue);
      expect(parsed.videoId, 'Jm8vR2nQx9E');
      expect(parsed.defaultMediaKind, 'SHORT');
    });

    test('parses channel URLs and @handles as channel targets', () {
      final handleUrl = ShareIntentParser.parse(
        'https://youtube.com/@GraceFellowship?si=ch01',
      );
      expect(handleUrl?.kind, ShareTargetKind.channel);
      expect(handleUrl?.isChannel, isTrue);
      expect(handleUrl?.normalizedUrl, 'https://www.youtube.com/@GraceFellowship');

      final ucUrl = ShareIntentParser.parse(
        'https://www.youtube.com/channel/UC1234567890123456789012',
      );
      expect(ucUrl?.kind, ShareTargetKind.channel);

      final bareHandle = ShareIntentParser.parse('@GraceFellowship');
      expect(bareHandle?.kind, ShareTargetKind.channel);
    });

    test('returns null for blank or non-YouTube URLs', () {
      expect(ShareIntentParser.parse(null), isNull);
      expect(ShareIntentParser.parse('   '), isNull);
      expect(ShareIntentParser.parse('https://vimeo.com/12345'), isNull);
    });
  });

  group('ShareIntentController', () {
    const channelName = 'test.share.channel';
    const testChannel = MethodChannel(channelName);

    tearDown(() {
      ShareIntentController.instance.resetForTest();
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(testChannel, null);
    });

    test('consumes cold-start initial shared text when signed in', () async {
      final auth = _MockAuthService();
      when(() => auth.canSync).thenReturn(true);
      when(() => auth.addListener(any())).thenReturn(null);
      when(() => auth.removeListener(any())).thenReturn(null);

      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(testChannel, (call) async {
            if (call.method == 'getInitialSharedText') {
              return 'https://youtu.be/K9xT4mQ2pLw';
            }
            return null;
          });

      ParsedShareTarget? received;
      await ShareIntentController.instance.attach(
        authService: auth,
        channel: testChannel,
        onTarget: (t) => received = t,
      );

      expect(received, isNotNull);
      expect(received!.videoId, 'K9xT4mQ2pLw');
    });

    test('queues share while signed out and replays onUnsupported cleanly', () async {
      final auth = _MockAuthService();
      when(() => auth.canSync).thenReturn(false);
      when(() => auth.addListener(any())).thenReturn(null);
      when(() => auth.removeListener(any())).thenReturn(null);

      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(testChannel, (call) async => null);

      bool requireSignInCalled = false;
      bool unsupportedCalled = false;
      ParsedShareTarget? received;

      await ShareIntentController.instance.attach(
        authService: auth,
        channel: testChannel,
        onTarget: (t) => received = t,
        onRequireSignIn: () => requireSignInCalled = true,
        onUnsupported: () => unsupportedCalled = true,
      );

      ShareIntentController.instance.handleRawText('https://example.com/other');
      expect(unsupportedCalled, isTrue);

      ShareIntentController.instance.handleRawText(
        'https://youtube.com/shorts/Jm8vR2nQx9E',
      );
      expect(requireSignInCalled, isTrue);
      expect(received, isNull);
      expect(ShareIntentController.instance.pendingTarget?.videoId, 'Jm8vR2nQx9E');
    });

    test('handles warm-start onSharedText and replays pending target after sign-in', () async {
      final listeners = <VoidCallback>[];
      var canSync = false;
      final auth = _MockAuthService();
      when(() => auth.canSync).thenAnswer((_) => canSync);
      when(() => auth.addListener(any())).thenAnswer((inv) {
        listeners.add(inv.positionalArguments.first as VoidCallback);
      });
      when(() => auth.removeListener(any())).thenAnswer((inv) {
        listeners.remove(inv.positionalArguments.first as VoidCallback);
      });

      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(testChannel, (call) async => null);

      ParsedShareTarget? received;
      await ShareIntentController.instance.attach(
        authService: auth,
        channel: testChannel,
        onTarget: (t) => received = t,
      );

      const codec = StandardMethodCodec();
      await TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .handlePlatformMessage(
            channelName,
            codec.encodeMethodCall(
              const MethodCall('onSharedText', 'https://youtu.be/dQw4w9WgXcQ'),
            ),
            (_) {},
          );
      expect(received, isNull);
      expect(ShareIntentController.instance.pendingTarget?.videoId, 'dQw4w9WgXcQ');

      canSync = true;
      for (final l in List<VoidCallback>.from(listeners)) {
        l();
      }
      expect(received?.videoId, 'dQw4w9WgXcQ');
      expect(ShareIntentController.instance.pendingTarget, isNull);
    });
  });
}
