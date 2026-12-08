import 'package:flutter/material.dart';
import '../../../../core/layout/adaptivity.dart';
import '../../../../core/theme/app_tokens.dart';
import '../models/audio_processor_models.dart';

class AudioProcessorChannelSection extends StatelessWidget {
  final List<AudioProcessorChannelStats> channels;

  const AudioProcessorChannelSection({super.key, required this.channels});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final isCompact = ScreenClass.of(context).isCompact;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                'Per-channel progress',
                style: Theme.of(context).textTheme.titleMedium?.copyWith(
                      color: tokens.onSurface,
                      fontWeight: FontWeight.bold,
                    ),
              ),
            ),
            Text(
              '${channels.length} channels',
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: tokens.onSurfaceMuted,
                  ),
            ),
          ],
        ),
        const SizedBox(height: 4),
        Text(
          'Daily devotion channels are shown first, followed by your priority channels.',
          style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: tokens.onSurfaceMuted,
              ),
        ),
        const SizedBox(height: 8),
        if (channels.isEmpty)
          const _EmptyReportSection(
            message: 'No channel totals are available yet.',
          )
        else if (isCompact)
          ...channels.map((channel) => _ChannelCard(channel: channel))
        else
          _ChannelTable(channels: channels),
      ],
    );
  }
}

class _ChannelCard extends StatelessWidget {
  final AudioProcessorChannelStats channel;

  const _ChannelCard({required this.channel});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  channel.channelName,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.titleSmall?.copyWith(
                        color: tokens.onSurface,
                        fontWeight: FontWeight.w600,
                      ),
                ),
              ),
              const SizedBox(width: 8),
              Text(
                '${channel.total} total',
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      color: tokens.onSurfaceMuted,
                    ),
              ),
            ],
          ),
          const SizedBox(height: 9),
          Wrap(
            spacing: 14,
            runSpacing: 5,
            children: [
              _ChannelValue(label: 'Processed', value: channel.completed),
              _ChannelValue(label: 'Pending', value: channel.pending),
              _ChannelValue(
                label: 'Errors',
                value: channel.errors,
                color: channel.errors > 0
                    ? Theme.of(context).colorScheme.error
                    : null,
              ),
              _ChannelValue(label: 'Skipped', value: channel.skipped),
              _ChannelValue(label: 'Stream ready', value: channel.streamReady),
              _ChannelValue(
                label: 'Awaiting URL',
                value: channel.streamAwaiting,
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _ChannelValue extends StatelessWidget {
  final String label;
  final int value;
  final Color? color;

  const _ChannelValue({required this.label, required this.value, this.color});

  @override
  Widget build(BuildContext context) {
    return Text.rich(
      TextSpan(
        text: '$label ',
        style: Theme.of(context).textTheme.bodySmall?.copyWith(
              color: context.tokens.onSurfaceMuted,
            ),
        children: [
          TextSpan(
            text: '$value',
            style: Theme.of(context).textTheme.bodySmall?.copyWith(
              color: color ?? context.tokens.onSurface,
              fontWeight: FontWeight.w600,
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          ),
        ],
      ),
    );
  }
}

class _ChannelTable extends StatelessWidget {
  final List<AudioProcessorChannelStats> channels;

  const _ChannelTable({required this.channels});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final headerStyle = Theme.of(context).textTheme.labelSmall?.copyWith(
          color: tokens.onSurfaceMuted,
          fontWeight: FontWeight.w600,
        );
    final cellStyle = Theme.of(context).textTheme.bodySmall?.copyWith(
      color: tokens.onSurface,
      fontFeatures: const [FontFeature.tabularFigures()],
    );
    return Container(
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      clipBehavior: Clip.antiAlias,
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: DataTable(
          columnSpacing: 22,
          horizontalMargin: 12,
          headingRowHeight: 38,
          dataRowMinHeight: 42,
          dataRowMaxHeight: 52,
          headingTextStyle: headerStyle,
          dataTextStyle: cellStyle,
          columns: const [
            DataColumn(label: Text('Channel')),
            DataColumn(label: Text('Total'), numeric: true),
            DataColumn(label: Text('Processed'), numeric: true),
            DataColumn(label: Text('Pending'), numeric: true),
            DataColumn(label: Text('Errors'), numeric: true),
            DataColumn(label: Text('Skipped'), numeric: true),
            DataColumn(label: Text('Stream ready'), numeric: true),
            DataColumn(label: Text('Awaiting URL'), numeric: true),
          ],
          rows: channels
              .map(
                (channel) => DataRow(
                  cells: [
                    DataCell(SizedBox(
                      width: 220,
                      child: Text(
                        channel.channelName,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                    )),
                    DataCell(Text('${channel.total}')),
                    DataCell(Text('${channel.completed}')),
                    DataCell(Text('${channel.pending}')),
                    DataCell(Text('${channel.errors}')),
                    DataCell(Text('${channel.skipped}')),
                    DataCell(Text('${channel.streamReady}')),
                    DataCell(Text('${channel.streamAwaiting}')),
                  ],
                ),
              )
              .toList(growable: false),
        ),
      ),
    );
  }
}

class AudioProcessorDeviceSection extends StatelessWidget {
  final LocalAudioJobSummary summary;
  final List<LocalAudioJobRecord> recentJobs;
  final bool running;
  final String liveStatus;
  final int progressDone;
  final int progressTotal;
  final LocalAudioProcessorRunSnapshot runSnapshot;

  const AudioProcessorDeviceSection({
    super.key,
    required this.summary,
    required this.recentJobs,
    required this.running,
    required this.liveStatus,
    required this.progressDone,
    required this.progressTotal,
    required this.runSnapshot,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final latest = recentJobs.isEmpty ? null : recentJobs.first;
    final lastCompleted = summary.lastCompletedAt;
    final dateLabel = lastCompleted == null
        ? 'No completed jobs saved on this device'
        : 'Last completed ${_relativeTime(lastCompleted)}';
    final isRunning = running || runSnapshot.running;
    final displayedStatus = running ? liveStatus : runSnapshot.status;
    final displayedDone = running ? progressDone : runSnapshot.completed;
    final displayedTotal = running ? progressTotal : runSnapshot.total;
    final statusColor = isRunning
        ? Theme.of(context).colorScheme.primary
        : tokens.onSurfaceMuted;

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.phone_android_rounded, color: tokens.accent, size: 20),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'This Android device',
                  style: Theme.of(context).textTheme.titleSmall?.copyWith(
                        color: tokens.onSurface,
                        fontWeight: FontWeight.bold,
                      ),
                ),
              ),
              Text(
                isRunning ? 'Processing' : 'Idle',
                style: Theme.of(context).textTheme.labelMedium?.copyWith(
                      color: statusColor,
                      fontWeight: FontWeight.w600,
                    ),
              ),
            ],
          ),
          const SizedBox(height: 3),
          Text(
            '$dateLabel · Cleared when you sign out',
            style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: tokens.onSurfaceMuted,
                ),
          ),
          if (isRunning) ...[
            const SizedBox(height: 10),
            LinearProgressIndicator(
              value: displayedTotal > 0 ? displayedDone / displayedTotal : null,
            ),
            const SizedBox(height: 5),
            Text(
              displayedStatus,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: tokens.onSurface,
                  ),
            ),
          ] else if (latest != null) ...[
            const SizedBox(height: 9),
            Text(
              'Last local job: ${latest.title}',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: tokens.onSurface,
                    fontWeight: FontWeight.w600,
                  ),
            ),
            Text(
              '${latest.channelName} · ${latest.status}${latest.error == null ? '' : ' · ${latest.error}'}',
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: latest.status == 'failed'
                        ? Theme.of(context).colorScheme.error
                        : tokens.onSurfaceMuted,
                  ),
            ),
          ],
          const SizedBox(height: 12),
          Wrap(
            spacing: 18,
            runSpacing: 8,
            children: [
              _DeviceCount(label: 'Tracked', value: summary.total),
              _DeviceCount(label: 'Processed', value: summary.completed),
              _DeviceCount(label: 'Pending', value: summary.pending),
              _DeviceCount(
                label: 'Errors',
                value: summary.errors,
                color: summary.errors > 0
                    ? Theme.of(context).colorScheme.error
                    : null,
              ),
              _DeviceCount(label: 'Skipped', value: summary.skipped),
            ],
          ),
          if (recentJobs.isNotEmpty) ...[
            const SizedBox(height: 12),
            Divider(height: 1, color: tokens.surfaceBorder),
            const SizedBox(height: 8),
            Text(
              'Recent jobs on this device',
              style: Theme.of(context).textTheme.labelMedium?.copyWith(
                    color: tokens.onSurface,
                    fontWeight: FontWeight.w600,
                  ),
            ),
            const SizedBox(height: 4),
            ...recentJobs.take(5).map((job) => _LocalJobRow(job: job)),
          ],
        ],
      ),
    );
  }

  String _relativeTime(DateTime at) {
    final elapsed = DateTime.now().difference(at.toLocal());
    if (elapsed.inMinutes < 1) return 'just now';
    if (elapsed.inHours < 1) return '${elapsed.inMinutes}m ago';
    if (elapsed.inDays < 1) return '${elapsed.inHours}h ago';
    return '${elapsed.inDays}d ago';
  }
}

