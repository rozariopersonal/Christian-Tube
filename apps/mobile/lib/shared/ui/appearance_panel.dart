import 'package:flutter/material.dart';
import '../../core/layout/adaptivity.dart';
import '../../core/layout/content_width.dart';

Future<T?> showAppearancePanel<T>({
  required BuildContext context,
  required WidgetBuilder builder,
}) {
  if (ScreenClass.of(context).isCompact) {
    return showAdaptiveBottomSheet<T>(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: builder,
    );
  }
  return showDialog<T>(
    context: context,
    builder: (context) => Dialog(
      backgroundColor: Colors.transparent,
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxWidth: kSheetMaxWidth,
          maxHeight: MediaQuery.sizeOf(context).height * 0.88,
        ),
        child: Builder(builder: builder),
      ),
    ),
  );
}
