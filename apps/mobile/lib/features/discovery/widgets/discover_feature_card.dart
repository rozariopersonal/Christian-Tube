import 'package:flutter/material.dart';
import '../../../core/theme/app_tokens.dart';
import '../models/feature_recommendation.dart';

/// Dismissible feature discovery card rendered on the feed and profile surfaces.
///
/// Colors are resolved exclusively through [context.tokens] and
/// [Theme.of(context).colorScheme] for full light, dark, AMOLED, and accent
/// theme support.
class DiscoverFeatureCard extends StatelessWidget {
  final FeatureRecommendation? recommendation;
  final bool dismissed;
  final VoidCallback onAccept;
  final VoidCallback onDismiss;

  const DiscoverFeatureCard({
    super.key,
    required this.recommendation,
    this.dismissed = false,
    required this.onAccept,
    required this.onDismiss,
  });

  static IconData iconForName(String iconName) {
    switch (iconName) {
      case 'auto_awesome':
        return Icons.auto_awesome;
      case 'headphones':
        return Icons.headphones;
      case 'menu_book':
        return Icons.menu_book;
      case 'auto_stories':
        return Icons.auto_stories;
      case 'playlist_play':
        return Icons.playlist_play;
      case 'library_books':
        return Icons.library_books;
      case 'article':
        return Icons.article;
      case 'music_note':
        return Icons.music_note;
      case 'format_quote':
        return Icons.format_quote;
      case 'bolt':
        return Icons.bolt;
      case 'search':
        return Icons.search;
      case 'manage_search':
        return Icons.manage_search;
      case 'event_note':
        return Icons.event_note;
      case 'subscriptions':
        return Icons.subscriptions;
      case 'download_for_offline':
        return Icons.download_for_offline;
      case 'bookmark':
        return Icons.bookmark;
      case 'history':
        return Icons.history;
      case 'tune':
        return Icons.tune;
      case 'play_circle_outline':
        return Icons.play_circle_outline;
      case 'smart_display':
        return Icons.smart_display;
      case 'dark_mode':
        return Icons.dark_mode_outlined;
      case 'home':
        return Icons.home_outlined;
      case 'text_fields':
        return Icons.text_fields_rounded;
      case 'explore':
      default:
        return Icons.explore;
    }
  }

  static String badgeLabelForReason(String triggerReason) {
    switch (triggerReason) {
      case 'hidden_gem':
        return 'Hidden Gem';
      case 'contextual_search':
        return 'Based on your searches';
      case 'contextual_video':
        return 'Based on what you watch';
      case 'contextual_bible':
        return 'For your Bible study';
      case 'contextual_setting':
        return 'Smart Setting Tip';
      case 'curated_starter':
      default:
        return 'Picked for you';
    }
  }

  @override
  Widget build(BuildContext context) {
    final rec = recommendation;
    if (rec == null || dismissed) {
      return const SizedBox.shrink();
    }

    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final iconData = iconForName(rec.iconName);
    final badgeLabel = badgeLabelForReason(rec.triggerReason);

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Wrap(
                  spacing: 10,
                  runSpacing: 8,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: tokens.accent.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Icon(
                        iconData,
                        size: 20,
                        color: tokens.accentText,
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: colorScheme.primaryContainer,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        badgeLabel,
                        style: textTheme.labelMedium?.copyWith(
                          color: colorScheme.onPrimaryContainer,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              IconButton(
                icon: Icon(
                  Icons.close,
                  size: 20,
                  color: tokens.onSurfaceMuted,
                ),
                tooltip: 'Dismiss',
                visualDensity: VisualDensity.compact,
                onPressed: onDismiss,
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            rec.title,
            style: textTheme.titleMedium?.copyWith(
              color: tokens.onSurface,
              fontWeight: FontWeight.w700,
            ),
          ),
          if (rec.subtitle.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(
              rec.subtitle,
              style: textTheme.bodyMedium?.copyWith(
                color: tokens.onSurfaceMuted,
              ),
            ),
          ],
          const SizedBox(height: 12),
          FilledButton(
            onPressed: onAccept,
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Flexible(
                  child: Text(
                    rec.ctaLabel,
                    overflow: TextOverflow.ellipsis,
                    maxLines: 1,
                  ),
                ),
                const SizedBox(width: 6),
                const Icon(Icons.arrow_forward_rounded, size: 16),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
