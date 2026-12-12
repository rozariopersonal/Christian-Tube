import 'package:flutter/material.dart';
import 'package:youtube_player_flutter/youtube_player_flutter.dart';

import '../../../core/theme/app_tokens.dart';
import '../models/sermon_rag_models.dart';

class SermonMomentPlayer extends StatefulWidget {
  final SermonMoment moment;
  const SermonMomentPlayer({super.key, required this.moment});

  @override
  State<SermonMomentPlayer> createState() => _SermonMomentPlayerState();
}

class _SermonMomentPlayerState extends State<SermonMomentPlayer> {
  late YoutubePlayerController _controller;

  @override
  void initState() {
    super.initState();
    _createController();
  }

  void _createController() {
    _controller = YoutubePlayerController(
      initialVideoId: widget.moment.videoId,
      flags: YoutubePlayerFlags(
          autoPlay: true, startAt: widget.moment.startSeconds),
    );
  }

  @override
  void didUpdateWidget(covariant SermonMomentPlayer oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.moment.videoId != widget.moment.videoId ||
        oldWidget.moment.startSeconds != widget.moment.startSeconds) {
      _controller.pause();
      _controller.dispose();
      _createController();
      setState(() {});
    }
  }

  @override
  void dispose() {
    _controller.pause();
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return Container(
      margin: const EdgeInsets.only(top: 10),
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      clipBehavior: Clip.antiAlias,
      child: YoutubePlayer(
        controller: _controller,
        showVideoProgressIndicator: true,
        progressIndicatorColor: context.accent,
      ),
    );
  }
}

