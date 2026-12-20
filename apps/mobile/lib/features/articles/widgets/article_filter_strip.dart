import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/app_choice_chip.dart';
import '../controllers/article_browser_controller.dart';

class ArticleFilterStrip extends StatelessWidget {
  const ArticleFilterStrip({super.key, required this.controller});

  final ArticleBrowserController controller;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return LayoutBuilder(builder: (context, constraints) {
      return SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: ConstrainedBox(
          constraints: BoxConstraints(minWidth: constraints.maxWidth),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppDimens.lg),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                for (final label in ['Read later', 'In progress', 'Completed'])
                  AppChoiceChip(
                    label: label,
                    selected: controller.collectionFilter == label,
                    selectionColor: t.accent,
                    showCheckmark: false,
                    onSelected: (_) => controller.setCollectionFilter(label),
                  ),
              ],
            ),
          ),
        ),
      );
    });
  }
}
