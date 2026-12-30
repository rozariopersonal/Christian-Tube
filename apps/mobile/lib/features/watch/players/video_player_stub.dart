import 'package:flutter/material.dart';
import '../../../core/theme/app_tokens.dart';

void pausePlatformMainVideo() {}
void resumePlatformMainVideo() {}
void seekPlatformMainVideoTo(double seconds) {}

Widget buildPlatformVideoPlayer({
  required String videoId,
  double? startSeconds,
  bool autoPlay = true,
  ValueChanged<Duration>? onPositionChanged,
  ValueChanged<Duration>? onDurationChanged,
  ValueChanged<bool>? onPlaybackStateChanged,
  VoidCallback? onEnded,
  bool isFullScreen = false,
  VoidCallback? onToggleFullScreen,
  required Widget Function(BuildContext context, Widget player) builder,
}) {
  return Builder(
    builder: (context) => builder(
      context,
      Container(color: context.tokens.scrim),
    ),
  );
}
