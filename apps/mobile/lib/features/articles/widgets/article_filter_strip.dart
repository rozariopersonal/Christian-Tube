import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/compact_action_pill.dart';
import '../controllers/article_browser_controller.dart';

class ArticleFilterStrip extends StatelessWidget {
  const ArticleFilterStrip({super.key, required this.controller});

  final ArticleBrowserController controller;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return LayoutBuilder(builder: (context, constraints) {
      final labels = ['Read later', 'In progress', 'Completed', 'Favourites'];
      final textWidths =
          labels.map((label) => CompactActionPill.textWidth(context, label));
      final withoutIcon = textWidths.fold<double>(
              0, (sum, width) => sum + (width + 8 < 36 ? 36 : width + 8)) +
          AppDimens.xs * 3;
      final showIcon =
          withoutIcon + 20 + AppDimens.lg * 2 <= constraints.maxWidth;
      return SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: AppDimens.lg),
        child: Row(children: [
          for (final label in ['Read later', 'In progress', 'Completed']) ...[
            CompactActionPill(
              label: label,
              selected: controller.collectionFilter == label,
              selectedColor: t.accent,
              filled: true,
              dense: true,
              onTap: () => controller.setCollectionFilter(label),
            ),
            const SizedBox(width: AppDimens.xs),
          ],
          CompactActionPill(
            label: 'Favourites',
            icon: showIcon
                ? (controller.favouritesOnly
                    ? Icons.favorite
                    : Icons.favorite_border)
                : null,
            selected: controller.favouritesOnly,
            selectedColor: t.favourite,
            dense: true,
            onTap: controller.toggleFavourites,
          ),
        ]),
      );
    });
  }
}
