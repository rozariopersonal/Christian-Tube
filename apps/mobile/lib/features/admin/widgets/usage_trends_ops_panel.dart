import 'dart:math' as math;

import 'package:flutter/material.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/theme/app_tokens.dart';
import '../models/usage_trends_models.dart';

/// Semantic tone used across Usage Trends & Release Operations widgets.
enum UsageTrendsTone { primary, secondary, ok, warn, error, neutral }

/// Resolves foreground color strictly from [AppTokens] and [ColorScheme].
Color resolveTrendsToneColor(
  UsageTrendsTone tone,
  AppTokens tokens,
  ColorScheme colorScheme,
) {
  switch (tone) {
    case UsageTrendsTone.primary:
      return colorScheme.primary;
    case UsageTrendsTone.secondary:
      return colorScheme.secondary;
    case UsageTrendsTone.ok:
      return colorScheme.tertiary;
    case UsageTrendsTone.warn:
      return tokens.watchLater;
    case UsageTrendsTone.error:
      return colorScheme.error;
    case UsageTrendsTone.neutral:
      return tokens.onSurface;
  }
}

/// Formats an integer with grouping commas (e.g. `14820` -> `14,820`).
String formatTrendsGroupedInt(int value) {
  final sign = value < 0 ? '-' : '';
  final digits = value.abs().toString();
  final formatted = digits.replaceAllMapped(
    RegExp(r'\B(?=(\d{3})+(?!\d))'),
    (_) => ',',
  );
  return '$sign$formatted';
}

/// Formats a decimal count concisely (integers without `.0`, fractional to 1 dp).
String formatTrendsCount(double value) {
  if ((value - value.roundToDouble()).abs() < 0.05) {
    return formatTrendsGroupedInt(value.round());
  }
  return value.toStringAsFixed(1);
}

/// Formats a signed percentage delta (e.g. `+14.2%`, `-2.1%`).
String formatSignedPct(double value, {int decimals = 1}) {
  final prefix = value >= 0 ? '+' : '';
  return '$prefix${value.toStringAsFixed(decimals)}%';
}

/// Formats session duration seconds cleanly (e.g. `45s`, `8m 42s`, `1h 12m`).
String formatSessionDuration(double seconds) {
  final totalSec = seconds.round().clamp(0, 864000);
  if (totalSec < 60) return '${totalSec}s';
  final minutes = totalSec ~/ 60;
  final remSec = totalSec % 60;
  if (minutes < 60) {
    return remSec == 0 ? '${minutes}m' : '${minutes}m ${remSec}s';
  }
  final hours = minutes ~/ 60;
  final remMin = minutes % 60;
  return remMin == 0 ? '${hours}h' : '${hours}h ${remMin}m';
}

/// Shared surface card container for usage trends panels.
class UsageTrendsPanelCard extends StatelessWidget {
  final Widget child;

  const UsageTrendsPanelCard({super.key, required this.child});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: child,
    );
  }
}

/// Responsive panel header with optional trailing badge using [Wrap].
class UsageTrendsPanelHeader extends StatelessWidget {
  final String title;
  final String? subtitle;
  final Widget? trailing;

  const UsageTrendsPanelHeader({
    super.key,
    required this.title,
    this.subtitle,
    this.trailing,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    return SizedBox(
      width: double.infinity,
      child: Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 8,
        runSpacing: 6,
        children: [
          Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: theme.textTheme.titleSmall?.copyWith(
                  fontSize: 14.5,
                  fontWeight: FontWeight.w700,
                  color: tokens.onSurface,
                ),
              ),
              if (subtitle != null) ...[
                const SizedBox(height: 2),
                Text(
                  subtitle!,
                  style: TextStyle(
                    fontSize: 13,
                    color: tokens.onSurfaceMuted,
                  ),
                ),
              ],
            ],
          ),
          if (trailing != null) trailing!,
        ],
      ),
    );
  }
}

/// Pill badge styled from semantic [UsageTrendsTone].
class UsageTrendsPillBadge extends StatelessWidget {
  final String label;
  final UsageTrendsTone tone;

  const UsageTrendsPillBadge({
    super.key,
    required this.label,
    required this.tone,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final fg = resolveTrendsToneColor(tone, tokens, colorScheme);
    final isNeutral = tone == UsageTrendsTone.neutral;
    final bg = isNeutral ? tokens.surfaceVariant : fg.withValues(alpha: 0.14);
    final border =
        isNeutral ? tokens.surfaceBorder : fg.withValues(alpha: 0.35);

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: border),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 13,
          fontWeight: FontWeight.w600,
          color: isNeutral ? tokens.onSurfaceMuted : fg,
        ),
      ),
    );
  }
}

