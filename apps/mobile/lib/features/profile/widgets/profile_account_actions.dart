import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';

class ProfileAccountActions extends StatelessWidget {
  final bool loading;
  final VoidCallback onSwitch;
  final VoidCallback onSignOut;

  const ProfileAccountActions({
    super.key,
    required this.loading,
    required this.onSwitch,
    required this.onSignOut,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return Row(
      children: [
        Expanded(
          child: FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: tokens.onSurface,
              foregroundColor: tokens.surface,
            ),
            onPressed: loading ? null : onSwitch,
            child: const Text('Switch account', textAlign: TextAlign.center),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: tokens.surfaceVariant,
              foregroundColor: tokens.onSurface,
            ),
            onPressed: loading ? null : onSignOut,
            child: const Text('Sign out', textAlign: TextAlign.center),
          ),
        ),
      ],
    );
  }
}
