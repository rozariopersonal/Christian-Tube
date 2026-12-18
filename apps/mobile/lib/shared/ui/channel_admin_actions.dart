import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../core/models/channel.dart';
import '../../core/theme/app_tokens.dart';

enum ChannelAdminAction { remove, suspend, restore }

/// The four actions share the available width and wrap as a group when needed.
class ChannelAdminActions extends StatelessWidget {
  final Channel channel;
  final bool favourite;
  final VoidCallback? onFavourite;
  final VoidCallback? onFollow;
  final VoidCallback? onToggleActive;
  final VoidCallback? onRemove;
  final ChannelAdminAction? pending;

  const ChannelAdminActions({
    super.key,
    required this.channel,
    required this.favourite,
    required this.onFavourite,
    required this.onFollow,
    required this.onToggleActive,
    required this.onRemove,
    required this.pending,
  });

  @override
  Widget build(BuildContext context) {
    final items = [
      _ActionData('Favourite',
          favourite ? Icons.favorite : Icons.favorite_border, onFavourite,
          selected: favourite, toggleable: true),
      _ActionData(channel.isSubscribed ? 'Following' : 'Follow',
          channel.isSubscribed ? Icons.check : Icons.add, onFollow,
          selected: channel.isSubscribed, toggleable: true),
      _ActionData(channel.isActive ? 'Suspend' : 'Restore',
          Icons.pause_circle_outline, pending == null ? onToggleActive : null,
          tooltip: channel.isActive ? 'Suspend channel' : 'Restore channel',
          progress: pending == ChannelAdminAction.suspend
              ? 'Suspending channel'
              : pending == ChannelAdminAction.restore
                  ? 'Restoring channel'
                  : null),
      _ActionData(
          'Remove', Icons.delete_outline, pending == null ? onRemove : null,
          tooltip: 'Remove channel',
          destructive: true,
          progress:
              pending == ChannelAdminAction.remove ? 'Removing channel' : null),
    ];
    return LayoutBuilder(builder: (context, constraints) {
      const gap = 4.0;
      final style =
          Theme.of(context).textTheme.labelLarge!.copyWith(fontSize: 13);
      double widest = 0;
      for (final item in items) {
        final painter = TextPainter(
          text: TextSpan(text: item.label, style: style),
          textDirection: Directionality.of(context),
          textScaler: MediaQuery.textScalerOf(context),
          maxLines: 1,
        )..layout();
        widest = math.max(widest, painter.width + 14 + 2 + 4);
        painter.dispose();
      }
      final columns = constraints.maxWidth >= widest * 4 + gap * 3
          ? 4
          : constraints.maxWidth >= widest * 2 + gap
              ? 2
              : 1;
      return Column(children: [
        for (int start = 0; start < items.length; start += columns) ...[
          if (start > 0) const SizedBox(height: gap),
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (int index = start;
                    index < start + columns && index < items.length;
                    index++) ...[
                  if (index > start) const SizedBox(width: gap),
                  Expanded(
                      child: _ActionPill(item: items[index], style: style)),
                ],
              ],
            ),
          ),
        ],
      ]);
    });
  }
}

class _ActionData {
  final String label;
  final IconData icon;
  final VoidCallback? onPressed;
  final bool selected;
  final bool toggleable;
  final bool destructive;
  final String? tooltip;
  final String? progress;

  const _ActionData(
    this.label,
    this.icon,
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
        minimumSize: const Size(48, 48),
        padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 8),
        foregroundColor: foreground,
        backgroundColor:
            item.selected ? scheme.primaryContainer : context.tokens.surface,
        side: BorderSide(
            color: item.destructive
                ? scheme.error
                : item.selected
                    ? scheme.primary
                    : context.tokens.surfaceBorder),
        shape: const StadiumBorder(),
        textStyle: style,
      ),
      child: item.progress != null
          ? SizedBox.square(
              dimension: 18,
              child: CircularProgressIndicator(
                  strokeWidth: 2, semanticsLabel: item.progress),
            )
          : Row(
              mainAxisSize: MainAxisSize.min,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                  Icon(item.icon, size: 14),
                  const SizedBox(width: 2),
                  Flexible(
                      child: Text(item.label,
                          textAlign: TextAlign.center,
                          style: style.copyWith(color: foreground),
                          semanticsLabel: item.tooltip)),
                ]),
    );
    final control = item.toggleable
        ? Semantics(toggled: item.selected, child: button)
        : button;
    return item.tooltip == null
        ? control
        : Tooltip(
            message: item.tooltip!, excludeFromSemantics: true, child: control);
  }
}
