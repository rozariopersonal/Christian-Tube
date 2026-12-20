import 'dart:ui';
import 'package:flutter/material.dart';

import '../../core/theme/app_tokens.dart';
import '../../features/engines/scripture/services/bible_download_manager.dart';
import '../../features/engines/scripture/services/online_bible_service.dart';
import 'bible_version_native_names.dart';
import 'bible_version_picker_sheet.dart';
import 'search_chip_button.dart';

/// An accent-themed pill trigger that displays the original Bible version code
/// alongside its native language script (e.g. `TAOBVSI தமிழ்`, `BSB English`,
/// `HIN_IRV हिन्दी`, `TEL_IRV తెలుగు`).
///
/// Features:
/// - Solid accent-colored border with a subtle lighter accent background fill.
/// - The canonical original version code in bold accent typography.
/// - The native language script in its own language (from [BibleVersionNativeNames]).
/// - Optional frosted glass styling for overlay media/feed surfaces.
/// - One-tap invocation of the global [BibleVersionPickerSheet].
class BibleVersionPill extends StatelessWidget {
  final String activeVersionId;
  final ValueChanged<String>? onSelectVersion;
  final VoidCallback? onOpenManager;
  final Set<String>? installedIdsOverride;
  final bool showAllCatalog;
  final bool isFrosted;
  final bool showLeadingIcon;
  final bool showDropdownChevron;
  final bool showNativeScript;

  /// Expand the translation title on dedicated search screens.
  final bool showFullVersionName;
  final bool showTranslationPrefix;
  final double fontSize;
  final EdgeInsetsGeometry padding;
  final double borderWidth;

  const BibleVersionPill({
    super.key,
    required this.activeVersionId,
    this.onSelectVersion,
    this.onOpenManager,
    this.installedIdsOverride,
    this.showAllCatalog = true,
    this.isFrosted = false,
    this.showLeadingIcon = false,
    this.showDropdownChevron = true,
    this.showNativeScript = false,
    this.showFullVersionName = false,
    this.showTranslationPrefix = true,
    this.fontSize = 13,
    this.padding = const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
    this.borderWidth = 1.2,
  });

  void _openSheet(BuildContext context) {
    BibleVersionPickerSheet.show(
      context,
      activeVersionId: activeVersionId,
      onSelectVersion: onSelectVersion,
      onOpenManager: onOpenManager,
      installedIdsOverride: installedIdsOverride,
      showAllCatalog: showAllCatalog,
    );
  }

  @override
  Widget build(BuildContext context) {
    OnlineBibleService.ensureAvailabilityChecked();
    final nativeScript = showNativeScript
        ? BibleVersionNativeNames.getNativeScript(activeVersionId)
        : '';

    final versionName = showFullVersionName
        ? BibleDownloadManager.getMeta(activeVersionId).name
        : activeVersionId;
    final visibleTitle = showFullVersionName && showTranslationPrefix
        ? 'Translation: $versionName'
        : versionName;

    final pillContent = BibleDropdownChip(
      label: visibleTitle,
      nativeScript: nativeScript,
      isFrosted: isFrosted,
      showLeadingIcon: showLeadingIcon,
      showDropdownChevron: showDropdownChevron,
      fontSize: fontSize,
      padding: padding,
      borderWidth: borderWidth,
    );

    final versionIdentity =
        showFullVersionName && versionName != activeVersionId
            ? '$versionName ($activeVersionId)'
            : activeVersionId;
    final tooltipMsg = nativeScript.isNotEmpty
        ? 'Bible Translation: $versionIdentity ($nativeScript)'
        : 'Bible Translation: $versionIdentity';

    return Semantics(
      button: true,
      label: tooltipMsg,
      child: Tooltip(
        message: tooltipMsg,
        excludeFromSemantics: showFullVersionName,
        child: Material(
          color: Colors.transparent,
          borderRadius: BorderRadius.circular(20),
          child: InkWell(
            borderRadius: BorderRadius.circular(20),
            onTap: () => _openSheet(context),
            child: isFrosted
                ? ClipRRect(
                    borderRadius: BorderRadius.circular(20),
                    child: BackdropFilter(
                      filter: ImageFilter.blur(sigmaX: 8, sigmaY: 8),
                      child: pillContent,
                    ),
                  )
                : showFullVersionName
                    ? ConstrainedBox(
                        constraints: const BoxConstraints(
                          minHeight: kMinInteractiveDimension,
                        ),
                        child: ExcludeSemantics(child: pillContent),
                      )
                    : pillContent,
          ),
        ),
      ),
    );
  }
}

/// Shared visual surface for Bible search dropdown triggers.
class BibleDropdownChip extends StatelessWidget {
  const BibleDropdownChip({
    super.key,
    required this.label,
    this.nativeScript = '',
    this.isFrosted = false,
    this.showLeadingIcon = false,
    this.showDropdownChevron = true,
    this.fontSize = 13,
    this.padding = const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
    this.borderWidth = 1.2,
  });

  final String label;
  final String nativeScript;
  final bool isFrosted;
  final bool showLeadingIcon;
  final bool showDropdownChevron;
  final double fontSize;
  final EdgeInsetsGeometry padding;
  final double borderWidth;

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final foreground = Theme.of(context).colorScheme.onPrimary;
    return SearchChipButton(
      label: label,
      selected: true,
      useOnboardingStyle: true,
      icon: showLeadingIcon ? Icons.menu_book_rounded : null,
      trailing: nativeScript.isEmpty && !showDropdownChevron
          ? null
          : Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (nativeScript.isNotEmpty)
                  Text(nativeScript,
                      style: TextStyle(
                        color: foreground,
                        fontSize: (fontSize - 1.5).clamp(9.5, 12.0),
                      )),
                if (showDropdownChevron)
                  Icon(Icons.keyboard_arrow_down_rounded,
                      size: 16, color: foreground),
              ],
            ),
      backgroundColor:
          isFrosted ? tokens.surface.withValues(alpha: 0.85) : null,
      padding: padding,
      labelFontSize: fontSize,
    );
  }
}
