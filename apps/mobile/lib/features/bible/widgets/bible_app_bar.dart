import 'package:flutter/material.dart';
import '../../../shared/ui/bible_version_pill.dart';
import '../../audio/controllers/audio_player_controller.dart';
import '../../engines/scripture/services/bible_download_manager.dart';
import '../controllers/bible_audio_controller.dart';
import '../models/bible_version.dart';
import '../controllers/bible_controller.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/widgets/reader_appearance_action_button.dart';

class BibleAppBar extends StatelessWidget implements PreferredSizeWidget {
  const BibleAppBar({
    super.key,
    required this.controller,
    required this.onShowSearch,
    required this.onPushManager,
    this.onPlayAudio,
  });

  final BibleController controller;
  final VoidCallback onShowSearch;
  final VoidCallback onPushManager;
  final VoidCallback? onPlayAudio;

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
          ? _VersionPicker(
              selectedVersion: s.selectedVersion!,
              versions: s.versions,
              tokens: tokens,
              onSelect: controller.selectVersion,
              onManage: onPushManager,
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
        if (onPlayAudio != null)
          ListenableBuilder(
            listenable: Listenable.merge([
              BibleAudioController.instance,
              AudioPlayerController.instance,
            ]),
            builder: (context, _) {
              final audioState = BibleAudioController.instance.state;
              if (!audioState.isVersionSupported || !audioState.hasChapterAudio) {
                return const SizedBox.shrink();
              }
              final isPlayingHere =
                  BibleAudioController.instance.isPlayingCurrentReaderChapter;
              return IconButton(
                tooltip: 'Listen to Chapter',
                icon: Icon(
                  isPlayingHere ? Icons.headphones : Icons.headphones_outlined,
                  color: isPlayingHere
                      ? Theme.of(context).colorScheme.primary
                      : appearance.textColor(tokens),
                ),
                onPressed: onPlayAudio,
              );
            },
          ),
        IconButton(
          tooltip: 'Search Bible',
          icon: Icon(Icons.search, color: appearance.textColor(tokens)),
          onPressed: onShowSearch,
        ),
        ReaderAppearanceActionButton(
          appearance: appearance,
          color: appearance.textColor(tokens),
          fontSize: 18,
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
