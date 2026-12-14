import 'dart:ui';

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
    final notes = releaseHighlights(
      widget.updateData['releaseNotes'] as String? ?? '',
    );
    final size = widget.updateData['sizeBytes'] as int? ?? 0;
    final url = widget.updateData['downloadUrl'] as String? ?? '';

    return Dialog(
      backgroundColor: Colors.transparent,
      elevation: 0,
      insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 380),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(24),
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: 20, sigmaY: 20),
            child: Container(
              decoration: BoxDecoration(
                color: tokens.surface.withValues(
                  alpha: tokens.isDark ? 0.80 : 0.86,
                ),
                borderRadius: BorderRadius.circular(24),
                border: Border.all(color: tokens.surfaceBorder),
              ),
              child: SingleChildScrollView(
                child: ListenableBuilder(
                  listenable: _download,
                  builder: (context, _) {
                    final state = _download.state;
                    return Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        _buildHeader(
                          theme,
                          tokens,
                          colorScheme,
                          state,
                          version,
                          size,
                        ),
                        Padding(
                          padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
                          child: _buildBody(
                            context,
                            theme,
                            tokens,
                            colorScheme,
                            state,
                            version,
                            size,
                            notes,
                            url,
                          ),
                        ),
                      ],
                    );
                  },
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildHeader(
    ThemeData theme,
    AppTokens tokens,
    ColorScheme colorScheme,
    UpdateDownloadState state,
    String version,
    int size,
  ) {
    final String title;
    final String subtitle;
    final IconData icon;

    if (state.downloading) {
      title = state.retrying ? 'Reconnecting…' : 'Downloading Update';
      subtitle = state.total > 0
          ? 'v$version · ${_formatMb(state.received)} / ${_formatMb(state.total)} MB'
          : 'v$version';
      icon = Icons.downloading_rounded;
    } else if (state.path != null) {
      title = 'Ready to Install';
      subtitle = 'v$version · Download complete';
      icon = Icons.check_circle_outline_rounded;
    } else if (state.error != null) {
      title = 'Update Failed';
      subtitle = 'v$version · Connection interrupted';
      icon = Icons.error_outline_rounded;
    } else {
      title = 'Update Available';
      subtitle = size > 0 ? 'v$version · ${_formatMb(size)} MB' : 'v$version';
      icon = Icons.cloud_download_rounded;
    }

    final isError = state.error != null && !state.downloading && state.path == null;
    final badgeBg = isError
        ? colorScheme.error.withValues(alpha: 0.14)
        : colorScheme.primary.withValues(alpha: 0.14);
    final badgeFg = isError ? colorScheme.error : colorScheme.primary;

    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 16),
      child: Row(
        children: [
          Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(
              color: badgeBg,
              borderRadius: BorderRadius.circular(14),
            ),
            child: Icon(icon, color: badgeFg, size: 24),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: theme.textTheme.titleMedium?.copyWith(
                    color: tokens.onSurface,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  subtitle,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.bodySmall?.copyWith(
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

  Widget _buildBody(
    BuildContext context,
    ThemeData theme,
    AppTokens tokens,
    ColorScheme colorScheme,
    UpdateDownloadState state,
    String version,
    int size,
    List<String> notes,
    String url,
  ) {
    if (state.downloading) {
      return _buildDownloadingBody(theme, tokens, colorScheme, state);
    }
    if (state.path != null) {
      return _buildCompleteBody(context, theme, tokens, colorScheme, state, url);
    }
    return _buildAvailableBody(
      context,
      theme,
      tokens,
      colorScheme,
      state,
      version,
      size,
      notes,
      url,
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
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: tokens.surfaceVariant.withValues(alpha: 0.65),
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
                      state.retrying ? 'Reconnecting…' : 'Downloading…',
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: tokens.onSurface,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  if (pct != null)
                    Text(
                      pct,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: colorScheme.primary,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 10),
              ClipRRect(
                borderRadius: BorderRadius.circular(999),
                child: LinearProgressIndicator(
                  value: progress,
                  minHeight: 8,
                  backgroundColor: tokens.surfaceBorder,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        Align(
          alignment: Alignment.centerRight,
          child: OutlinedButton(
            onPressed: _download.cancel,
            child: const Text('Cancel'),
          ),
        ),
      ],
    );
  }

  Widget _buildCompleteBody(
    BuildContext context,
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
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: colorScheme.primary.withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(16),
            border: Border.all(
              color: colorScheme.primary.withValues(alpha: 0.25),
            ),
          ),
          child: Text(
            'The update package has been verified and is ready to install.',
            style: theme.textTheme.bodyMedium?.copyWith(
              color: tokens.onSurface,
            ),
          ),
        ),
        const SizedBox(height: 18),
        Row(
          mainAxisAlignment: MainAxisAlignment.end,
          children: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Later'),
            ),
            const SizedBox(width: 8),
            FilledButton(
              onPressed: () => UpdateService.launchApkInstaller(state.path!, url),
              child: const Text('Install Now'),
            ),
          ],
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
    int size,
    List<String> notes,
    String url,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (notes.isNotEmpty) ...[
          Container(
            padding: const EdgeInsets.only(top: 14),
            decoration: BoxDecoration(
              border: Border(top: BorderSide(color: tokens.surfaceBorder)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  "WHAT'S NEW",
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: tokens.onSurfaceMuted,
                    fontWeight: FontWeight.w600,
                    letterSpacing: 0.8,
                  ),
                ),
                const SizedBox(height: 10),
                ...notes.take(3).map(
                  (note) => Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Container(
                          width: 20,
                          height: 20,
                          margin: const EdgeInsets.only(top: 1),
                          decoration: BoxDecoration(
                            color: colorScheme.primary.withValues(alpha: 0.14),
                            shape: BoxShape.circle,
                          ),
                          child: Icon(
                            Icons.check_rounded,
                            size: 13,
                            color: colorScheme.primary,
                          ),
                        ),
                        const SizedBox(width: 10),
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
              ],
            ),
          ),
          const SizedBox(height: 8),
        ],
        if (state.error != null) ...[
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: colorScheme.error.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: colorScheme.error.withValues(alpha: 0.3),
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
          const SizedBox(height: 14),
        ],
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 8,
          runSpacing: 6,
          children: [
            TextButton(
              onPressed: version.isEmpty
                  ? null
                  : () async {
                      await UpdatePreferences.skip(version);
                      if (context.mounted) {
                        Navigator.pop(context);
                      }
                    },
              style: TextButton.styleFrom(
                foregroundColor: tokens.onSurfaceMuted,
                padding: const EdgeInsets.symmetric(horizontal: 8),
              ),
              child: const Text('Skip version'),
            ),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              alignment: WrapAlignment.end,
              children: [
                TextButton(
                  onPressed: () => Navigator.pop(context),
                  child: const Text('Later'),
                ),
                FilledButton(
                  onPressed: url.isEmpty ? null : () => _download.start(url, size),
                  child: Text(state.error == null ? 'Update Now' : 'Retry'),
                ),
              ],
            ),
          ],
        ),
      ],
    );
  }
}
