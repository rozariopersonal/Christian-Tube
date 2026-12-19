import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../core/models/channel.dart';
import '../../core/theme/app_tokens.dart';

enum ChannelAdminAction { remove, suspend, restore }

/// Actions share the available width and wrap as a group when needed.
class ChannelAdminActions extends StatelessWidget {
  final Channel channel;
  final bool favourite;
  final VoidCallback? onFavourite;
  final VoidCallback? onFollow;
  final VoidCallback? onToggleActive;
  final VoidCallback? onRemove;
  final ChannelAdminAction? pending;
  final bool? following;

  const ChannelAdminActions({
    super.key,
    required this.channel,
    required this.favourite,
    required this.onFavourite,
    required this.onFollow,
    required this.onToggleActive,
    required this.onRemove,
    required this.pending,
    this.following,
    this.showSelectionActions = true,
  });

  final bool showSelectionActions;

  @override
  Widget build(BuildContext context) {
    final isFollowing = following ?? channel.isSubscribed;
    final items = [
      _ActionData(
        channel.isActive ? 'Suspend' : 'Restore',
        pending == null ? onToggleActive : null,
        tooltip: channel.isActive ? 'Suspend channel' : 'Restore channel',
        progress: pending == ChannelAdminAction.suspend
            ? 'Suspending channel'
            : pending == ChannelAdminAction.restore
                ? 'Restoring channel'
                : null,
      ),
      _ActionData(
        'Delete',
        pending == null ? onRemove : null,
        tooltip: 'Delete channel',
        destructive: true,
        progress:
            pending == ChannelAdminAction.remove ? 'Removing channel' : null,
      ),
      if (showSelectionActions) ...[
        _ActionData(
          'Favourite',
          onFavourite,
          selected: favourite,
          toggleable: true,
        ),
        _ActionData(
          isFollowing ? 'Following' : 'Follow',
          onFollow,
          selected: isFollowing,
          toggleable: true,
        ),
      ],
    ];
    return LayoutBuilder(
      builder: (context, constraints) {
        const gap = 4.0;
        final style =
            Theme.of(context).textTheme.labelLarge!.copyWith(fontSize: 12);
        double widest = 0;
        for (final item in items) {
          final painter = TextPainter(
            text: TextSpan(text: item.label, style: style),
            textDirection: Directionality.of(context),
            textScaler: MediaQuery.textScalerOf(context),
            maxLines: 1,
          )..layout();
          widest = math.max(widest, painter.width + 12);
          painter.dispose();
        }
        final columns = constraints.maxWidth >=
                widest * items.length + gap * (items.length - 1)
            ? items.length
            : constraints.maxWidth >= widest * 2 + gap
                ? 2
                : 1;
        return Column(
          children: [
            for (int start = 0; start < items.length; start += columns) ...[
              if (start > 0) const SizedBox(height: gap),
              Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  for (int index = start;
                      index < start + columns && index < items.length;
                      index++) ...[
                    if (index > start) const SizedBox(width: gap),
                    Expanded(
                      child: _ActionPill(item: items[index], style: style),
                    ),
                  ],
                ],
              ),
            ],
          ],
        );
      },
    );
  }
}

class _ActionData {
  final String label;
  final VoidCallback? onPressed;
  final bool selected;
  final bool toggleable;
  final bool destructive;
  final String? tooltip;
  final String? progress;

  const _ActionData(
    this.label,
    this.onPressed, {
    this.selected = false,
    this.toggleable = false,
    this.destructive = false,
    this.tooltip,
    this.progress,
  });
}

class _ActionPill extends StatelessWidget {
  final _ActionData item;
  final TextStyle style;

  const _ActionPill({required this.item, required this.style});

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final foreground = item.destructive
        ? scheme.error
        : item.selected
            ? scheme.onPrimaryContainer
            : context.tokens.onSurface;
    final button = TextButton(
      onPressed: item.onPressed,
      style: TextButton.styleFrom(
        minimumSize: const Size(48, 30),
        tapTargetSize: MaterialTapTargetSize.padded,
        visualDensity: VisualDensity.standard,
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
        foregroundColor: foreground,
        backgroundColor:
            item.selected ? scheme.primaryContainer : context.tokens.surface,
        side: BorderSide(
          color: item.destructive
              ? scheme.error
              : item.selected
                  ? scheme.primary
                  : context.tokens.surfaceBorder,
        ),
        shape: const StadiumBorder(),
        textStyle: style,
      ),
      child: item.progress != null
          ? SizedBox.square(
              dimension: 18,
              child: CircularProgressIndicator(
                strokeWidth: 2,
                semanticsLabel: item.progress,
              ),
            )
          : Text(
              item.label,
              textAlign: TextAlign.center,
              style: style.copyWith(color: foreground),
              semanticsLabel: item.tooltip,
            ),
    );
    final control = item.toggleable
        ? Semantics(toggled: item.selected, child: button)
        : button;
    return item.tooltip == null
        ? control
        : Tooltip(
            message: item.tooltip!,
            excludeFromSemantics: true,
            child: control,
          );
  }
}
