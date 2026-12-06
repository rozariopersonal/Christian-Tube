import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';

import '../controllers/update_download_controller.dart';
import '../services/release_highlights.dart';
import '../services/update_preferences.dart';
import '../update_service.dart';

class UpdateDialog extends StatefulWidget {
  const UpdateDialog({
    super.key,
    required this.updateData,
    @visibleForTesting this.controller,
  });
  final Map<String, dynamic> updateData;
  final UpdateDownloadController? controller;

  static Future<void> show(BuildContext context, Map<String, dynamic> data) {
    if (kIsWeb) return Future.value();
    return showDialog<void>(
      context: context,
      builder: (_) => UpdateDialog(updateData: data),
    );
  }

  @override
  State<UpdateDialog> createState() => _UpdateDialogState();
}

class _UpdateDialogState extends State<UpdateDialog> {
  late final UpdateDownloadController _download =
      widget.controller ?? UpdateDownloadController();

  @override
  void dispose() {
    if (widget.controller == null) {
      _download.dispose();
    }
    super.dispose();
  }

  String _formatMb(int bytes) => (bytes / (1024 * 1024)).toStringAsFixed(1);

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final colorScheme = theme.colorScheme;
    final version = widget.updateData['latestVersion'] as String? ?? '';
    final current = widget.updateData['currentVersion'] as String? ?? '';
    final notes = releaseHighlights(
      widget.updateData['releaseNotes'] as String? ?? '',
    );
    final size = widget.updateData['sizeBytes'] as int? ?? 0;
    final url = widget.updateData['downloadUrl'] as String? ?? '';
    final releaseUrl = widget.updateData['releaseUrl'] as String? ?? '';

