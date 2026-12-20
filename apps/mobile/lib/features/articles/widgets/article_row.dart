import 'package:flutter/material.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/dimens.dart';
import '../models/wftw_index_entry.dart';
import '../services/article_collections.dart';
import 'article_actions.dart';
import 'article_progress_avatar.dart';

class ArticleRow extends StatelessWidget {
  final WftwIndexEntry entry;
  final VoidCallback onTap;
  final bool isBodyMatch;
  final bool compactGridPadding;
  const ArticleRow(
      {super.key,
      required this.entry,
      required this.onTap,
      this.isBodyMatch = false,
      this.compactGridPadding = false});

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final c = ArticleCollections.instance;
    final key = c.key(entry.lang, entry.id);
    return Semantics(
        identifier: 'article_card_${entry.lang}_${entry.id}',
        child: Padding(
          padding: compactGridPadding
              ? EdgeInsets.zero
              : const EdgeInsets.symmetric(
                  horizontal: AppDimens.lg, vertical: 6),
          child: Material(
            color: t.surface,
            shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(AppDimens.radiusLg),
                side: BorderSide(color: t.surfaceBorder)),
            child: InkWell(
              borderRadius: BorderRadius.circular(AppDimens.radiusLg),
              onTap: onTap,
              child: Padding(
                padding: const EdgeInsets.all(AppDimens.md),
                child: ListenableBuilder(
                    listenable: c,
                    builder: (context, _) {
                      final p = ((c.state(key)['progress'] as Map?)?['percent']
                                  as num? ??
                              0)
                          .toDouble();
                      return Row(
                          crossAxisAlignment: CrossAxisAlignment.center,
                          children: [
                            ArticleProgressAvatar(progress: p / 100, size: 38),
                            const SizedBox(width: AppDimens.sm),
                            Expanded(
                                child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                  Text(entry.title,
                                      maxLines: compactGridPadding ? 3 : null,
                                      overflow: compactGridPadding
                                          ? TextOverflow.ellipsis
                                          : null,
                                      style: Theme.of(context)
                                          .textTheme
                                          .bodyMedium
                                          ?.copyWith(
                                              fontWeight: FontWeight.w600,
                                              color: t.onSurface)),
                                  LayoutBuilder(
                                      builder: (context, constraints) {
                                    final date = formatWftwDate(entry.date);
                                    final style = Theme.of(context)
                                        .textTheme
                                        .bodySmall
                                        ?.copyWith(color: t.onSurfaceMuted);
                                    final measure = TextPainter(
                                      text: TextSpan(text: date, style: style),
                                      textDirection: Directionality.of(context),
                                      textScaler:
                                          MediaQuery.textScalerOf(context),
                                    )..layout();
                                    final iconOnly = measure.width +
                                            AppDimens.xs +
                                            ArticleActions.widthFor(context,
                                                iconOnly: false) >
                                        constraints.maxWidth;
                                    measure.dispose();
                                    return Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Row(children: [
                                          Flexible(
                                              child: Text(date, style: style)),
                                          const SizedBox(width: AppDimens.xs),
                                          ArticleActions(
                                              articleKey: key,
                                              iconOnly: iconOnly),
                                        ]),
                                        if (isBodyMatch)
                                          Text('Content match',
                                              style: style?.copyWith(
                                                  color: t.accentText)),
                                      ],
                                    );
                                  }),
                                ])),
                          ]);
                    }),
              ),
            ),
          ),
        ));
  }
}
