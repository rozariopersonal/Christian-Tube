import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../../core/dimens.dart';
import '../../../../core/theme/app_tokens.dart';
import '../../controllers/downloads_controller.dart';
import '../../models/download_category.dart';

/// Semantic color mapping shared between the storage donut segments and
/// category icons/tiles.
Color downloadCategoryColor(DownloadCategory category, BuildContext context) {
  final colorScheme = Theme.of(context).colorScheme;
  final tokens = context.tokens;
  switch (category) {
    case DownloadCategory.overview:
    case DownloadCategory.bibles:
      return colorScheme.primary;
    case DownloadCategory.books:
      return colorScheme.secondary;
    case DownloadCategory.articles:
      return colorScheme.tertiary;
    case DownloadCategory.dictionaries:
      return tokens.accent;
    case DownloadCategory.fonts:
      return colorScheme.outline;
    case DownloadCategory.audio:
      return colorScheme.error;
    case DownloadCategory.songs:
      return colorScheme.inversePrimary;
  }
}

/// Visualizes offline storage consumption across all download categories with a
/// proportional donut chart and a quick-access cleanup action.
class StorageDonutCard extends StatelessWidget {
  final DownloadsController controller;
  final VoidCallback onOptimize;

  /// When `true`, stacks the donut above the summary and action button
  /// (used in the 240px expanded left rail).
  final bool vertical;

  const StorageDonutCard({
    super.key,
    required this.controller,
    required this.onOptimize,
    this.vertical = false,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;

    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final storage = controller.state.storage;
        final installedCount = storage.biblesCount +
            storage.dictsCount +
            storage.booksCount +
            storage.audioSeriesCount +
            storage.articlesCount +
            storage.fontsCount +
            (storage.songsInstalled ? 1 : 0) +
            (storage.studyDbInstalled ? 1 : 0);

        final segments = <_DonutSegment>[
          for (final cat in DownloadCategory.browsingCategories)
            _DonutSegment(
              bytes: controller.storageBytesForCategory(cat),
              color: downloadCategoryColor(cat, context),
            ),
        ];

        final donut = SizedBox(
          width: vertical ? 132 : 112,
          height: vertical ? 132 : 112,
          child: CustomPaint(
            painter: _StorageDonutPainter(
              segments: segments,
              totalBytes: storage.totalBytes,
              trackColor: tokens.surfaceBorder,
            ),
            child: Center(
              child: Padding(
                padding: const EdgeInsets.all(AppDimens.lg),
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        storage.totalFormatted,
                        style: textTheme.titleMedium?.copyWith(
                          color: tokens.onSurface,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      Text(
                        'used',
                        style: textTheme.bodyMedium?.copyWith(
                          color: tokens.onSurfaceMuted,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        );

        final packageLabel = installedCount == 1
            ? '1 offline package'
            : '$installedCount offline packages';

        final details = Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment:
              vertical ? CrossAxisAlignment.center : CrossAxisAlignment.start,
          children: [
            Text(
              'Offline Storage',
              textAlign: vertical ? TextAlign.center : TextAlign.start,
              style: textTheme.titleMedium?.copyWith(
                color: tokens.onSurface,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: AppDimens.xs),
            Text(
              packageLabel,
              textAlign: vertical ? TextAlign.center : TextAlign.start,
              style: textTheme.bodyMedium?.copyWith(
                color: tokens.onSurfaceMuted,
              ),
            ),
            const SizedBox(height: AppDimens.md),
            FilledButton.tonalIcon(
              onPressed: onOptimize,
              icon: const Icon(Icons.cleaning_services_rounded, size: 18),
              label: const Text('Optimize Space'),
              style: FilledButton.styleFrom(
                minimumSize: const Size(0, AppDimens.minTouchTarget),
                padding: const EdgeInsets.symmetric(
                  horizontal: AppDimens.lg,
                  vertical: AppDimens.sm,
                ),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(AppDimens.radiusPill),
                ),
              ),
            ),
          ],
        );

        return Container(
          padding: const EdgeInsets.all(AppDimens.lg),
          decoration: BoxDecoration(
            color: tokens.surface,
            borderRadius: BorderRadius.circular(AppDimens.radiusLg),
            border: Border.all(color: tokens.surfaceBorder),
          ),
          child: vertical
              ? Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    donut,
                    const SizedBox(height: AppDimens.lg),
                    details,
                  ],
                )
              : Row(
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    donut,
                    const SizedBox(width: AppDimens.lg),
                    Expanded(child: details),
                  ],
                ),
        );
      },
    );
  }
}

class _DonutSegment {
  final int bytes;
  final Color color;

  const _DonutSegment({
    required this.bytes,
    required this.color,
  });
}

class _StorageDonutPainter extends CustomPainter {
  final List<_DonutSegment> segments;
  final int totalBytes;
  final Color trackColor;

  const _StorageDonutPainter({
    required this.segments,
    required this.totalBytes,
    required this.trackColor,
  });

  @override
  void paint(Canvas canvas, Size size) {
    const strokeWidth = 12.0;
    final rect = Offset.zero & size;
    final arcRect = rect.deflate(strokeWidth / 2);

    final trackPaint = Paint()
      ..color = trackColor
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth
      ..strokeCap = StrokeCap.butt;

    final nonZero = segments.where((s) => s.bytes > 0).toList();
    if (totalBytes <= 0 || nonZero.isEmpty) {
      canvas.drawArc(arcRect, 0, math.pi * 2, false, trackPaint);
      return;
    }

    final hasMultiple = nonZero.length > 1;
    final gapRadians = hasMultiple ? 0.04 : 0.0;
    final totalGap = gapRadians * nonZero.length;
    final availableSweep = math.max(0.0, (math.pi * 2) - totalGap);

    var startAngle = -math.pi / 2;
    for (final seg in nonZero) {
      final fraction = seg.bytes / totalBytes;
      final sweep = availableSweep * fraction;
      if (sweep <= 0) continue;

      final paint = Paint()
        ..color = seg.color
        ..style = PaintingStyle.stroke
        ..strokeWidth = strokeWidth
        ..strokeCap = StrokeCap.butt;

      canvas.drawArc(arcRect, startAngle, sweep, false, paint);
      startAngle += sweep + gapRadians;
    }
  }

  @override
  bool shouldRepaint(covariant _StorageDonutPainter oldDelegate) {
    if (oldDelegate.totalBytes != totalBytes ||
        oldDelegate.trackColor != trackColor ||
        oldDelegate.segments.length != segments.length) {
      return true;
    }
    for (var i = 0; i < segments.length; i++) {
      if (oldDelegate.segments[i].bytes != segments[i].bytes ||
          oldDelegate.segments[i].color != segments[i].color) {
        return true;
      }
    }
    return false;
  }
}
