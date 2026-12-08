import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import '../../features/auth/auth_service.dart';
import 'share_intent_parser.dart';

/// Listens for incoming Android `ACTION_SEND` YouTube shares (cold & warm start)
/// and dispatches parsed targets to the UI popup handler.
class ShareIntentController {
  ShareIntentController._();
  static final ShareIntentController instance = ShareIntentController._();

  static const MethodChannel _defaultChannel = MethodChannel(
    'org.rozario.christiantube/share',
  );

  MethodChannel _channel = _defaultChannel;
  AuthService? _authService;
  void Function(ParsedShareTarget target)? _onTarget;
  VoidCallback? _onUnsupported;
  VoidCallback? _onRequireSignIn;
  ParsedShareTarget? _pendingTarget;
  bool _attached = false;

  @visibleForTesting
  ParsedShareTarget? get pendingTarget => _pendingTarget;

  /// Attaches listener to native share MethodChannel and checks initial share.
  Future<void> attach({
    required void Function(ParsedShareTarget target) onTarget,
    VoidCallback? onUnsupported,
    VoidCallback? onRequireSignIn,
    AuthService? authService,
    MethodChannel? channel,
  }) async {
    _onTarget = onTarget;
    _onUnsupported = onUnsupported;
    _onRequireSignIn = onRequireSignIn;
    _channel = channel ?? _defaultChannel;

    final nextAuth = authService ?? AuthService();
    if (_authService != nextAuth) {
      _authService?.removeListener(_onAuthChanged);
      _authService = nextAuth;
      _authService!.addListener(_onAuthChanged);
    }

    if (kIsWeb) return;

    _channel.setMethodCallHandler((call) async {
      if (call.method == 'onSharedText') {
        final raw = call.arguments as String?;
        handleRawText(raw);
      }
      return null;
    });

    if (!_attached) {
      _attached = true;
      await _checkInitialSharedText();
    }
  }

  Future<void> _checkInitialSharedText() async {
    try {
      final initial = await _channel.invokeMethod<String>('getInitialSharedText');
      if (initial != null && initial.trim().isNotEmpty) {
        handleRawText(initial);
      }
    } catch (e) {
      debugPrint('ShareIntentController initial check skipped: $e');
    }
  }

  /// Parses raw shared text and either opens the popup or queues until signed in.
  void handleRawText(String? rawText) {
    final trimmed = rawText?.trim() ?? '';
    if (trimmed.isEmpty) return;

    final parsed = ShareIntentParser.parse(trimmed);
    if (parsed == null) {
      _onUnsupported?.call();
      return;
    }

    final auth = _authService ?? AuthService();
    if (!auth.canSync) {
      _pendingTarget = parsed;
      _onRequireSignIn?.call();
      return;
    }

    _pendingTarget = null;
    _onTarget?.call(parsed);
  }

  void _onAuthChanged() {
    final pending = _pendingTarget;
    final auth = _authService;
    if (pending == null || auth == null || !auth.canSync) return;
    _pendingTarget = null;
    _onTarget?.call(pending);
  }

  @visibleForTesting
  void resetForTest() {
    _authService?.removeListener(_onAuthChanged);
    _authService = null;
    _onTarget = null;
    _onUnsupported = null;
    _onRequireSignIn = null;
    _pendingTarget = null;
    _attached = false;
    _channel = _defaultChannel;
  }
}
