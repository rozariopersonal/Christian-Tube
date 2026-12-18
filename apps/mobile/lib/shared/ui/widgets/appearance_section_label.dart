import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';

class AppearanceSectionLabel extends StatelessWidget {
  final String label;
  const AppearanceSectionLabel(this.label, {super.key});

  @override
  Widget build(BuildContext context) {
    return Text(
      label,
      style: Theme.of(context).textTheme.labelLarge?.copyWith(
        color: context.tokens.onSurfaceMuted,
        fontWeight: FontWeight.w600,
      ),
    );
  }
}
