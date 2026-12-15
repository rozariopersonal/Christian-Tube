import 'dart:async';

import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/theme/app_tokens.dart';
import '../controllers/help_tour_controller.dart';
import '../l10n/help_strings.dart';
import '../l10n/help_strings_resolver.dart';
import '../models/tour_models.dart';

/// Dismissible one-time contextual tip banner (Layer 2).
///
/// Renders only when [HelpTourController.isTipVisible] returns `true` for
/// [tipId], and permanently dismisses via [HelpTourController.dismissTip].
class ContextualTipBanner extends StatelessWidget {
  final ContextualTipId tipId;
  final VoidCallback? onPrimaryCta;
  final HelpTourController? controller;
  final EdgeInsetsGeometry? margin;

  const ContextualTipBanner({
    super.key,
    required this.tipId,
    this.onPrimaryCta,
    this.controller,
    this.margin,
  });

  TipCopy _copyFor(HelpStrings strings, ContextualTipId id) {
    switch (id) {
      case ContextualTipId.bibleReader:
        return strings.bibleTip;
      case ContextualTipId.bookReader:
        return strings.bookReaderTip;
      case ContextualTipId.downloads:
        return strings.downloadsTip;
    }
  }

  @override
  Widget build(BuildContext context) {
    final ctrl = controller ?? HelpTourController.instance;

    return ListenableBuilder(
      listenable: ctrl,
      builder: (BuildContext context, Widget? child) {
        if (!ctrl.isTipVisible(tipId)) {
          return const SizedBox.shrink();
        }

        final tokens = context.tokens;
        final accent = context.accent;
        final theme = Theme.of(context);
        final textTheme = theme.textTheme;
        final colorScheme = theme.colorScheme;
        final strings = HelpStringsResolver.of(
          context,
          overrideLangCode: ctrl.state.langOverride,
        );
        final copy = _copyFor(strings, tipId);

        void dismiss() {
          unawaited(ctrl.dismissTip(tipId));
        }

        return Container(
          margin: margin,
          padding: const EdgeInsets.all(AppDimens.md),
          decoration: BoxDecoration(
            color: accent.withValues(alpha: 0.10),
            border: Border.all(color: accent.withValues(alpha: 0.30)),
            borderRadius: BorderRadius.circular(AppDimens.radiusLg),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Container(
                width: 28,
                height: 28,
                decoration: BoxDecoration(
                  color: accent,
                  borderRadius: BorderRadius.circular(AppDimens.radiusSm),
                ),
                alignment: Alignment.center,
                child: Icon(
                  Icons.lightbulb_outline_rounded,
                  size: 16,
                  color: colorScheme.onPrimary,
                ),
              ),
              const SizedBox(width: AppDimens.md),
              Expanded(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      copy.title,
                      style: textTheme.titleSmall?.copyWith(
                        color: tokens.onSurface,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: AppDimens.xs),
                    Text(
                      copy.body,
                      style: textTheme.bodySmall?.copyWith(
                        color: tokens.onSurfaceMuted,
                        height: 1.4,
                      ),
                    ),
                    const SizedBox(height: AppDimens.sm),
                    Wrap(
                      spacing: AppDimens.sm,
                      runSpacing: AppDimens.xs,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: <Widget>[
                        if (copy.ctaLabel != null && onPrimaryCta != null)
                          FilledButton(
                            onPressed: onPrimaryCta,
                            style: FilledButton.styleFrom(
                              backgroundColor: accent,
                              foregroundColor: colorScheme.onPrimary,
                              padding: const EdgeInsets.symmetric(
                                horizontal: AppDimens.md,
                                vertical: AppDimens.xs,
                              ),
                              minimumSize: const Size(0, 36),
                              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                            ),
                            child: Text(copy.ctaLabel!),
                          ),
                        TextButton(
                          onPressed: dismiss,
                          style: TextButton.styleFrom(
                            foregroundColor: tokens.onSurfaceMuted,
                            padding: const EdgeInsets.symmetric(
                              horizontal: AppDimens.sm,
                              vertical: AppDimens.xs,
                            ),
                            minimumSize: const Size(0, 36),
                            tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                          ),
                          child: Text(strings.gotItLabel),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              IconButton(
                onPressed: dismiss,
                icon: Icon(
                  Icons.close_rounded,
                  size: 18,
                  color: tokens.onSurfaceMuted,
                ),
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                visualDensity: VisualDensity.compact,
                tooltip: strings.gotItLabel,
              ),
            ],
          ),
        );
      },
    );
  }
}
