import 'package:flutter/material.dart';
import 'package:mobile/core/dimens.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/engines/scripture/models/scripture_theme_state.dart';

/// A selectable type specimen. Only the preview uses the downloaded typeface.
class ReaderFontCard extends StatelessWidget {
  final ScriptureFontOption font;
  final String sample;
  final String? family;
  final bool selected;
  final bool ready;
  final bool loading;
  final bool failed;
  final VoidCallback onTap;

  const ReaderFontCard({
    super.key,
    required this.font,
    required this.sample,
    required this.family,
    required this.selected,
    required this.ready,
    required this.loading,
    required this.failed,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final text = Theme.of(context).textTheme;
    final radius = BorderRadius.circular(AppDimens.radiusLg);
    return Semantics(
      selected: selected,
      child: Material(
        color: selected
            ? Color.alphaBlend(
                tokens.accent.withValues(alpha: 0.10),
                tokens.surface,
              )
            : tokens.surface,
        shape: RoundedRectangleBorder(
          borderRadius: radius,
          side: BorderSide(
            color: selected ? tokens.accent : tokens.surfaceBorder,
            width: selected ? 2 : 1,
          ),
        ),
        child: InkWell(
          borderRadius: radius,
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(AppDimens.lg),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            font.name,
                            style: text.titleMedium?.copyWith(
                              color: selected
                                  ? tokens.accent
                                  : tokens.onSurface,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: AppDimens.xs),
                          Text(
                            failed
                                ? 'Could not load. Tap to retry.'
                                : font.subtitle,
                            style: text.bodyMedium?.copyWith(
                              color: tokens.onSurfaceMuted,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: AppDimens.sm),
                    SizedBox.square(
                      dimension: AppDimens.minTouchTarget,
                      child: Center(
                        child: loading
                            ? SizedBox.square(
                                dimension: 20,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: tokens.accent,
                                  semanticsLabel: 'Downloading ${font.name}',
                                ),
                              )
                            : Icon(
                                ready
                                    ? Icons.check_circle_rounded
                                    : Icons.download_rounded,
                                color: ready && !selected
                                    ? tokens.onSurfaceMuted
                                    : tokens.accent,
                                semanticLabel: ready
                                    ? 'Downloaded'
                                    : 'Download font',
                              ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: AppDimens.sm),
                Text(
                  sample,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: text.bodyLarge?.copyWith(
                    color: tokens.onSurface,
                    fontFamily: ready ? family : null,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
