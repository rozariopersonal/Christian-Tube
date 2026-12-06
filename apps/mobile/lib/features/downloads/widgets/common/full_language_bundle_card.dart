import 'package:flutter/material.dart';

import '../../../../core/dimens.dart';
import '../../../../core/theme/app_tokens.dart';
import '../../controllers/downloads_controller.dart';
import '../../services/download_catalog_and_tracker_helper.dart';

/// Compact card allowing 1-tap offline bundle installation for a selected
/// language, replacing the legacy multi-card language pack wall.
class FullLanguageBundleCard extends StatefulWidget {
  final DownloadsController controller;

  const FullLanguageBundleCard({
    super.key,
    required this.controller,
  });

  @override
  State<FullLanguageBundleCard> createState() => _FullLanguageBundleCardState();
}

class _FullLanguageBundleCardState extends State<FullLanguageBundleCard> {
  static const List<String> _chipOrder = ['ta', 'en', 'hi', 'te', 'ml', 'de'];

  static const Map<String, String> _chipLabels = {
    'ta': 'Tamil',
    'en': 'English',
    'hi': 'Hindi',
    'te': 'Telugu',
    'ml': 'Malayalam',
    'de': 'German',
  };

  String _selectedCode = 'ta';

  LanguagePackDef get _selectedPack {
    return DownloadsController.languagePacks.firstWhere(
      (p) => p.code == _selectedCode,
      orElse: () => DownloadsController.languagePacks.first,
    );
  }

  String _packDescription(LanguagePackDef pack) {
    final parts = <String>['Bible'];
    if (pack.dictId != null) parts.add('Dictionary');
    if (pack.artLang != null) parts.add('Articles');
    if (pack.includeSongs) parts.add('Songbook');
    return '${pack.nativeName} • ${parts.join(', ')} • ${pack.sizeDisplay}';
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;

    return ListenableBuilder(
      listenable: widget.controller,
      builder: (context, _) {
        final pack = _selectedPack;
        final isInstalled = widget.controller.isLanguagePackInstalled(pack.code);
        final isDownloading =
            widget.controller.isLanguagePackDownloading(pack.code);

        final buttonLabel = isDownloading
            ? 'Syncing…'
            : isInstalled
                ? 'Ready ✓'
                : 'Get ${pack.name}';

        return Container(
          padding: const EdgeInsets.all(AppDimens.lg),
          decoration: BoxDecoration(
            color: tokens.surface,
            borderRadius: BorderRadius.circular(AppDimens.radiusLg),
            border: Border.all(color: tokens.surfaceBorder),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(AppDimens.sm),
                    decoration: BoxDecoration(
                      color: colorScheme.primary.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(AppDimens.radiusMd),
                    ),
                    child: Icon(
                      Icons.translate_rounded,
                      color: colorScheme.primary,
                      size: 20,
                    ),
                  ),
                  const SizedBox(width: AppDimens.md),
                  Expanded(
                    child: Text(
                      'Full Language Bundle',
                      style: textTheme.titleMedium?.copyWith(
                        color: tokens.onSurface,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: AppDimens.md),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    for (var i = 0; i < _chipOrder.length; i++) ...[
                      if (i > 0) const SizedBox(width: AppDimens.sm),
                      ChoiceChip(
                        label: Text(_chipLabels[_chipOrder[i]] ?? _chipOrder[i]),
                        selected: _selectedCode == _chipOrder[i],
                        onSelected: (selected) {
                          if (selected) {
                            setState(() => _selectedCode = _chipOrder[i]);
                          }
                        },
                        selectedColor:
                            colorScheme.primary.withValues(alpha: 0.16),
                        backgroundColor: tokens.surfaceVariant,
                        side: BorderSide(
                          color: _selectedCode == _chipOrder[i]
                              ? colorScheme.primary
                              : tokens.surfaceBorder,
                        ),
                        labelStyle: textTheme.bodyMedium?.copyWith(
                          color: _selectedCode == _chipOrder[i]
                              ? colorScheme.primary
                              : tokens.onSurface,
                          fontWeight: _selectedCode == _chipOrder[i]
                              ? FontWeight.w600
                              : FontWeight.w500,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: AppDimens.md),
              Text(
                _packDescription(pack),
                style: textTheme.bodyMedium?.copyWith(
                  color: tokens.onSurfaceMuted,
                ),
              ),
              const SizedBox(height: AppDimens.md),
              SizedBox(
                width: double.infinity,
                child: FilledButton.tonal(
                  onPressed: (isInstalled || isDownloading)
                      ? null
                      : () => widget.controller.downloadLanguagePack(pack.code),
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
                  child: Text(
                    buttonLabel,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}
