import 'package:flutter/material.dart';
import '../../../core/dimens.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/compact_action_pill.dart';
import '../services/article_collections.dart';

class ArticleActions extends StatelessWidget {
  final String articleKey;
  final bool iconOnly;
  final bool favouriteFirst;

  const ArticleActions({
    super.key,
    required this.articleKey,
    this.iconOnly = false,
    this.favouriteFirst = false,
  });

  static double widthFor(BuildContext context, {required bool iconOnly}) =>
      AppDimens.xs +
      (iconOnly
          ? 72
          : CompactActionPill.widthFor(context, 'Read later', dense: true) +
              CompactActionPill.widthFor(context, 'Favourite', dense: true));

  @override
  Widget build(BuildContext context) {
    final c = ArticleCollections.instance;
    final t = context.tokens;
    return ListenableBuilder(
      listenable: c,
      builder: (context, _) {
        final s = c.state(articleKey);
        final later = CompactActionPill(
          semanticIdentifier: 'article_later_$articleKey',
          key: ValueKey('article_later_$articleKey'),
          label: 'Read later',
          icon: Icons.schedule_rounded,
          selected: s['later'] == true,
          selectedColor: t.accentText,
          iconOnly: iconOnly,
          dense: true,
          onTap: () => c.later(articleKey),
        );
        final favourite = CompactActionPill(
          semanticIdentifier: 'article_favourite_$articleKey',
          key: ValueKey('article_favourite_$articleKey'),
          label: 'Favourite',
          icon: s['favourite'] == true ? Icons.favorite : Icons.favorite_border,
          selected: s['favourite'] == true,
          selectedColor: t.favourite,
          iconOnly: iconOnly,
          dense: true,
          onTap: () => c.favourite(articleKey),
        );
        return Row(mainAxisSize: MainAxisSize.min, children: [
          if (favouriteFirst) favourite else later,
          const SizedBox(width: AppDimens.xs),
          if (favouriteFirst) later else favourite,
        ]);
      },
    );
  }
}
