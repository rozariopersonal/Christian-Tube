import 'dart:async';
import 'package:flutter/foundation.dart';

/// Identifies the subsystem holding an audio-focus blocker lease.
enum AudioFocusOwner {
  shorts,
  video,
  system,
  output,
}

/// Event emitted whenever a focus lease is acquired or released.
@immutable
class AudioFocusEvent {
  final String token;
  final AudioFocusOwner owner;
  final bool begin;
  final bool allowsResume;

  const AudioFocusEvent(
    this.token,
    this.owner,
    this.begin, {
    this.allowsResume = true,
  });
}

typedef AudioFocusEventListener = void Function(AudioFocusEvent event);

/// Tokenized lease registry ensuring Shorts, full-length Watch video, system
/// interruptions, and output-disconnected events exclude app audio cleanly.
///
/// Leases notify registered listeners **synchronously** on [acquire] so audio
/// pauses *before* video or Shorts media becomes audible, and overlapping
/// leases (e.g. rapid Shorts -> Watch transitions) never leak transient audio.
class AudioVideoFocusRegistry extends ChangeNotifier {
  static final AudioVideoFocusRegistry instance =
      AudioVideoFocusRegistry._internal();

  factory AudioVideoFocusRegistry() => instance;

  AudioVideoFocusRegistry._internal();

  @visibleForTesting
  AudioVideoFocusRegistry.forTesting();

  final Map<String, AudioFocusOwner> _leases = <String, AudioFocusOwner>{};
  final List<AudioFocusEventListener> _eventListeners =
      <AudioFocusEventListener>[];
  final StreamController<AudioFocusEvent> _eventController =
      StreamController<AudioFocusEvent>.broadcast();

  int _tokenCounter = 0;

  /// Active focus leases keyed by unique lease token.
  Map<String, AudioFocusOwner> get activeLeases => Map.unmodifiable(_leases);

  /// Stream of focus acquire/release events for async observers.
  Stream<AudioFocusEvent> get events => _eventController.stream;

  bool get hasAnyLease => _leases.isNotEmpty;

  bool get hasVideoOrShortsFocus => _leases.values.any(
        (owner) =>
            owner == AudioFocusOwner.shorts || owner == AudioFocusOwner.video,
      );

  bool hasOwner(AudioFocusOwner owner) => _leases.values.contains(owner);

  /// Registers a synchronous event listener invoked immediately on
  /// [acquire] and [release].
  void addFocusListener(AudioFocusEventListener listener) {
    if (!_eventListeners.contains(listener)) {
      _eventListeners.add(listener);
    }
  }

  /// Unregisters a previously registered synchronous event listener.
  void removeFocusListener(AudioFocusEventListener listener) {
    _eventListeners.remove(listener);
  }

  /// Acquires a tokenized focus lease for [owner].
  ///
  /// Returns the unique token that must later be passed to [release].
  String acquire(AudioFocusOwner owner, {String? token}) {
    final leaseToken =
        (token != null && token.isNotEmpty) ? token : _nextToken(owner);
    if (_leases.containsKey(leaseToken)) {
      return leaseToken;
    }
    _leases[leaseToken] = owner;
    final event = AudioFocusEvent(leaseToken, owner, true);
    _dispatch(event);
    notifyListeners();
    return leaseToken;
  }

  /// Releases a previously acquired lease [token].
  ///
  /// Safe to call multiple times or with an unknown/null token.
  void release(String? token, {bool allowsResume = true}) {
    if (token == null || token.isEmpty) return;
    final owner = _leases.remove(token);
    if (owner == null) return;
    final event = AudioFocusEvent(
      token,
      owner,
      false,
      allowsResume: allowsResume,
    );
    _dispatch(event);
    notifyListeners();
  }

  /// Releases all leases currently owned by [owner].
  void releaseAllForOwner(AudioFocusOwner owner, {bool allowsResume = true}) {
    final matchingTokens = _leases.entries
        .where((e) => e.value == owner)
        .map((e) => e.key)
        .toList(growable: false);
    for (final token in matchingTokens) {
      release(token, allowsResume: allowsResume);
    }
  }

  void _dispatch(AudioFocusEvent event) {
    // Snapshot listener list so mutations during callback remain safe.
    for (final listener in List<AudioFocusEventListener>.of(_eventListeners)) {
      listener(event);
    }
    if (!_eventController.isClosed) {
      _eventController.add(event);
    }
  }

  String _nextToken(AudioFocusOwner owner) =>
      'focus_${owner.name}_${++_tokenCounter}';

  @visibleForTesting
  void reset() {
    _leases.clear();
    _tokenCounter = 0;
    notifyListeners();
  }

  @override
  void dispose() {
    _eventListeners.clear();
    _eventController.close();
    super.dispose();
  }
}
