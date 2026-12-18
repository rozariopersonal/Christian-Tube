import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../controllers/admin_analytics_controller.dart';
import '../models/admin_analytics_models.dart';
import '../widgets/ai_search_quality_section.dart';
import '../widgets/analytics_heatmap_sections.dart';
import '../widgets/usage_trends_section.dart';

/// Admin-only analytics heatmap screen (`/admin/analytics`).
class AdminAnalyticsScreen extends StatefulWidget {
  final AdminAnalyticsController? controller;

  const AdminAnalyticsScreen({super.key, this.controller});

  @override
  State<AdminAnalyticsScreen> createState() => _AdminAnalyticsScreenState();
}

class _AdminAnalyticsScreenState extends State<AdminAnalyticsScreen> {
  late final AdminAnalyticsController _controller;
  late final bool _ownsController;

  @override
  void initState() {
    super.initState();
    _ownsController = widget.controller == null;
    _controller = widget.controller ?? AdminAnalyticsController();
    if (_controller.state.heatmap == null && !_controller.state.isLoading) {
      _controller.load();
    }
  }

  @override
  void dispose() {
    if (_ownsController) {
      _controller.dispose();
    }
    super.dispose();
  }

  Future<void> _handleRunRollup() async {
    final result = await _controller.runRollup();
    if (!mounted || result == null) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          'Rollup complete: ${result.daysProcessed} days, ${result.rowsUpserted} rows updated',
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;

    return AnimatedBuilder(
      animation: _controller,
      builder: (context, _) {
        final state = _controller.state;

        return Scaffold(
          backgroundColor: tokens.background,
          appBar: AppBar(
            automaticallyImplyLeading: false,
            title: Text(
              'Android Analytics',
              style: GoogleFonts.outfit(
                fontWeight: FontWeight.bold,
                fontSize: 19,
              ),
            ),
            actions: [
              IconButton(
                icon: const Icon(Icons.refresh),
                tooltip: 'Refresh analytics',
                onPressed: state.isLoading ? null : _controller.load,
              ),
              PopupMenuButton<String>(
                tooltip: 'More actions',
                onSelected: (value) {
                  if (value == 'rollup') {
                    _handleRunRollup();
                  }
                },
                itemBuilder: (context) => [
                  PopupMenuItem<String>(
                    value: 'rollup',
                    enabled: !state.isRollingUp,
                    child: Row(
                      children: [
                        if (state.isRollingUp)
                          const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        else
                          const Icon(Icons.sync, size: 18),
                        const SizedBox(width: 10),
                        Text(
                          state.isRollingUp ? 'Running Rollup...' : 'Run Rollup',
                          style: const TextStyle(fontSize: 13),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ],
          ),
          body: MaxWidthBox(
            child: RefreshIndicator(
              onRefresh: _controller.load,
              child: ListView(
                padding: const EdgeInsets.all(16),
                physics: const AlwaysScrollableScrollPhysics(),
                children: [
                  AnalyticsFilterBar(
                    selectedDays: state.days,
                    selectedPlatform: state.platform,
                    enabled: !state.isLoading && !state.isRollingUp,
                    onDaysChanged: _controller.setDays,
                    onPlatformChanged: _controller.setPlatform,
                  ),
                  if (state.isLoading && state.heatmap != null) ...[
                    const SizedBox(height: 10),
                    LinearProgressIndicator(
                      backgroundColor: tokens.surfaceVariant,
                      valueColor:
                          AlwaysStoppedAnimation<Color>(colorScheme.primary),
                    ),
                  ],
                  const SizedBox(height: 14),
                  if (state.errorMessage != null) ...[
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: colorScheme.errorContainer,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        children: [
                          Icon(
                            Icons.error_outline,
                            color: colorScheme.onErrorContainer,
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              state.errorMessage!,
                              style: TextStyle(
                                fontSize: 13,
                                color: colorScheme.onErrorContainer,
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          TextButton(
                            onPressed: _controller.load,
                            child: const Text('Retry'),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),
                  ],
                  if (state.isLoading && state.heatmap == null)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 64),
                      child: Center(child: CircularProgressIndicator()),
                    )
                  else if (state.heatmap != null ||
                      state.aiSearchQuality != null ||
                      state.usageTrends != null) ...[
                    if (state.heatmap != null) ...[
                      AnalyticsKpiGrid(heatmap: state.heatmap!),
                      const SizedBox(height: 14),
                    ],
                    if (state.hiddenGems != null) ...[
                      HiddenGemsSection(report: state.hiddenGems!),
                      const SizedBox(height: 14),
                    ],
                    if (state.heatmap != null) ...[
                      FeatureHeatmapSection(report: state.heatmap!),
                      const SizedBox(height: 14),
                    ],
                    if (state.usageTrends != null) ...[
                      UsageTrendsSection(
                        data: state.usageTrends,
                        timeMode: state.timeMode,
                        localTzOffsetMinutes: _controller.localTzOffsetMinutes,
                        enabled: !state.isLoading && !state.isRollingUp,
                        onTimeModeChanged: _controller.setTimeMode,
                      ),
                      const SizedBox(height: 14),
                    ],
                    if (state.activityGrid != null) ...[
                      ActivityGridSection(
                        report: state.activityGrid!,
                        selectedFeatureKey: state.activityFeatureKey,
                        onFeatureChanged: _controller.setActivityFeatureKey,
                        recommendedWindows: state.timeMode == AdminTimeMode.userLocal
                            ? const <MaintenanceWindowItem>[]
                            : (state.usageTrends?.recommendedWindows ??
                                const <MaintenanceWindowItem>[]),
                        timeMode: state.timeMode,
                        localTzOffsetMinutes: _controller.localTzOffsetMinutes,
                        enabled: !state.isLoading && !state.isRollingUp,
                      ),
                      const SizedBox(height: 14),
                    ],
                    if (state.settings != null) ...[
                      SettingsHeatmapSection(report: state.settings!),
                      const SizedBox(height: 14),
                    ],
                    if (state.heatmap != null) ...[
                      NudgeFunnelSection(summary: state.heatmap!.nudgeSummary),
                      const SizedBox(height: 14),
                    ],
                    if (state.aiSearchQuality != null) ...[
                      AiSearchQualitySection(report: state.aiSearchQuality!),
                    ],
                    const SizedBox(height: 24),
                  ] else if (state.errorMessage == null)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 48),
                      child: Center(
                        child: Text(
                          'No analytics data available.',
                          style: TextStyle(
                            fontSize: 14,
                            color: tokens.onSurfaceMuted,
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}
