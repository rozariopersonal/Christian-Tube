import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../shared/ui/compact_action_pill.dart';
import 'article_actions.dart';
import 'article_progress_avatar.dart';

class ArticleReaderActions extends StatelessWidget {
  const ArticleReaderActions({
    super.key,
    required this.articleKey,
    required this.progress,
    required this.onAsk,
  });

  final String articleKey;
  final double progress;
  final VoidCallback onAsk;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
        builder: (context, constraints) {
          const avatarSize = 32.0;
          const gap = AppDimens.xs;
          final askWidth =
              CompactActionPill.widthFor(context, 'Ask AI', dense: true);
          final fullWidth = avatarSize +
              gap * 2 +
              ArticleActions.widthFor(context, iconOnly: false) +
              askWidth;
          final iconActions = fullWidth > constraints.maxWidth;
          final iconAsk = avatarSize +
                  gap * 2 +
                  ArticleActions.widthFor(context, iconOnly: iconActions) +
                  askWidth >
              constraints.maxWidth;
          return Row(mainAxisSize: MainAxisSize.min, children: [
            ArticleProgressAvatar(
                progress: progress, size: avatarSize, showZero: true),
            const SizedBox(width: gap),
            ArticleActions(
                articleKey: articleKey,
                favouriteFirst: true,
                iconOnly: iconActions),
            const SizedBox(width: gap),
            CompactActionPill(
              label: 'Ask AI',
              icon: Icons.auto_awesome,
              accent: true,
              dense: true,
              iconOnly: iconAsk,
              onTap: onAsk,
            ),
          ]);
        },
      );
}
