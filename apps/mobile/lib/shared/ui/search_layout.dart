import 'dart:math' as math;

import 'package:flutter/material.dart';

/// Keeps a search field and its controls in place while they move from the
/// middle of the viewport to the top. Use inside a bounded, keyboard-resizing
/// body (for example, a Scaffold body or Expanded).
///
/// The caller owns the field's controller and focus node, and any body scroll
/// controller. Use the same field widget/key in both states. In particular,
/// use [docked] for an accepted query, not each edit to the text field.
/// Supply a scrollable [body] when its idle or results content can overflow.
class SearchLayout extends StatelessWidget {
  const SearchLayout({
    super.key,
    required this.docked,
    required this.field,
    this.controls,
    this.body,
    this.keyboardVisible = false,
    this.maxWidth = 720,
    this.padding = const EdgeInsets.fromLTRB(16, 12, 16, 12),
    this.duration = const Duration(milliseconds: 240),
  }) : assert(maxWidth > 0);

  final bool docked;
  final Widget field;
  final Widget? controls;
  final Widget? body;

  /// Pass the resize-triggering inset state from above the host Scaffold,
  /// which may remove its bottom view inset before building the body.
  final bool keyboardVisible;
  final double maxWidth;
  final EdgeInsetsGeometry padding;
  final Duration duration;

  @override
  Widget build(BuildContext context) {
    // A resizing Scaffold already removes the keyboard height. Dock rather
    // than subtracting those insets a second time.
    final keyboardOpen =
        keyboardVisible || MediaQuery.viewInsetsOf(context).bottom > 0;
    final instant = keyboardOpen || MediaQuery.disableAnimationsOf(context);
    final target = docked || keyboardOpen ? 1.0 : 0.0;

    return Padding(
      padding: padding,
      child: TweenAnimationBuilder<double>(
        tween: Tween<double>(begin: target, end: target),
        duration: instant ? Duration.zero : duration,
        curve: Curves.easeInOutCubic,
        builder: (context, progress, _) {
          return CustomMultiChildLayout(
            delegate: _SearchLayoutDelegate(
              dockProgress: instant ? target : progress,
              maxWidth: maxWidth,
            ),
            children: [
              LayoutId(
                id: _SearchSlot.header,
                child: SingleChildScrollView(
                  primary: false,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      field,
                      if (controls != null) ...[
                        const SizedBox(height: 8),
                        controls!,
                      ],
                    ],
                  ),
                ),
              ),
              if (body != null) LayoutId(id: _SearchSlot.body, child: body!),
            ],
          );
        },
      ),
    );
  }
}

enum _SearchSlot { header, body }

class _SearchLayoutDelegate extends MultiChildLayoutDelegate {
  _SearchLayoutDelegate({
    required this.dockProgress,
    required this.maxWidth,
  });

  final double dockProgress;
  final double maxWidth;

  @override
  void performLayout(Size size) {
    final width = math.min(size.width, maxWidth);
    final left = (size.width - width) / 2;
    final hasBody = hasChild(_SearchSlot.body);
    final minBody = hasBody ? math.min(144.0, size.height * .35) : 0.0;
    final maxHeader = size.height - minBody;
    final header = layoutChild(
      _SearchSlot.header,
      BoxConstraints(minWidth: width, maxWidth: width, maxHeight: maxHeader),
    );
    // Keep the whole header together at the center unless doing so would
    // squeeze the history or results below their minimum usable height.
    final centeredTop = math.min(
      (size.height - header.height) / 2,
      maxHeader - header.height,
    );
    final top = centeredTop * (1 - dockProgress);
    positionChild(_SearchSlot.header, Offset(left, top));

    if (hasBody) {
      final roomBelow = size.height - top - header.height;
      final gap = math.min(8.0, math.max(0.0, roomBelow - minBody));
      final bodyTop = top + header.height + gap;
      layoutChild(
        _SearchSlot.body,
        BoxConstraints.tightFor(
          width: width,
          height: math.max(0.0, size.height - bodyTop),
        ),
      );
      positionChild(_SearchSlot.body, Offset(left, bodyTop));
    }
  }

  @override
  bool shouldRelayout(covariant _SearchLayoutDelegate oldDelegate) =>
      oldDelegate.dockProgress != dockProgress ||
      oldDelegate.maxWidth != maxWidth;
}
