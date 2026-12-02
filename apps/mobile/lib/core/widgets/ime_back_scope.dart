import 'package:flutter/material.dart';

/// Intercepts back navigation while the software keyboard (IME) is open so
/// the first back press dismisses the keyboard instead of popping the route.
///
/// Once the keyboard is closed, subsequent back presses bubble normally to
/// [Navigator] / `ShellBackHandler`.
class ImeBackScope extends StatelessWidget {
  final Widget child;
  final VoidCallback? onKeyboardDismissed;

  const ImeBackScope({
    super.key,
    required this.child,
    this.onKeyboardDismissed,
  });

  @override
  Widget build(BuildContext context) {
    final viewInsetsBottom = MediaQuery.viewInsetsOf(context).bottom;
    final isKeyboardOpen = viewInsetsBottom > 0;

    return PopScope(
      canPop: !isKeyboardOpen,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) return;
        if (isKeyboardOpen) {
          FocusManager.instance.primaryFocus?.unfocus();
          onKeyboardDismissed?.call();
        }
      },
      child: child,
    );
  }
}
