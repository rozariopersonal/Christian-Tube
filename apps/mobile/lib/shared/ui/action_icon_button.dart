import 'package:flutter/material.dart';

import '../../core/dimens.dart';

/// A labelled icon action with a full, non-overlapping touch target.
class ActionIconButton extends StatelessWidget {
  const ActionIconButton({
    super.key,
    required this.icon,
    required this.tooltip,
    required this.onPressed,
  });

  final Widget icon;
  final String tooltip;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    return SizedBox.square(
      dimension: AppDimens.minTouchTarget,
      child: IconButton(
        icon: icon,
        tooltip: tooltip,
        onPressed: onPressed,
        padding: EdgeInsets.zero,
        visualDensity: VisualDensity.standard,
      ),
    );
  }
}