class _DeviceCount extends StatelessWidget {
  final String label;
  final int value;
  final Color? color;

  const _DeviceCount({required this.label, required this.value, this.color});

  @override
  Widget build(BuildContext context) => Text.rich(
        TextSpan(
          text: '$label ',
          style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: context.tokens.onSurfaceMuted,
              ),
          children: [
            TextSpan(
              text: '$value',
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: color ?? context.tokens.onSurface,
                fontWeight: FontWeight.w600,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ],
        ),
      );
}

class _LocalJobRow extends StatelessWidget {
  final LocalAudioJobRecord job;

  const _LocalJobRow({required this.job});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final color = job.status == 'failed'
        ? Theme.of(context).colorScheme.error
        : job.status == 'completed'
            ? Theme.of(context).colorScheme.primary
            : tokens.onSurfaceMuted;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: [
          Expanded(
            child: Text(
              '${job.channelName} · ${job.title}',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: tokens.onSurface,
                  ),
            ),
          ),
          const SizedBox(width: 8),
          Text(
            job.status,
            style: Theme.of(context).textTheme.labelSmall?.copyWith(
                  color: color,
                  fontWeight: FontWeight.w600,
                ),
          ),
        ],
      ),
    );
  }
}

class _EmptyReportSection extends StatelessWidget {
  final String message;

  const _EmptyReportSection({required this.message});

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 12),
        child: Text(
          message,
          style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: context.tokens.onSurfaceMuted,
              ),
        ),
      );
}
