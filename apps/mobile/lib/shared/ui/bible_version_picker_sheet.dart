import 'package:flutter/material.dart';

import '../../core/layout/adaptive_sheet_frame.dart';
import '../../core/layout/content_width.dart';
import '../../core/services/user_preference_service.dart';
import '../../core/theme/app_tokens.dart';
import '../../features/engines/scripture/services/bible_download_manager.dart';
import '../../features/engines/scripture/services/bible_recent_versions_service.dart';
import '../../features/engines/scripture/services/online_bible_service.dart';
import 'bible_translation_list.dart';

/// Reader sheet for changing the current translation.
class BibleVersionPickerSheet extends StatefulWidget {
  const BibleVersionPickerSheet({
    super.key,
    required this.activeVersionId,
    required this.onSelectVersion,
    this.onOpenManager,
    this.installedIdsOverride,
    this.showAllCatalog = true,
  });

  final String activeVersionId;
  final ValueChanged<String> onSelectVersion;
  // Retained for existing callers. Downloads are managed from Profile.
  final VoidCallback? onOpenManager;
  final Set<String>? installedIdsOverride;
  final bool showAllCatalog;

  static Future<String?> show(
    BuildContext context, {
    required String activeVersionId,
    ValueChanged<String>? onSelectVersion,
    VoidCallback? onOpenManager,
    Set<String>? installedIdsOverride,
    bool showAllCatalog = true,
  }) {
    return showAdaptiveBottomSheet<String>(
      context: context,
      backgroundColor: Theme.of(context).colorScheme.surface,
      isScrollControlled: true,
      builder: (_) => BibleVersionPickerSheet(
        activeVersionId: activeVersionId,
        onSelectVersion: onSelectVersion ?? (_) {},
        installedIdsOverride: installedIdsOverride,
        showAllCatalog: showAllCatalog,
      ),
    );
  }

  @override
  State<BibleVersionPickerSheet> createState() =>
      _BibleVersionPickerSheetState();
}

class _BibleVersionPickerSheetState extends State<BibleVersionPickerSheet> {
  List<String> _frequent = const [];
  bool _selecting = false;

  @override
  void initState() {
    super.initState();
    OnlineBibleService.availabilityRevision.addListener(_refresh);
    OnlineBibleService.ensureAvailabilityChecked();
    UserPreferenceService.instance.addListener(_refresh);
    _loadFrequent();
  }

  void _refresh() {
    if (mounted) setState(() {});
  }

  Future<void> _loadFrequent() async {
    final ids = await BibleRecentVersionsService().getFrequentlyUsedVersions();
    if (mounted) setState(() => _frequent = ids);
  }

  @override
  void dispose() {
    OnlineBibleService.availabilityRevision.removeListener(_refresh);
    UserPreferenceService.instance.removeListener(_refresh);
    super.dispose();
  }

  Future<void> _select(String id) async {
    if (_selecting || OnlineBibleService.isUnavailable(id)) return;
    _selecting = true;
    await BibleRecentVersionsService().recordRecentVersion(id);
    if (!mounted) return;
    if (OnlineBibleService.isUnavailable(id)) {
      _selecting = false;
      return;
    }
    widget.onSelectVersion(id);
    Navigator.of(context).pop(id);
  }

  @override
  Widget build(BuildContext context) {
    final catalog = BibleDownloadManager.catalog
        .where(
          (v) =>
              widget.installedIdsOverride == null ||
              widget.installedIdsOverride!.any(
                (id) => id.toUpperCase() == v.id.toUpperCase(),
              ) ||
              v.id.toUpperCase() == widget.activeVersionId.toUpperCase(),
        )
        .toList();
    return AdaptiveSheetFrame(
      showDragHandle: true,
      contentPadding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Bible Translation',
            style: Theme.of(context).textTheme.titleLarge
                ?.copyWith(color: context.tokens.onSurface),
          ),
          const SizedBox(height: 12),
          Flexible(
            child: BibleTranslationList(
              catalog: catalog,
              languages: UserPreferenceService.instance.preferences.languages,
              activeId: widget.activeVersionId,
              frequentIds: _frequent,
              enabled: (id) => !OnlineBibleService.isUnavailable(id),
              onSelect: _select,
            ),
          ),
        ],
      ),
    );
  }
}
