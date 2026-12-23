import 'package:flutter/material.dart';
import 'package:flutter_markdown/flutter_markdown.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/utils/formatters.dart';
import '../models/whats_new_models.dart';

/// Full-page post-update showcase with single-expand accordion cards.
class WhatsNewScreen extends StatefulWidget {
  final WhatsNewRelease release;
  final VoidCallback onContinue;
  final ValueChanged<WhatsNewAction>? onAction;

  const WhatsNewScreen({
    super.key,
    required this.release,
    required this.onContinue,
    this.onAction,
  });

  @override
  State<WhatsNewScreen> createState() => _WhatsNewScreenState();
}

class _WhatsNewScreenState extends State<WhatsNewScreen> {
  String? _expandedId;

  @override
  void initState() {
    super.initState();
    for (final item in widget.release.items) {
      if (item.detail.isNotEmpty || item.action != null) {
        _expandedId = item.id;
        break;
      }
    }
  }

  void _toggle(String id) {
    setState(() {
      _expandedId = _expandedId == id ? null : id;
    });
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final accent = context.accent;

    return Scaffold(
      backgroundColor: tokens.background,
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(20, 24, 20, 16),
                child: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 640),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Flexible(
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 12,
                                  vertical: 5,
                                ),
                                decoration: BoxDecoration(
                                  color: accent.withValues(alpha: 0.12),
                                  borderRadius: BorderRadius.circular(999),
                                ),
                                child: Text(
                                  'Updated to ${Formatters.formatAppVersion(widget.release.version)}',
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    color: accent,
                                    fontSize: 12,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                            ),
                            TextButton(
                              onPressed: widget.onContinue,
                              child: Text(
                                'Skip',
                                style: TextStyle(
                                  color: tokens.onSurfaceMuted,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        Text(
                          'What’s New in This Update',
                          style: TextStyle(
                            color: tokens.onSurface,
                            fontSize: 24,
                            fontWeight: FontWeight.w700,
                            height: 1.2,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          widget.release.previousVersion == null
                              ? 'Highlights from this update.'
                              : 'Highlights since ${Formatters.formatAppVersion(widget.release.previousVersion!)}.',
                          style: TextStyle(
                            color: tokens.onSurfaceMuted,
                            fontSize: 14,
                            height: 1.45,
                          ),
                        ),
                        const SizedBox(height: 20),
                        if (widget.release.items.isEmpty)
                          Text(
                            'Release highlights are unavailable for this version.',
                            style: TextStyle(color: tokens.onSurfaceMuted),
                          ),
                        for (final item in widget.release.items) ...[
                          _FeatureCard(
                            item: item,
                            isExpanded: _expandedId == item.id,
                            onTap: () => _toggle(item.id),
                            onAction: item.action != null && widget.onAction != null
                                ? () => widget.onAction!(item.action!)
                                : null,
                          ),
                          const SizedBox(height: 10),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
            ),
            Container(
              width: double.infinity,
              decoration: BoxDecoration(
                color: tokens.surface,
                border: Border(top: BorderSide(color: tokens.surfaceBorder)),
              ),
              padding: const EdgeInsets.fromLTRB(20, 14, 20, 18),
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 640),
                  child: SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: widget.onContinue,
                      style: FilledButton.styleFrom(
                        backgroundColor: accent,
                        foregroundColor: tokens.onScrim,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      child: const Text(
                        'Continue to App',
                        style: TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _FeatureCard extends StatelessWidget {
  final WhatsNewItem item;
  final bool isExpanded;
  final VoidCallback onTap;
  final VoidCallback? onAction;

  const _FeatureCard({
    required this.item,
    required this.isExpanded,
    required this.onTap,
    this.onAction,
  });

  Color _badgeColor(BuildContext context, WhatsNewBadge badge) {
    final isDark = context.isDark;
    switch (badge) {
      case WhatsNewBadge.newFeature:
        return context.accent;
      case WhatsNewBadge.criticalFix:
        return isDark ? const Color(0xFFF87171) : const Color(0xFFDC2626);
      case WhatsNewBadge.fix:
        return isDark ? const Color(0xFF34D399) : const Color(0xFF10B981);
      case WhatsNewBadge.improved:
        return isDark ? const Color(0xFFA78BFA) : const Color(0xFF8B5CF6);
    }
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final accent = context.accent;
    final badgeColor = _badgeColor(context, item.badge);

    return AnimatedContainer(
      duration: const Duration(milliseconds: 180),
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: isExpanded ? accent : tokens.surfaceBorder,
        ),
      ),
      child: InkWell(
        onTap: item.detail.isEmpty && item.action == null ? null : onTap,
        borderRadius: BorderRadius.circular(16),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  Expanded(
                    child: Text(
                      item.title,
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: tokens.onSurface,
                        fontSize: 15,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 2,
                    ),
                    decoration: BoxDecoration(
                      color: badgeColor.withValues(alpha: 0.13),
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text(
                      item.badge.label,
                      style: TextStyle(
                        color: badgeColor,
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  if (item.detail.isNotEmpty || item.action != null) ...[
                    const SizedBox(width: 6),
                    Icon(
                      isExpanded
                          ? Icons.keyboard_arrow_up_rounded
                          : Icons.keyboard_arrow_down_rounded,
                      size: 20,
                      color: isExpanded ? accent : tokens.onSurfaceMuted,
                    ),
                  ],
                ],
              ),
              if (item.summary.isNotEmpty) ...[
                const SizedBox(height: 5),
                Text(
                  item.summary,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: tokens.onSurfaceMuted,
                    fontSize: 13,
                    height: 1.45,
                  ),
                ),
              ],
              if (isExpanded && (item.detail.isNotEmpty || item.action != null)) ...[
                const SizedBox(height: 12),
                Divider(height: 1, color: tokens.surfaceBorder),
                const SizedBox(height: 12),
                if (item.detail.isNotEmpty) MarkdownBody(
                  data: item.detail,
                  shrinkWrap: true,
                  styleSheet: MarkdownStyleSheet(
                    p: TextStyle(
                      color: tokens.onSurfaceMuted,
                      fontSize: 13.5,
                      height: 1.55,
                    ),
                    strong: TextStyle(
                      color: tokens.onSurface,
                      fontWeight: FontWeight.w600,
                    ),
                    listBullet: TextStyle(
                      color: tokens.onSurfaceMuted,
                      fontSize: 13.5,
                    ),
                  ),
                ),
                if (item.action != null && onAction != null) ...[
                  const SizedBox(height: 10),
                  TextButton(
                    onPressed: onAction,
                    style: TextButton.styleFrom(
                      backgroundColor: accent.withValues(alpha: 0.12),
                      foregroundColor: accent,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 8,
                      ),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(10),
                      ),
                    ),
                    child: Text(
                      '${item.action!.label} →',
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ],
              ],
            ],
          ),
        ),
      ),
    );
  }
}
