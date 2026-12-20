import 'dart:math' as math;

import 'package:flutter/material.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/theme/app_tokens.dart';
import '../models/admin_analytics_models.dart';

enum _MetricTone { ok, warn, error, neutral }

/// Formats large token counts compactly using `K` and `M` suffixes.
String formatCompactTokens(int tokens) {
  if (tokens >= 1000000) {
    return '${(tokens / 1000000).toStringAsFixed(2)}M';
  }
  if (tokens >= 1000) {
    return '${(tokens / 1000).toStringAsFixed(1)}K';
  }
  return '$tokens';
}

/// Formats an integer with grouping commas (e.g. `14820` -> `14,820`).
String formatGroupedInt(int value) {
  final sign = value < 0 ? '-' : '';
  final digits = value.abs().toString();
  final formatted = digits.replaceAllMapped(
    RegExp(r'\B(?=(\d{3})+(?!\d))'),
    (_) => ',',
  );
  return '$sign$formatted';
}

/// Admin analytics section displaying vector search quality and LLM call telemetry.
class AiSearchQualitySection extends StatelessWidget {
  final AiSearchQualityReport report;

  const AiSearchQualitySection({super.key, required this.report});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final screenClass = ScreenClass.of(context);

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _AiSectionHeader(
            days: report.days,
            platform: report.platform,
            theme: theme,
            tokens: tokens,
          ),
          const SizedBox(height: 12),
          if (report.isEmpty)
            const _EmptyQualityCard()
          else ...[
            _AiKpiGrid(
              report: report,
              screenClass: screenClass,
            ),
            const SizedBox(height: 14),
            if (screenClass == ScreenClass.expanded)
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: _VectorSourcesCardList(summary: report.vectorSearch),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: _LlmModelsCardList(summary: report.llmCalls),
                  ),
                ],
              )
            else ...[
              _VectorSourcesCardList(summary: report.vectorSearch),
              const SizedBox(height: 14),
              _LlmModelsCardList(summary: report.llmCalls),
            ],
          ],
        ],
      ),
    );
  }
}

class _AiSectionHeader extends StatelessWidget {
  final int days;
  final String platform;
  final ThemeData theme;
  final AppTokens tokens;

  const _AiSectionHeader({
    required this.days,
    required this.platform,
    required this.theme,
    required this.tokens,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Icon(Icons.manage_search_rounded, size: 20, color: tokens.accentText),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                'AI & Search Quality',
                style: theme.textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.bold,
                  color: tokens.onSurface,
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 4),
        Text(
          '$days' 'd · $platform',
          style: theme.textTheme.bodyMedium?.copyWith(
            fontSize: 13,
            color: tokens.onSurfaceMuted,
          ),
        ),
      ],
    );
  }
}

