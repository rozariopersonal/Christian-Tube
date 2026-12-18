import 'package:flutter/material.dart';

import '../../../../shared/ui/channel_selection_indicator.dart';

import '../../../../core/dimens.dart';
import '../../../../core/layout/content_width.dart';
import '../../../../core/theme/app_tokens.dart';
import '../../controllers/downloads_controller.dart';
import '../../models/storage_breakdown.dart';

/// Modal bottom sheet providing granular, 1-tap offline storage cleanup.
class SmartStorageCleanupSheet extends StatefulWidget {
  final DownloadsController controller;

  const SmartStorageCleanupSheet({
    super.key,
    required this.controller,
  });

  static Future<void> show(
    BuildContext context,
    DownloadsController controller,
  ) {
    final tokens = context.tokens;
    return showAdaptiveBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: tokens.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(
          top: Radius.circular(AppDimens.radiusPill),
        ),
      ),
      builder: (ctx) => SmartStorageCleanupSheet(controller: controller),
    );
  }

  @override
  State<SmartStorageCleanupSheet> createState() =>
      _SmartStorageCleanupSheetState();
}

class _SmartStorageCleanupSheetState extends State<SmartStorageCleanupSheet> {
  bool _cleanAudio = false;
  bool _cleanFonts = false;
  bool _cleanArticles = false;
  bool _cleanSongs = false;
  bool _isCleaning = false;

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;

