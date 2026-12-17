import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../core/theme/app_tokens.dart';
import '../../audio/models/audio_track.dart';

/// Action pill row rendered below the video player & channel header.
class VideoActionBar extends StatelessWidget {
  final bool isFavourite;
  final VoidCallback onToggleFavourite;
  final AudioTrack? matchedAudioTrack;
  final VoidCallback? onListenAudio;
  final VoidCallback? onClip;
  final VoidCallback? onNote;
  final bool hasNote;
  final VoidCallback onShare;
  final VoidCallback? onAskAi;
  final VoidCallback? onRead;
  final String shareLabel;
  final VoidCallback onSave;
  final bool isSaved;
  final VoidCallback? onOpenYouTube;

  const VideoActionBar({
    super.key,
    required this.isFavourite,
    required this.onToggleFavourite,
    this.matchedAudioTrack,
    this.onListenAudio,
    this.onClip,
    this.onNote,
    this.hasNote = false,
    required this.onShare,
    this.onAskAi,
    this.onRead,
    this.shareLabel = 'Share',
    required this.onSave,
    this.isSaved = false,
    this.onOpenYouTube,
  });

  @override
  Widget build(BuildContext context) {
    return Wrap(
      alignment: WrapAlignment.center,
      spacing: 6,
      runSpacing: 8,
      children: [
        if (onRead != null)
          _ActionPill(
            icon: Icons.auto_awesome,
            label: 'Read',
            highlighted: true,
            onTap: onRead!,
          ),
        if (onAskAi != null)
          _ActionPill(
            icon: Icons.auto_awesome,
            label: 'Ask AI',
            highlighted: true,
            onTap: onAskAi!,
          ),
        if (matchedAudioTrack != null && onListenAudio != null)
          _ActionPill(
            icon: Icons.headphones,
            label: 'Listen',
            highlighted: true,
            onTap: onListenAudio!,
          ),
        _HeartFavouritePill(
          isFavourite: isFavourite,
          onTap: onToggleFavourite,
        ),
        _ActionPill(
          icon: Icons.share_outlined,
          label: shareLabel,
          onTap: onShare,
        ),
        _ActionPill(
          icon: isSaved ? Icons.bookmark_rounded : Icons.bookmark_add_outlined,
          label: isSaved ? 'Saved' : 'Save',
          highlighted: isSaved,
          onTap: onSave,
        ),
        if (onNote != null)
          _ActionPill(
            icon: hasNote
                ? Icons.sticky_note_2_rounded
                : Icons.sticky_note_2_outlined,
            label: hasNote ? 'Note ✓' : 'Note',
            onTap: onNote!,
          ),
      ],
    );
  }
}

class _HeartFavouritePill extends StatelessWidget {
  final bool isFavourite;
  final VoidCallback onTap;

  const _HeartFavouritePill({
    required this.isFavourite,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final labelStyle = Theme.of(context).textTheme.labelLarge?.copyWith(
          fontSize: 13,
          fontWeight: FontWeight.w600,
          color: isFavourite ? tokens.favourite : tokens.onSurface,
        );

    return Semantics(
      button: true,
      toggled: isFavourite,
      label: isFavourite ? 'Favourite, tap to remove' : 'Favourite',
      child: Tooltip(
        message: 'Favourite',
        child: Material(
          color: isFavourite
              ? tokens.favourite.withValues(alpha: 0.14)
              : tokens.surfaceVariant,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(20),
            side: isFavourite
                ? BorderSide(color: tokens.favourite.withValues(alpha: 0.5))
                : BorderSide.none,
          ),
          child: InkWell(
            borderRadius: BorderRadius.circular(20),
            onTap: () {
              HapticFeedback.lightImpact();
              onTap();
            },
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 36),
              child: Padding(
                padding:
                    const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    AnimatedScale(
                      scale: isFavourite ? 1.12 : 1.0,
                      duration: const Duration(milliseconds: 180),
                      curve: Curves.easeOutBack,
                      child: Icon(
                        isFavourite
                            ? Icons.favorite_rounded
                            : Icons.favorite_border_rounded,
                        size: 16,
                        color: isFavourite ? tokens.favourite : tokens.onSurface,
                      ),
                    ),
                    const SizedBox(width: 5),
                    Text(
                      'Favourite',
                      style: labelStyle,
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _ActionPill extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool highlighted;
  final VoidCallback onTap;

  const _ActionPill({
    required this.icon,
    required this.label,
    this.highlighted = false,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final fg = highlighted ? context.accent : tokens.onSurface;
    final labelStyle = Theme.of(context).textTheme.labelLarge?.copyWith(
          fontSize: 13,
          fontWeight: FontWeight.w600,
          color: fg,
        );

    return Material(
      color: highlighted
          ? context.accent.withValues(alpha: 0.14)
          : tokens.surfaceVariant,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: highlighted
            ? BorderSide(color: context.accent.withValues(alpha: 0.5))
            : BorderSide.none,
      ),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(20),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 36),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(icon, size: 16, color: fg),
                const SizedBox(width: 5),
                Text(label, style: labelStyle),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
