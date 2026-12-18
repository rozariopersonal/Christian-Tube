import 'dart:math' as math;

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../../core/models/video.dart';
import '../../../core/theme/app_tokens.dart';

class ProfileWatchHistoryCarousel extends StatelessWidget {
  final List<Video> videos;
  final ValueChanged<Video> onOpen;
  const ProfileWatchHistoryCarousel({
    super.key,
    required this.videos,
    required this.onOpen,
  });

  double _textHeight(
      BuildContext context, String text, TextStyle style, int lines) {
    final painter = TextPainter(
      text: TextSpan(
          text: text, style: DefaultTextStyle.of(context).style.merge(style)),
      textDirection: Directionality.of(context),
      textScaler: MediaQuery.textScalerOf(context),
      maxLines: lines,
      ellipsis: '…',
    )..layout(maxWidth: 140);
    final height = painter.height;
    painter.dispose();
    return height;
  }

  @override
  Widget build(BuildContext context) {
    final visible = videos.take(8).toList(growable: false);
    const titleStyle =
        TextStyle(fontSize: 13, fontWeight: FontWeight.w600, height: 1.2);
    final channelStyle =
        TextStyle(fontSize: 13, color: context.tokens.onSurfaceMuted);
    var height = 150.0;
    for (final video in visible) {
      height = math.max(
          height,
          140 * 9 / 16 +
              6 +
              _textHeight(context, video.title, titleStyle, 2) +
              _textHeight(context, video.channelTitle, channelStyle, 1) +
              2);
    }
    return SizedBox(
      height: height,
      child: ListView.builder(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        itemCount: visible.length,
        itemBuilder: (context, index) => _item(context, visible[index]),
      ),
    );
  }

  Widget _item(BuildContext context, Video video) {
    return Container(
      width: 140,
      margin: const EdgeInsets.only(right: 12),
      child: InkWell(
        onTap: () {
          onOpen(video);
        },
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Stack(
              children: [
                ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: AspectRatio(
                    aspectRatio: 16 / 9,
                    child: CachedNetworkImage(
                      imageUrl: video.thumbnailUrl,
                      fit: BoxFit.cover,
                      errorWidget: (_, __, ___) =>
                          Container(color: context.tokens.surfaceVariant),
                    ),
                  ),
                ),
                if (video.duration != null && video.duration!.isNotEmpty)
                  Positioned(
                    right: 4,
                    bottom: 4,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 4, vertical: 1),
                      decoration: BoxDecoration(
                        color: context.tokens.scrim,
                        borderRadius: BorderRadius.circular(4),
                      ),
                      child: Text(
                        video.duration!,
                        style: TextStyle(
                            color: context.tokens.onScrim,
                            fontSize: 11,
                            fontWeight: FontWeight.bold),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              video.title,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                  fontSize: 13, fontWeight: FontWeight.w600, height: 1.2),
            ),
            Text(
              video.channelTitle,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style:
                  TextStyle(fontSize: 13, color: context.tokens.onSurfaceMuted),
            ),
          ],
        ),
      ),
    );
  }
}
