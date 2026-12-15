import 'package:flutter/material.dart';
import '../../../../core/dimens.dart';
import '../../../../core/layout/adaptivity.dart';

/// Non-sliver responsive layout for download cards.
///
/// Renders a single column on [ScreenClass.compact] (or when
/// [forceSingleColumn] is true) and 2-column dynamic-height rows on
/// [ScreenClass.medium] and [ScreenClass.expanded] so tall wrapped cards at
/// large text scales never clip.
class ResponsiveDownloadGrid<T> extends StatelessWidget {
  final List<T> items;
  final Widget Function(BuildContext context, T item, int index) itemBuilder;
  final bool forceSingleColumn;
  final Widget? emptyWidget;
  final double spacing;

  const ResponsiveDownloadGrid({
    super.key,
    required this.items,
    required this.itemBuilder,
    this.forceSingleColumn = false,
    this.emptyWidget,
    this.spacing = AppDimens.md,
  });

  @override
  Widget build(BuildContext context) {
    if (items.isEmpty) {
      return emptyWidget ?? const SizedBox.shrink();
    }

    final useTwoColumns =
        !forceSingleColumn && ScreenClass.of(context).isMediumOrExpanded;

    if (!useTwoColumns) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          for (var i = 0; i < items.length; i++) ...[
            if (i > 0) SizedBox(height: spacing),
            itemBuilder(context, items[i], i),
          ],
        ],
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        for (var i = 0; i < items.length; i += 2) ...[
          if (i > 0) SizedBox(height: spacing),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(child: itemBuilder(context, items[i], i)),
              SizedBox(width: spacing),
              if (i + 1 < items.length)
                Expanded(child: itemBuilder(context, items[i + 1], i + 1))
              else
                const Expanded(child: SizedBox.shrink()),
            ],
          ),
        ],
      ],
    );
  }
}
