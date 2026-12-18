import 'package:flutter/material.dart';

/// Common text bounds without forcing list and grid cards into one layout.
class MediaCardTitle extends StatelessWidget {
  final String title;
  final TextStyle? style;

  const MediaCardTitle(this.title, {super.key, this.style});

  @override
  Widget build(BuildContext context) =>
      Text(title, style: style, maxLines: 2, overflow: TextOverflow.ellipsis);
}
