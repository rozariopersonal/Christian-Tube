import 'package:flutter/material.dart';
import '../../../shared/ui/bible_version_pill.dart';
import '../../engines/scripture/services/bible_download_manager.dart';
import '../models/bible_version.dart';
import '../controllers/bible_controller.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/widgets/reader_appearance_action_button.dart';
import '../../help/services/tour_target_registry.dart';

class BibleAppBar extends StatelessWidget implements PreferredSizeWidget {
  const BibleAppBar({
    super.key,
    required this.controller,
    required this.onShowSearch,
    required this.onPushManager,
  });

  final BibleController controller;
  final VoidCallback onShowSearch;
  final VoidCallback onPushManager;

  @override
  Size get preferredSize => const Size.fromHeight(kToolbarHeight);

  @override
  Widget build(BuildContext context) {
    final s = controller.state;
    final tokens = context.tokens;
    final appearance = controller.appearance;

    return AppBar(
      automaticallyImplyLeading: false,
      backgroundColor: appearance.background(tokens),
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      iconTheme: IconThemeData(color: appearance.textColor(tokens)),
      title: s.selectedVersion != null
          ? KeyedSubtree(
              key: TourTargetRegistry.instance.keyFor(
                TourKeySlot.bibleVersionPill,
              ),
              child: _VersionPicker(
                selectedVersion: s.selectedVersion!,
                versions: s.versions,
                tokens: tokens,
                onSelect: controller.selectVersion,
                onManage: onPushManager,
              ),
            )
          : Text(
              'Bible',
              style: TextStyle(
                fontWeight: FontWeight.bold,
                color: appearance.textColor(tokens),
              ),
              overflow: TextOverflow.ellipsis,
              maxLines: 1,
            ),
      actions: [
        IconButton(
          tooltip: 'Search Bible',
          icon: Icon(Icons.search, color: appearance.textColor(tokens)),
          onPressed: onShowSearch,
        ),
        KeyedSubtree(
          key: TourTargetRegistry.instance.keyFor(
            TourKeySlot.bibleAppearanceBtn,
          ),
          child: ReaderAppearanceActionButton(
            appearance: appearance,
            color: appearance.textColor(tokens),
            fontSize: 18,
          ),
        ),
      ],
    );
  }
}

class _VersionPicker extends StatelessWidget {
  const _VersionPicker({
    required this.selectedVersion,
    required this.versions,
    required this.tokens,
    required this.onSelect,
    required this.onManage,
  });

  final BibleVersion selectedVersion;
  final List<BibleVersion> versions;
  final AppTokens tokens;
  final ValueChanged<BibleVersion> onSelect;
  final VoidCallback onManage;

  @override
  Widget build(BuildContext context) {
    return BibleVersionPill(
      activeVersionId: selectedVersion.shortname,
      onOpenManager: onManage,
      onSelectVersion: (newVersionId) {
        final version = versions.firstWhere(
          (v) => v.shortname == newVersionId,
          orElse: () {
            final meta = BibleDownloadManager.getMeta(newVersionId);
            return BibleVersion(
              id: newVersionId,
              name: meta.name,
              shortname: newVersionId,
              description: meta.description,
              lang: meta.languageCode,
            );
          },
        );
        onSelect(version);
      },
    );
  }
}
