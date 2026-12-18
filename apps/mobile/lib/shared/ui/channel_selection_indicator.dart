import 'package:flutter/material.dart';

import '../../core/theme/app_tokens.dart';

/// The round selection mark shared by channel onboarding and filter rows.
/// The parent row owns the hit target and its checked semantics.
class ChannelSelectionIndicator extends StatelessWidget {
  const ChannelSelectionIndicator({super.key, required this.selected});

  final bool selected;

  @override
  Widget build(BuildContext context) {
    return ExcludeSemantics(
      child: Container(
        width: 24,
        height: 24,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: selected ? context.primary : null,
          border: Border.all(
            color: selected ? context.primary : context.tokens.surfaceBorder,
          ),
        ),
        child: selected
            ? Icon(
                Icons.check_rounded,
                size: 15,
                color: Theme.of(context).colorScheme.onPrimary,
              )
            : null,
      ),
    );
  }
}
