import 'package:flutter/foundation.dart';

/// Remounts the application after its local session has been cleared.
class AppRestart {
  static final generation = ValueNotifier<int>(0);

  static void restart() => generation.value++;
}
