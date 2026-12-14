import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:share_plus/share_plus.dart';

import '../../../core/models/short.dart';
import '../../../core/models/local_short_item.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/utils/formatters.dart';
import '../../../core/config/app_config.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/link/deep_link_service.dart';
import '../../../shared/ui/channel_avatar.dart';
import 'shorts_orchestrator_service.dart';

class ShortsDialogService {
  static void confirmDeleteCreation(
    BuildContext context,
    LocalShortItem item,
    ShortsOrchestratorService orchestrator,
  ) {
    HapticFeedback.mediumImpact();
    final isSubmitted = item.status == ShortCreationStatus.submitted;
    final titleText = isSubmitted ? 'Cancel Request' : 'Remove Contribution';
    final bodyText = isSubmitted
        ? 'Are you sure you want to cancel the request for "${item.title}"?'
        : 'Are you sure you want to remove "${item.title}" from your contributions?';
    final dismissLabel = isSubmitted ? 'Keep' : 'Cancel';
    final confirmLabel = isSubmitted ? 'Cancel Request' : 'Remove';

    showDialog(
      context: context,
      builder: (ctx) {
        final colorScheme = Theme.of(ctx).colorScheme;
        return AlertDialog(
          backgroundColor: ctx.tokens.surface,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
          title: Row(
            children: [
              Icon(
                isSubmitted ? Icons.cancel_outlined : Icons.delete_outline,
                color: colorScheme.error,
                size: 24,
              ),
              const SizedBox(width: 8),
              Flexible(
                child: Text(
                  titleText,
                  style: TextStyle(
                    color: ctx.tokens.onSurface,
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
            ],
          ),
          content: Text(
            bodyText,
            style: TextStyle(color: ctx.tokens.onSurfaceMuted, fontSize: 14),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: Text(
                dismissLabel,
                style: TextStyle(color: ctx.tokens.onSurfaceMuted),
              ),
            ),
            ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: colorScheme.error,
                foregroundColor: colorScheme.onError,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(8),
                ),
              ),
              onPressed: () {
                Navigator.of(ctx).pop();
                orchestrator.deleteShort(item.id);
                if (context.mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: Text(
                        isSubmitted
                            ? 'Cancelled "${item.title}"'
                            : 'Removed "${item.title}"',
                        style: TextStyle(color: context.tokens.onSurface),
                      ),
                      backgroundColor: context.tokens.surface,
                      duration: const Duration(seconds: 2),
                    ),
                  );
                }
              },
              child: Text(
                confirmLabel,
                style: const TextStyle(fontWeight: FontWeight.bold),
              ),
            ),
          ],
        );
      },
    );
  }

  static void showContributionDetailsSheet(
    BuildContext context,
    LocalShortItem item,
    ShortsOrchestratorService orchestrator,
  ) {
    HapticFeedback.lightImpact();
    final isSubmitted = item.status == ShortCreationStatus.submitted;
    final isFailed = item.status == ShortCreationStatus.failed;
    final startStr = Formatters.formatDuration(
      Duration(seconds: item.clipStartTime.toInt()),
    );
    final endStr = Formatters.formatDuration(
      Duration(seconds: item.clipEndTime.toInt()),
    );

    showAdaptiveBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: context.tokens.background,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        final tokens = ctx.tokens;
        final colorScheme = Theme.of(ctx).colorScheme;
        final statusColor = item.resolveStatusColor(ctx);
        return SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: tokens.surfaceBorder,
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 5,
                      ),
                      decoration: BoxDecoration(
                        color: statusColor.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(
                          color: statusColor.withValues(alpha: 0.6),
                        ),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(item.statusIcon, size: 15, color: statusColor),
                          const SizedBox(width: 6),
                          Text(
                            item.statusLabel,
                            style: TextStyle(
                              color: statusColor,
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const Spacer(),
                    IconButton(
                      icon: Icon(
                        Icons.close,
                        color: tokens.onSurfaceMuted,
                        size: 20,
                      ),
                      tooltip: 'Close',
                      onPressed: () => Navigator.of(ctx).pop(),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Text(
                  item.title,
                  style: TextStyle(
                    color: tokens.onSurface,
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    height: 1.3,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  '${item.sourceVideoTitle} • $startStr – $endStr',
                  style: TextStyle(
                    color: tokens.onSurfaceMuted,
                    fontSize: 12.5,
                  ),
                ),
                const SizedBox(height: 14),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: tokens.surface,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: tokens.surfaceBorder),
                  ),
                  child: Text(
                    isSubmitted
                        ? 'Your Short request has been submitted and is queued for processing. Once published, it will appear here and in the Shorts feed.'
                        : (isFailed
                            ? item.statusDisplay
                            : item.statusDisplay),
                    style: TextStyle(
                      color: isFailed ? colorScheme.error : tokens.onSurfaceMuted,
                      fontSize: 13,
                      height: 1.4,
                    ),
                  ),
                ),
                if (item.status != ShortCreationStatus.published) ...[
                  const SizedBox(height: 18),
                  SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        foregroundColor: colorScheme.error,
                        side: BorderSide(color: colorScheme.error),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                        padding: const EdgeInsets.symmetric(vertical: 12),
                      ),
                      onPressed: () {
                        Navigator.of(ctx).pop();
                        confirmDeleteCreation(context, item, orchestrator);
                      },
                      icon: Icon(
                        isSubmitted
                            ? Icons.cancel_outlined
                            : Icons.delete_outline,
                        size: 18,
                      ),
                      label: Text(
                        isSubmitted ? 'Cancel Request' : 'Remove Contribution',
                        style: const TextStyle(fontWeight: FontWeight.bold),
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        );
      },
    );
  }

  static void shareShort(
    BuildContext context,
    Short short, {
    LocalShortItem? localItem,
  }) {
    HapticFeedback.lightImpact();

    if (localItem != null && localItem.status != ShortCreationStatus.published) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            backgroundColor: context.tokens.surface,
            behavior: SnackBarBehavior.floating,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
            ),
            content: Row(
              children: [
                Icon(Icons.info_outline, color: context.accent, size: 20),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    'This Short is currently ${localItem.statusLabel.toLowerCase()} and will be shareable once published.',
                    style: TextStyle(
                      color: context.tokens.onSurface,
                      fontSize: 13,
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      }
      return;
    }

    final appUrl = DeepLinkService.short(
      short.id,
      sourceVideoId: short.sourceVideoId,
      startSec: (short.clipStartTime ?? 0).toDouble(),
    );
    final ytUrl = 'https://www.youtube.com/shorts/${short.id}';

    Share.share(
      '🎬 "${short.title}"\n\n'
      '📱 Open in ${AppConfig.appName}:\n$appUrl\n\n'
      '▶️ Watch on YouTube:\n$ytUrl',
      subject: 'Watch "${short.title}" on ${AppConfig.appName}',
    );
  }

  static void showShortDetailsSheet(
    BuildContext context,
    Short short,
    VoidCallback onStopAllPlatformShorts,
  ) {
    HapticFeedback.lightImpact();
    showAdaptiveBottomSheet(
      context: context,
      backgroundColor: context.tokens.background,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: context.tokens.surfaceBorder,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              const SizedBox(height: 16),
              Row(
                children: [
                  ChannelAvatar(
                    avatarUrl: short.channelAvatarUrl,
                    channelTitle: short.channelTitle,
                    radius: 18,
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      short.channelTitle,
                      style: TextStyle(
                        color: ctx.tokens.onSurface,
                        fontWeight: FontWeight.bold,
                        fontSize: 14,
                      ),
                    ),
                  ),
                  IconButton(
                    icon: Icon(
                      Icons.close,
                      color: ctx.tokens.onSurfaceMuted,
                      size: 20,
                    ),
                    onPressed: () => Navigator.pop(ctx),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              Text(
                short.title,
                style: TextStyle(
                  color: ctx.tokens.onSurface,
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                  height: 1.3,
                ),
              ),
              if (short.description != null &&
                  short.description!.trim().isNotEmpty) ...[
                const SizedBox(height: 10),
                ConstrainedBox(
                  constraints: const BoxConstraints(maxHeight: 140),
                  child: SingleChildScrollView(
                    child: Text(
                      short.description!.trim(),
                      style: TextStyle(
                        color: ctx.tokens.onSurfaceMuted,
                        fontSize: 12,
                        height: 1.4,
                      ),
                    ),
                  ),
                ),
              ],
              const SizedBox(height: 16),
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: ctx.tokens.surfaceVariant,
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: Text(
                      '👁️ ${short.viewCount > 0 ? Formatters.formatViews(short.viewCount) : '0'} views',
                      style: TextStyle(
                        color: ctx.tokens.onSurfaceMuted,
                        fontSize: 11,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  if (short.durationSeconds > 0)
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: ctx.tokens.surfaceVariant,
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Text(
                        '⏱️ ${Formatters.formatDuration(Duration(seconds: short.durationSeconds))}',
                        style: TextStyle(
                          color: ctx.tokens.onSurfaceMuted,
                          fontSize: 11,
                        ),
                      ),
                    ),
                ],
              ),
              if (short.sourceVideoId != null &&
                  short.sourceVideoId!.isNotEmpty) ...[
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton.icon(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: ctx.accent,
                      foregroundColor: ctx.accent.computeLuminance() > 0.45
                          ? ctx.tokens.scrim
                          : ctx.tokens.onSurface,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12),
                      ),
                      padding: const EdgeInsets.symmetric(vertical: 12),
                    ),
                    onPressed: () {
                      Navigator.pop(ctx);
                      onStopAllPlatformShorts();
                      context.push(
                        '/watch/${short.sourceVideoId}?start=${(short.clipStartTime ?? 0).toInt()}',
                      );
                    },
                    icon: const Icon(Icons.play_circle_fill, size: 18),
                    label: const Text(
                      'Watch Full Sermon Video',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 13,
                      ),
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
