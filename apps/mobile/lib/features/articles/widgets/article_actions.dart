import 'package:flutter/material.dart';
import '../../../shared/ui/app_choice_chip.dart';
import '../../../core/theme/app_tokens.dart';
import '../services/article_collections.dart';

class ArticleActions extends StatelessWidget {
  final String articleKey;
  const ArticleActions({super.key, required this.articleKey});

  @override
  Widget build(BuildContext context) {
    final c = ArticleCollections.instance;
    final t = context.tokens;
    return ListenableBuilder(
        listenable: c,
        builder: (context, _) {
          final s = c.state(articleKey);
          return Wrap(
              spacing: 6,
              runSpacing: 4,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Semantics(
                    identifier: 'article_later_$articleKey',
                    child: AppChoiceChip(
                        label: 'Read later',
                        selected: s['later'] == true,
                        avatar: Icon(Icons.schedule_rounded,
                            size: 16,
                            color: s['later'] == true
                                ? t.accent
                                : t.onSurfaceMuted),
                        selectionColor: t.accent,
                        showCheckmark: false,
                        onSelected: (_) => c.later(articleKey))),
                Semantics(
                    identifier: 'article_favourite_$articleKey',
                    child: AppChoiceChip(
                        label: 'Favourite',
                        selected: s['favourite'] == true,
                        avatar: Icon(
                            s['favourite'] == true
                                ? Icons.favorite
                                : Icons.favorite_border,
                            size: 16,
                            color: s['favourite'] == true
                                ? t.favourite
                                : t.onSurfaceMuted),
                        selectionColor: t.favourite,
                        showCheckmark: false,
                        onSelected: (_) => c.favourite(articleKey))),
              ]);
        });
  }
}