    return ListenableBuilder(
      listenable: widget.controller,
      builder: (context, _) {
        final storage = widget.controller.state.storage;

        final canCleanAudio = storage.audioBytes > 0;
        final canCleanFonts = storage.fontsBytes > 0;
        final canCleanArticles = storage.articlesBytes > 0;
        final canCleanSongs = storage.songsBytes > 0;

        var reclaimBytes = 0;
        if (_cleanAudio && canCleanAudio) reclaimBytes += storage.audioBytes;
        if (_cleanFonts && canCleanFonts) reclaimBytes += storage.fontsBytes;
        if (_cleanArticles && canCleanArticles) {
          reclaimBytes += storage.articlesBytes;
        }
        if (_cleanSongs && canCleanSongs) reclaimBytes += storage.songsBytes;

        final reclaimFormatted = reclaimBytes > 0
            ? StorageBreakdown.formatBytes(reclaimBytes)
            : '0 MB';

        final hasCleanable = canCleanAudio ||
            canCleanFonts ||
            canCleanArticles ||
            canCleanSongs;

        return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
          AppDimens.lg,
          AppDimens.md,
          AppDimens.lg,
          AppDimens.lg,
        ),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 36,
                  height: 4,
                  decoration: BoxDecoration(
                    color: tokens.surfaceBorder,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              const SizedBox(height: AppDimens.lg),
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(AppDimens.sm),
                    decoration: BoxDecoration(
                      color: colorScheme.error.withValues(alpha: 0.12),
                      shape: BoxShape.circle,
                    ),
                    child: Icon(
                      Icons.cleaning_services_rounded,
                      color: colorScheme.error,
                      size: 22,
                    ),
                  ),
                  const SizedBox(width: AppDimens.md),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Smart Storage Cleaner',
                          style: textTheme.titleMedium?.copyWith(
                            color: tokens.onSurface,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          'Select cache categories to safely reclaim space on your device.',
                          style: textTheme.bodyMedium?.copyWith(
                            color: tokens.onSurfaceMuted,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: AppDimens.lg),
              if (storage.audioBytes > 0)
                _buildCleanupOption(
                  title: 'Downloaded Audio Sermons',
                  subtitle:
                      '${storage.audioTracksCount} tracks in ${storage.audioSeriesCount} series',
                  size: storage.audioFormatted,
                  icon: Icons.headphones_rounded,
                  value: _cleanAudio,
                  onChanged: (v) => setState(() => _cleanAudio = v ?? false),
                ),
              if (storage.fontsBytes > 0)
                _buildCleanupOption(
                  title: 'Reader Typography Fonts',
                  subtitle: '${storage.fontsCount} downloaded reader fonts',
                  size: storage.fontsFormatted,
                  icon: Icons.font_download_rounded,
                  value: _cleanFonts,
                  onChanged: (v) => setState(() => _cleanFonts = v ?? false),
                ),
              if (storage.articlesBytes > 0)
                _buildCleanupOption(
                  title: 'Offline Topical Articles',
                  subtitle: '${storage.articlesCount} languages cached',
                  size: storage.articlesFormatted,
                  icon: Icons.article_rounded,
                  value: _cleanArticles,
                  onChanged: (v) => setState(() => _cleanArticles = v ?? false),
                ),
              if (storage.songsBytes > 0)
                _buildCleanupOption(
                  title: 'Offline Songbook',
                  subtitle: 'Cached hymns and lyrics database',
                  size: storage.songsFormatted,
                  icon: Icons.music_note_rounded,
                  value: _cleanSongs,
                  onChanged: (v) => setState(() => _cleanSongs = v ?? false),
                ),
              if (!hasCleanable)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: AppDimens.xl),
                  child: Center(
                    child: Text(
                      'No non-essential caches present. Only core Bible and Dictionary databases are installed.',
                      textAlign: TextAlign.center,
                      style: textTheme.bodyMedium?.copyWith(
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                  ),
                ),
              const SizedBox(height: AppDimens.lg),
              SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  onPressed: reclaimBytes > 0 && !_isCleaning
                      ? () async {
                          setState(() => _isCleaning = true);
                          try {
                            await widget.controller.smartClean(
                              clearAudio: _cleanAudio && canCleanAudio,
                              clearFonts: _cleanFonts && canCleanFonts,
                              clearArticles: _cleanArticles && canCleanArticles,
                              clearSongs: _cleanSongs && canCleanSongs,
                            );
                          } finally {
                            if (mounted) {
                              setState(() => _isCleaning = false);
                            }
                          }
                          if (context.mounted) {
                            Navigator.pop(context);
                          }
                        }
                      : null,
                  icon: const Icon(Icons.delete_sweep_rounded, size: 18),
                  label: Text(
                    _isCleaning
                        ? 'Cleaning…'
                        : reclaimBytes > 0
                            ? 'Clean Up $reclaimFormatted'
                            : 'Select items to clean',
                  ),
                  style: FilledButton.styleFrom(
                    backgroundColor: colorScheme.error,
                    foregroundColor: colorScheme.onError,
                    minimumSize: const Size(0, AppDimens.minTouchTarget),
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppDimens.lg,
                      vertical: AppDimens.md,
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

  Widget _buildCleanupOption({
    required String title,
    required String subtitle,
    required String size,
    required IconData icon,
    required bool value,
    required ValueChanged<bool?> onChanged,
  }) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;

    return Padding(
      padding: const EdgeInsets.only(bottom: AppDimens.md),
      child: Material(
        color: tokens.surfaceVariant,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppDimens.radiusMd),
          side: BorderSide(
            color: value
                ? tokens.accent.withValues(alpha: 0.5)
                : tokens.surfaceBorder,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: MergeSemantics(
          child: Semantics(
            checked: value,
            child: ListTile(
              enabled: !_isCleaning,
              onTap: _isCleaning ? null : () => onChanged(!value),
              trailing: ChannelSelectionIndicator(selected: value),
              leading: Container(
                padding: const EdgeInsets.all(AppDimens.sm),
                decoration: BoxDecoration(
                  color: tokens.surface,
                  borderRadius: BorderRadius.circular(AppDimens.radiusSm),
                ),
                child: Icon(icon, size: 20, color: tokens.onSurface),
              ),
              title: Text(
                title,
                style: textTheme.bodyMedium?.copyWith(
                  color: tokens.onSurface,
                  fontWeight: FontWeight.bold,
                ),
              ),
              subtitle: Text(
                '$subtitle • $size',
                style: textTheme.bodyMedium?.copyWith(
                  color: tokens.onSurfaceMuted,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
