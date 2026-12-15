import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../core/models/short.dart';
import '../../../core/services/user_sync_service.dart';
import '../../../core/theme/app_tokens.dart';

class ShortActionBar extends StatelessWidget {
  final Short short;
  final VoidCallback onShare;
  final VoidCallback? onNote;
  final bool hasNote;
  final bool enableFavourite;

  const ShortActionBar({
    super.key,
    required this.short,
    required this.onShare,
    this.onNote,
    this.hasNote = false,
    this.enableFavourite = true,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (enableFavourite) ...[
          _buildFavouriteButton(context),
          const SizedBox(height: 14),
        ],
        if (onNote != null) ...[
          _buildNoteButton(context),
          const SizedBox(height: 14),
        ],
        _buildShareButton(context),
      ],
    );
  }

  Widget _buildNoteButton(BuildContext context) {
    final tokens = context.tokens;
    final Color fg = hasNote ? context.accent : tokens.onScrim;
    return GestureDetector(
      onTap: onNote,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            padding: const EdgeInsets.all(11),
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: hasNote
                  ? context.accent.withValues(alpha: 0.28)
                  : tokens.scrim.withValues(alpha: 0.45),
              border: Border.all(
                color: hasNote
                    ? context.accent
                    : tokens.onScrim.withValues(alpha: 0.20),
                width: 1.0,
              ),
            ),
            child: Icon(
              hasNote
                  ? Icons.sticky_note_2_rounded
                  : Icons.sticky_note_2_outlined,
              color: fg,
              size: 22,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            hasNote ? 'Note ✓' : 'Note',
            style: TextStyle(
              color: fg,
              fontWeight: FontWeight.w600,
              fontSize: 12,
              shadows: [
                Shadow(color: tokens.scrim.withValues(alpha: 0.7), blurRadius: 6),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildFavouriteButton(BuildContext context) {
    final tokens = context.tokens;
    return AnimatedBuilder(
      animation: UserSyncService.instance,
      builder: (context, _) {
        final isFavourite = UserSyncService.instance.isFavourite(
          UserSyncService.favouriteShortType,
          short.id,
        );
        final Color fg = isFavourite ? tokens.favourite : tokens.onScrim;
        return Semantics(
          button: true,
          toggled: isFavourite,
          label: isFavourite ? 'Favourite, tap to remove' : 'Favourite',
          child: GestureDetector(
            onTap: () async {
              HapticFeedback.lightImpact();
              final messenger = ScaffoldMessenger.of(context);
              if (UserSyncService.instance.activeUserId == null) {
                messenger.showSnackBar(
                  const SnackBar(
                    content: Text('Sign in to save favourite Shorts'),
                    duration: Duration(seconds: 2),
                    behavior: SnackBarBehavior.floating,
                  ),
                );
                return;
              }
              final nextFavourite = !isFavourite;
              await UserSyncService.instance.setFavourite(
                itemType: UserSyncService.favouriteShortType,
                itemId: short.id,
                favourite: nextFavourite,
              );
              messenger.hideCurrentSnackBar();
              messenger.showSnackBar(
                SnackBar(
                  content: Text(
                    nextFavourite
                        ? 'Saved to Favourites'
                        : 'Removed from Favourites',
                  ),
                  duration: const Duration(seconds: 2),
                  behavior: SnackBarBehavior.floating,
                ),
              );
            },
            child: ConstrainedBox(
              constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  AnimatedScale(
                    scale: isFavourite ? 1.12 : 1.0,
                    duration: const Duration(milliseconds: 180),
                    curve: Curves.easeOutBack,
                    child: Container(
                      padding: const EdgeInsets.all(11),
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: isFavourite
                            ? tokens.favourite.withValues(alpha: 0.28)
                            : tokens.scrim.withValues(alpha: 0.45),
                        border: Border.all(
                          color: isFavourite
                              ? tokens.favourite
                              : tokens.onScrim.withValues(alpha: 0.20),
                          width: 1.0,
                        ),
                      ),
                      child: Icon(
                        isFavourite
                            ? Icons.favorite_rounded
                            : Icons.favorite_border_rounded,
                        color: fg,
                        size: 22,
                      ),
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Favourite',
                    style: TextStyle(
                      color: fg,
                      fontWeight: FontWeight.w600,
                      fontSize: 12,
                      shadows: [
                        Shadow(
                            color: tokens.scrim.withValues(alpha: 0.7),
                            blurRadius: 6),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _buildShareButton(BuildContext context) {
    final tokens = context.tokens;
    return GestureDetector(
      onTap: onShare,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            padding: const EdgeInsets.all(11),
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: tokens.scrim.withValues(alpha: 0.45),
              border: Border.all(
                color: tokens.onScrim.withValues(alpha: 0.20),
                width: 1.0,
              ),
            ),
            child: Icon(
              Icons.share_rounded,
              color: tokens.onScrim,
              size: 22,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            'Share',
            style: TextStyle(
              color: tokens.onScrim,
              fontWeight: FontWeight.w600,
              fontSize: 12,
              shadows: [
                Shadow(color: tokens.scrim.withValues(alpha: 0.7), blurRadius: 6),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