class _EmptyQualityCard extends StatelessWidget {
  const _EmptyQualityCard();

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: tokens.surfaceVariant,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: tokens.accent.withValues(alpha: 0.14),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(Icons.search, size: 20, color: tokens.accentText),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'No AI or vector search events in this window',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: tokens.onSurface,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'Vector queries (Video, Bible, Sermon Moments) and Gemini query expansions will appear here automatically.',
                  style: TextStyle(
                    fontSize: 13,
                    color: tokens.onSurfaceMuted,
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

class _AiKpiItem {
  final String label;
  final String value;
  final String subtext;
  final Color valueColor;

  const _AiKpiItem({
    required this.label,
    required this.value,
    required this.subtext,
    required this.valueColor,
  });
}

class _AiKpiGrid extends StatelessWidget {
  final AiSearchQualityReport report;
  final ScreenClass screenClass;

  const _AiKpiGrid({
    required this.report,
    required this.screenClass,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final v = report.vectorSearch;
    final l = report.llmCalls;

    final zeroColor = _toneForeground(
      _rateTone(v.zeroResultRatePct, warnAt: 8.0, errorAt: 15.0),
      tokens,
      colorScheme,
    );
    final reformColor = _toneForeground(
      _rateTone(v.reformulationRatePct, warnAt: 12.0, errorAt: 20.0),
      tokens,
      colorScheme,
    );
    final errColor = _toneForeground(
      _rateTone(l.errorRatePct, warnAt: 4.0, errorAt: 10.0),
      tokens,
      colorScheme,
    );

    final items = <_AiKpiItem>[
      _AiKpiItem(
        label: 'Zero-Result Rate',
        value: '${v.zeroResultRatePct.toStringAsFixed(1)}%',
        subtext:
            '${formatGroupedInt(v.zeroResultCount)} / ${formatGroupedInt(v.totalSearches)}',
        valueColor: zeroColor,
      ),
      _AiKpiItem(
        label: 'Vector CTR',
        value: '${v.ctrPct.toStringAsFixed(1)}%',
        subtext: v.avgClickedRank != null
            ? 'Avg rank #${v.avgClickedRank!.toStringAsFixed(1)}'
            : 'No clicks yet',
        valueColor: tokens.onSurface,
      ),
      _AiKpiItem(
        label: 'Reformulation Rate',
        value: '${v.reformulationRatePct.toStringAsFixed(1)}%',
        subtext: '${formatGroupedInt(v.reformulationCount)} retries <30s',
        valueColor: reformColor,
      ),
      _AiKpiItem(
        label: 'LLM p95 Latency',
        value: '${formatGroupedInt(l.p95LatencyMs)}ms',
        subtext:
            'p50 ${formatGroupedInt(l.p50LatencyMs)}ms · avg ${formatGroupedInt(l.avgLatencyMs)}ms',
        valueColor: tokens.onSurface,
      ),
      _AiKpiItem(
        label: 'LLM Error Rate',
        value: '${l.errorRatePct.toStringAsFixed(1)}%',
        subtext: 'Fallback ${l.fallbackRatePct.toStringAsFixed(1)}%',
        valueColor: errColor,
      ),
      _AiKpiItem(
        label: 'LLM Tokens',
        value: formatCompactTokens(l.totalTokens),
        subtext:
            'Cache ${l.cacheHitRatePct.toStringAsFixed(1)}% · Enriched ${l.queryChangedRatePct.toStringAsFixed(1)}%',
        valueColor: tokens.onSurface,
      ),
    ];

    final columns = switch (screenClass) {
      ScreenClass.compact => 2,
      ScreenClass.medium => 3,
      ScreenClass.expanded => 6,
    };

    const spacing = 8.0;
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
            for (final item in items)
              SizedBox(
                width: itemWidth,
                child: _AiKpiTile(item: item),
              ),
          ],
        );
      },
    );
  }
}

class _AiKpiTile extends StatelessWidget {
  final _AiKpiItem item;

  const _AiKpiTile({required this.item});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);

    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: tokens.surfaceVariant,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            item.label,
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w500,
              color: tokens.onSurfaceMuted,
            ),
          ),
          const SizedBox(height: 6),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(
              item.value,
              style: theme.textTheme.titleLarge?.copyWith(
                fontWeight: FontWeight.bold,
                color: item.valueColor,
              ),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            item.subtext,
            style: TextStyle(
              fontSize: 13,
              color: tokens.onSurfaceMuted,
            ),
          ),
        ],
      ),
    );
  }
}

class _VectorSourcesCardList extends StatelessWidget {
  final VectorSearchSummary summary;

  const _VectorSourcesCardList({required this.summary});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _SubSectionHeader(
          title: 'Vector Sources',
          trailing: summary.avgTopScore != null
              ? 'Avg score ${summary.avgTopScore!.toStringAsFixed(2)}'
              : null,
        ),
        const SizedBox(height: 8),
        if (summary.bySource.isEmpty)
          Text(
            'No vector search sources recorded.',
            style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
          )
        else
          Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              for (int i = 0; i < summary.bySource.length; i++) ...[
                if (i > 0) const SizedBox(height: 8),
                _VectorSourceCard(metric: summary.bySource[i]),
              ],
            ],
          ),
      ],
    );
  }
}

class _VectorSourceCard extends StatelessWidget {
  final VectorSourceMetric metric;

  const _VectorSourceCard({required this.metric});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final title = metric.label.isNotEmpty ? metric.label : metric.source;
    final zeroTone = _rateTone(
      metric.zeroResultRatePct,
      warnAt: 8.0,
      errorAt: 15.0,
    );

