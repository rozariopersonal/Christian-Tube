/// Tracks freshness and retry spacing for automatic refreshes.
class RefreshWindow {
  RefreshWindow({
    required this.maxAge,
    this.retryDelay = const Duration(seconds: 30),
    DateTime Function()? clock,
  }) : _clock = clock ?? DateTime.now;

  final Duration maxAge;
  final Duration retryDelay;
  final DateTime Function() _clock;
  DateTime? _lastSuccess;
  DateTime? _lastAttempt;

  bool _within(DateTime? time, Duration duration) {
    if (time == null) return false;
    final age = _clock().difference(time);
    return !age.isNegative && age < duration;
  }

  bool get isFresh => _within(_lastSuccess, maxAge);
  bool get canRefresh => !isFresh && !_within(_lastAttempt, retryDelay);

  void startAttempt() => _lastAttempt = _clock();
  void markSuccess() => _lastSuccess = _clock();
  void reset() {
    _lastSuccess = null;
    _lastAttempt = null;
  }
}