/// Progress bar row with title, right-aligned stats, and optional tag chips.
class UsageTrendsProgressRow extends StatelessWidget {
  final String title;
  final String statsText;
  final double progress;
  final UsageTrendsTone tone;
  final List<String> tags;
  final bool showDivider;

  const UsageTrendsProgressRow({
    super.key,
    required this.title,
    required this.statsText,
    required this.progress,
    this.tone = UsageTrendsTone.primary,
    this.tags = const [],
    this.showDivider = true,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final fillColor = resolveTrendsToneColor(tone, tokens, colorScheme);

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(vertical: 8),
      decoration: showDivider
          ? BoxDecoration(
              border: Border(bottom: BorderSide(color: tokens.surfaceBorder)),
            )
          : null,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: double.infinity,
            child: Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 8,
              runSpacing: 4,
              children: [
                Text(
                  title,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: tokens.onSurface,
                  ),
                ),
                Text(
                  statsText,
                  style: TextStyle(
                    fontSize: 13,
                    color: tokens.onSurfaceMuted,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 6),
          ClipRRect(
            borderRadius: BorderRadius.circular(999),
            child: LinearProgressIndicator(
              value: progress.clamp(0.0, 1.0),
              minHeight: 7,
              backgroundColor: tokens.surfaceVariant,
              valueColor: AlwaysStoppedAnimation<Color>(fillColor),
            ),
          ),
          if (tags.isNotEmpty) ...[
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 4,
              children: [
                for (final tag in tags)
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(
                      color: tokens.surfaceVariant,
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(color: tokens.surfaceBorder),
                    ),
                    child: Text(
                      tag,
                      style: TextStyle(
                        fontSize: 13,
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// Live traffic pulse, Top 3 maintenance windows, and peak windows to avoid.
class MaintenanceReadinessPanel extends StatelessWidget {
  final int days;
  final LivePulseData livePulse;
  final List<MaintenanceWindowItem> recommendedWindows;
  final List<PeakWindowItem> avoidPeaks;

  const MaintenanceReadinessPanel({
    super.key,
    required this.days,
    required this.livePulse,
    required this.recommendedWindows,
    required this.avoidPeaks,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final screenClass = ScreenClass.of(context);
    final pulseTone = _pulseTone(livePulse);
    final badgeText = _pulseLabel(livePulse);

    return UsageTrendsPanelCard(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          UsageTrendsPanelHeader(
            title: 'Observed Traffic & Maintenance Windows',
            subtitle:
                'Historical 2-hour traffic patterns over $days days. Not a deployment safety check.',
            trailing: UsageTrendsPillBadge(label: badgeText, tone: pulseTone),
          ),
          const SizedBox(height: 12),
          _LivePulseBanner(pulse: livePulse, tone: pulseTone),
          const SizedBox(height: 12),
          if (recommendedWindows.isEmpty)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: tokens.surfaceVariant,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: tokens.surfaceBorder),
              ),
              child: Text(
                'Not enough hourly traffic yet to rank 2-hour maintenance windows.',
                style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
              ),
            )
          else
            _MaintenanceCardsGrid(
              windows: recommendedWindows,
              columns: screenClass.isCompact ? 1 : 3,
            ),
          if (avoidPeaks.isNotEmpty) ...[
            const SizedBox(height: 12),
            _AvoidPeaksStrip(avoidPeaks: avoidPeaks),
          ],
        ],
      ),
    );
  }

  UsageTrendsTone _pulseTone(LivePulseData pulse) {
    if (!pulse.hasObservedTraffic) return UsageTrendsTone.neutral;
    return switch (pulse.status) {
      'peak' => UsageTrendsTone.error,
      'busy' => UsageTrendsTone.warn,
      _ => UsageTrendsTone.primary,
    };
  }
}

String _pulseLabel(LivePulseData pulse) {
  if (!pulse.hasObservedTraffic) return 'Insufficient data';
  return switch (pulse.status) {
    'quiet' => 'Low observed traffic',
    'busy' => 'Busy traffic',
    'peak' => 'Peak traffic',
    _ => 'Typical traffic',
  };
}

class _LivePulseBanner extends StatelessWidget {
  final LivePulseData pulse;
  final UsageTrendsTone tone;

  const _LivePulseBanner({required this.pulse, required this.tone});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final fg = resolveTrendsToneColor(tone, tokens, colorScheme);

    final observed = pulse.hasObservedTraffic;
    final heading = observed
        ? '${formatTrendsGroupedInt(pulse.activeActorsLast15m)} active in the last 15 minutes'
        : 'Recent Android traffic cannot be estimated reliably.';
    final typical = pulse.typicalActorsForSlot;
    String? comparisonLabel;
    if (observed && typical > 0) {
      final diffPct = ((pulse.activeActorsLast15m - typical) / typical) * 100;
      if (diffPct.abs() < 1) {
        comparisonLabel = 'Near the historical 15-minute average';
      } else if (diffPct < 0) {
        comparisonLabel = '${diffPct.abs().round()}% below the historical average';
      } else {
        comparisonLabel = '${diffPct.round()}% above the historical average';
      }
    }

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: fg.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: fg.withValues(alpha: 0.5)),
      ),
      child: SizedBox(
        width: double.infinity,
        child: Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 10,
          runSpacing: 8,
          children: [
            Row(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 10,
                  height: 10,
                  margin: const EdgeInsets.only(top: 5),
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: fg,
                    boxShadow: [
                      BoxShadow(
                        color: fg.withValues(alpha: 0.35),
                        blurRadius: 0,
                        spreadRadius: 3,
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 10),
                Flexible(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        heading,
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                          color: fg,
                        ),
                      ),
                      if (observed) ...[
                        const SizedBox(height: 2),
                        Text(
                          'Typical for this 15-minute period: ${formatTrendsCount(typical)} active',
                          style: TextStyle(
                            fontSize: 13,
                            color: tokens.onSurface,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ),
            if (comparisonLabel != null)
              UsageTrendsPillBadge(
                label: comparisonLabel,
                tone: UsageTrendsTone.neutral,
              ),
          ],
        ),
      ),
    );
  }
}

class _MaintenanceCardsGrid extends StatelessWidget {
  final List<MaintenanceWindowItem> windows;
  final int columns;

  const _MaintenanceCardsGrid({
    required this.windows,
    required this.columns,
  });

  @override
  Widget build(BuildContext context) {
    const spacing = 10.0;
    return LayoutBuilder(
      builder: (context, constraints) {
        final totalSpacing = spacing * (columns - 1);
        final itemWidth = math.max(
          0.0,
          (constraints.maxWidth - totalSpacing - 0.5) / columns,
        );
        return Wrap(
          spacing: spacing,
          runSpacing: spacing,
          children: [
            for (final w in windows)
              SizedBox(
                width: itemWidth,
                child: _MaintenanceWindowCard(window: w),
              ),
          ],
        );
      },
    );
  }
}

class _MaintenanceWindowCard extends StatelessWidget {
  final MaintenanceWindowItem window;

  const _MaintenanceWindowCard({required this.window});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final riskTone = switch (window.risk) {
      'safe' => UsageTrendsTone.ok,
      'moderate' => UsageTrendsTone.error,
      _ => UsageTrendsTone.warn,
    };

    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: tokens.surfaceVariant,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: double.infinity,
            child: Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 6,
              runSpacing: 4,
              children: [
                Text(
                  'WINDOW #${window.rank}',
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: tokens.onSurfaceMuted,
                  ),
                ),
                UsageTrendsPillBadge(
                  label: switch (window.risk) {
                    'safe' => 'Quietest',
                    'low' => 'Lower traffic',
                    _ => 'More traffic',
                  },
                  tone: riskTone,
                ),
              ],
            ),
          ),
          const SizedBox(height: 6),
          Text(
            window.localLabel,
            style: TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w700,
              color: tokens.onSurface,
            ),
          ),
          if (window.utcLabel.isNotEmpty) ...[
            const SizedBox(height: 2),
            Text(
              window.utcLabel,
              style: TextStyle(
                fontSize: 13,
                color: tokens.onSurfaceMuted,
              ),
            ),
          ],
          const SizedBox(height: 8),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.only(top: 6),
            decoration: BoxDecoration(
              border: Border(top: BorderSide(color: tokens.surfaceBorder)),
            ),
            child: Wrap(
              alignment: WrapAlignment.spaceBetween,
              spacing: 8,
              runSpacing: 4,
              children: [
                Text(
                  '~${formatTrendsCount(window.avgActiveActors)} avg users',
                  style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
                ),
                Text(
                  '${window.pctOfDailyPeak.toStringAsFixed(1)}% of peak',
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: tokens.onSurface,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _AvoidPeaksStrip extends StatelessWidget {
  final List<PeakWindowItem> avoidPeaks;

  const _AvoidPeaksStrip({required this.avoidPeaks});

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final err = colorScheme.error;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: err.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: err.withValues(alpha: 0.35)),
      ),
      child: Wrap(
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 8,
        runSpacing: 6,
        children: [
          Text(
            'Peak Windows to Avoid:',
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w700,
              color: err,
            ),
          ),
          for (final peak in avoidPeaks)
            UsageTrendsPillBadge(
              label:
                  '${peak.localLabel} (${formatTrendsCount(peak.avgActiveActors)} avg)',
              tone: UsageTrendsTone.error,
            ),
        ],
      ),
    );
  }
}