    return Container(
      width: double.infinity,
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
              spacing: 8,
              runSpacing: 6,
              children: [
                Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                        color: tokens.onSurface,
                      ),
                    ),
                    if (metric.namespace.isNotEmpty) ...[
                      const SizedBox(height: 2),
                      Text(
                        metric.namespace,
                        style: TextStyle(
                          fontSize: 13,
                          color: tokens.onSurfaceMuted,
                        ),
                      ),
                    ],
                  ],
                ),
                Text(
                  '${formatGroupedInt(metric.searches)} searches',
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: tokens.onSurface,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              _TonePill(
                label: 'Zero-Result ${metric.zeroResultRatePct.toStringAsFixed(1)}%',
                tone: zeroTone,
              ),
              if (metric.degradedCount > 0)
                _TonePill(
                  label: 'Degraded ${metric.degradedRatePct.toStringAsFixed(1)}%',
                  tone: _rateTone(
                    metric.degradedRatePct,
                    warnAt: 2.0,
                    errorAt: 5.0,
                  ),
                ),
              _TonePill(
                label: 'Avg Latency ${formatGroupedInt(metric.avgLatencyMs)}ms',
                tone: _MetricTone.neutral,
              ),
              _TonePill(
                label: metric.avgTopScore != null
                    ? 'Top Score ${metric.avgTopScore!.toStringAsFixed(2)}'
                    : 'Top Score —',
                tone: _MetricTone.neutral,
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _LlmModelsCardList extends StatelessWidget {
  final LlmCallsSummary summary;

  const _LlmModelsCardList({required this.summary});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _SubSectionHeader(
          title: 'LLM Models',
          trailing: '${formatCompactTokens(summary.totalTokens)} tokens',
        ),
        const SizedBox(height: 8),
        if (summary.byModel.isEmpty)
          Text(
            'No LLM calls recorded.',
            style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
          )
        else
          Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              for (int i = 0; i < summary.byModel.length; i++) ...[
                if (i > 0) const SizedBox(height: 8),
                _LlmModelCard(metric: summary.byModel[i]),
              ],
            ],
          ),
      ],
    );
  }
}

class _LlmModelCard extends StatelessWidget {
  final LlmModelMetric metric;

  const _LlmModelCard({required this.metric});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final successTone = metric.successRatePct < 90.0
        ? _MetricTone.error
        : (metric.successRatePct < 96.0 ? _MetricTone.warn : _MetricTone.ok);

    return Container(
      width: double.infinity,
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
              spacing: 8,
              runSpacing: 6,
              children: [
                Text(
                  metric.model,
                  style: TextStyle(
                    fontFamily: 'monospace',
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: tokens.onSurface,
                  ),
                ),
                _TonePill(
                  label: '${metric.successRatePct.toStringAsFixed(1)}% ok',
                  tone: successTone,
                ),
              ],
            ),
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              _TonePill(
                label: '${formatGroupedInt(metric.calls)} calls',
                tone: _MetricTone.neutral,
              ),
              _TonePill(
                label: 'p95 ${formatGroupedInt(metric.p95LatencyMs)}ms',
                tone: _MetricTone.neutral,
              ),
              _TonePill(
                label: '${formatCompactTokens(metric.totalTokens)} tokens',
                tone: _MetricTone.neutral,
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _SubSectionHeader extends StatelessWidget {
  final String title;
  final String? trailing;

  const _SubSectionHeader({required this.title, this.trailing});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return SizedBox(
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
              fontSize: 14,
              fontWeight: FontWeight.w700,
              color: tokens.onSurface,
            ),
          ),
          if (trailing != null)
            Text(
              trailing!,
              style: TextStyle(
                fontSize: 13,
                color: tokens.onSurfaceMuted,
              ),
            ),
        ],
      ),
    );
  }
}

class _TonePill extends StatelessWidget {
  final String label;
  final _MetricTone tone;

  const _TonePill({
    required this.label,
    required this.tone,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final fg = _toneForeground(tone, tokens, colorScheme);
    final bg = tone == _MetricTone.neutral
        ? tokens.surface
        : fg.withValues(alpha: 0.14);
    final borderColor = tone == _MetricTone.neutral
        ? tokens.surfaceBorder
        : fg.withValues(alpha: 0.35);

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: borderColor),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 13,
          fontWeight: FontWeight.w500,
          color: fg,
        ),
      ),
    );
  }
}

_MetricTone _rateTone(
  double ratePct, {
  required double warnAt,
  required double errorAt,
}) {
  if (ratePct >= errorAt) return _MetricTone.error;
  if (ratePct >= warnAt) return _MetricTone.warn;
  return _MetricTone.ok;
}

Color _toneForeground(
  _MetricTone tone,
  AppTokens tokens,
  ColorScheme colorScheme,
) {
  switch (tone) {
    case _MetricTone.ok:
      return colorScheme.tertiary;
    case _MetricTone.warn:
      return tokens.watchLater;
    case _MetricTone.error:
      return colorScheme.error;
    case _MetricTone.neutral:
      return tokens.onSurface;
  }
}