    return Dialog(
      backgroundColor: tokens.surface,
      insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(24),
        side: BorderSide(color: tokens.surfaceBorder),
      ),
      clipBehavior: Clip.antiAlias,
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420),
        child: SingleChildScrollView(
          child: ListenableBuilder(
            listenable: _download,
            builder: (context, _) {
              final state = _download.state;
              return Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _buildHeader(theme, tokens, colorScheme, size),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 18, 20, 20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (state.downloading)
                          _buildDownloadingBody(theme, tokens, colorScheme, state)
                        else if (state.path != null)
                          _buildCompleteBody(theme, tokens, colorScheme, state, url)
                        else
                          _buildAvailableBody(
                            context,
                            theme,
                            tokens,
                            colorScheme,
                            state,
                            version,
                            current,
                            size,
                            notes,
                            url,
                            releaseUrl,
                          ),
                      ],
                    ),
                  ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }

  Widget _buildHeader(
    ThemeData theme,
    AppTokens tokens,
    ColorScheme colorScheme,
    int size,
  ) {
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 16),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            colorScheme.primary.withValues(alpha: 0.16),
            colorScheme.primary.withValues(alpha: 0.04),
            tokens.surface,
          ],
        ),
        border: Border(bottom: BorderSide(color: tokens.surfaceBorder)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(
              color: colorScheme.primary,
              borderRadius: BorderRadius.circular(14),
            ),
            child: Icon(
              Icons.cloud_download_rounded,
              color: colorScheme.onPrimary,
              size: 24,
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Update Available!',
                  style: theme.textTheme.titleLarge?.copyWith(
                    color: tokens.onSurface,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  size > 0
                      ? 'New release · ${_formatMb(size)} MB'
                      : 'A new version is ready when you are.',
                  style: theme.textTheme.bodyMedium?.copyWith(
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

  Widget _buildDownloadingBody(
    ThemeData theme,
    AppTokens tokens,
    ColorScheme colorScheme,
    UpdateDownloadState state,
  ) {
    final hasProgress = state.total > 0 && !state.retrying;
    final progress = hasProgress ? (state.received / state.total).clamp(0.0, 1.0) : null;
    final pct = progress != null ? '${(progress * 100).round()}%' : null;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: tokens.surfaceElevated,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: tokens.surfaceBorder),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      state.retrying ? 'Reconnecting…' : 'Downloading update…',
                      style: theme.textTheme.titleMedium?.copyWith(
                        color: tokens.onSurface,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  if (pct != null)
                    Text(
                      pct,
                      style: theme.textTheme.titleMedium?.copyWith(
                        color: colorScheme.primary,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: LinearProgressIndicator(
                  value: progress,
                  minHeight: 8,
                  backgroundColor: tokens.surfaceBorder,
                ),
              ),
              if (state.total > 0) ...[
                const SizedBox(height: 10),
                Text(
                  '${_formatMb(state.received)} / ${_formatMb(state.total)} MB',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: tokens.onSurfaceMuted,
                  ),
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 16),
        OutlinedButton(
          onPressed: _download.cancel,
          style: OutlinedButton.styleFrom(
            padding: const EdgeInsets.symmetric(vertical: 12),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
            ),
          ),
          child: const Text('Cancel Download'),
        ),
      ],
    );
  }

  Widget _buildCompleteBody(
    ThemeData theme,
    AppTokens tokens,
    ColorScheme colorScheme,
    UpdateDownloadState state,
    String url,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: colorScheme.primaryContainer.withValues(alpha: 0.35),
            borderRadius: BorderRadius.circular(16),
            border: Border.all(
              color: colorScheme.primary.withValues(alpha: 0.3),
            ),
          ),
          child: Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: colorScheme.primary.withValues(alpha: 0.16),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(
                  Icons.check_rounded,
                  color: colorScheme.primary,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Download complete',
                      style: theme.textTheme.titleMedium?.copyWith(
                        color: tokens.onSurface,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Continue in the Android installer.',
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 18),
        FilledButton.icon(
          onPressed: () => UpdateService.launchApkInstaller(state.path!, url),
          icon: const Icon(Icons.install_mobile_rounded),
          label: const Text('Open installer'),
          style: FilledButton.styleFrom(
            padding: const EdgeInsets.symmetric(vertical: 14),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
            ),
          ),
        ),
        const SizedBox(height: 6),
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Close'),
        ),
      ],
    );
  }

  Widget _buildAvailableBody(
    BuildContext context,
    ThemeData theme,
    AppTokens tokens,
    ColorScheme colorScheme,
    UpdateDownloadState state,
    String version,
    String current,
    int size,
    List<String> notes,
    String url,
    String releaseUrl,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          decoration: BoxDecoration(
            color: tokens.surfaceElevated,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: tokens.surfaceBorder),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'AVAILABLE VERSION',
                style: theme.textTheme.labelSmall?.copyWith(
                  color: tokens.onSurfaceMuted,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.6,
                ),
              ),
              const SizedBox(height: 6),
              Wrap(
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 8,
                runSpacing: 6,
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: colorScheme.primary.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: Text(
                      version,
                      style: theme.textTheme.titleSmall?.copyWith(
                        color: colorScheme.primary,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  if (current.isNotEmpty)
                    Text(
                      'from $current',
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                  if (size > 0)
                    Text(
                      '· ${_formatMb(size)} MB',
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 18),
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 8,
          runSpacing: 4,
          children: [
            Text(
              "What's New",
              style: theme.textTheme.titleMedium?.copyWith(
                color: tokens.onSurface,
                fontWeight: FontWeight.w700,
              ),
            ),
            if (releaseUrl.isNotEmpty)
              TextButton(
                style: TextButton.styleFrom(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                ),
                onPressed: () => UpdateService.openInBrowser(releaseUrl),
                child: const Text('View full release notes'),
              ),
          ],
        ),
        const SizedBox(height: 10),
        if (notes.isEmpty)
          Text(
            'No release notes available.',
            style: theme.textTheme.bodyMedium?.copyWith(
              color: tokens.onSurfaceMuted,
            ),
          )
        else
          ...notes.map(
            (note) => Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: tokens.surfaceElevated,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: tokens.surfaceBorder),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 24,
                    height: 24,
                    margin: const EdgeInsets.only(right: 10),
                    decoration: BoxDecoration(
                      color: colorScheme.primary.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Icon(
                      Icons.bolt_rounded,
                      size: 15,
                      color: colorScheme.primary,
                    ),
                  ),
                  Expanded(
                    child: Text(
                      note,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: tokens.onSurface,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        if (state.error != null) ...[
          const SizedBox(height: 6),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: colorScheme.errorContainer.withValues(alpha: 0.35),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: colorScheme.error.withValues(alpha: 0.4),
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  state.error!,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: colorScheme.error,
                  ),
                ),
                if (url.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  TextButton(
                    style: TextButton.styleFrom(
                      padding: const EdgeInsets.symmetric(horizontal: 4),
                    ),
                    onPressed: () => UpdateService.openInBrowser(url),
                    child: const Text('Download in browser'),
                  ),
                ],
              ],
            ),
          ),
        ],
        const SizedBox(height: 12),
        FilledButton.icon(
          onPressed: url.isEmpty ? null : () => _download.start(url, size),
          icon: const Icon(Icons.download_rounded),
          label: Text(state.error == null ? 'Update Now' : 'Retry'),
          style: FilledButton.styleFrom(
            padding: const EdgeInsets.symmetric(vertical: 14),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
            ),
          ),
        ),
        const SizedBox(height: 6),
        OverflowBar(
          alignment: MainAxisAlignment.spaceBetween,
          overflowAlignment: OverflowBarAlignment.center,
          children: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Later'),
            ),
            TextButton(
              onPressed: version.isEmpty
                  ? null
                  : () async {
                      await UpdatePreferences.skip(version);
                      if (context.mounted) {
                        Navigator.pop(context);
                      }
                    },
              child: const Text('Skip this version'),
            ),
          ],
        ),
      ],
    );
  }
}
