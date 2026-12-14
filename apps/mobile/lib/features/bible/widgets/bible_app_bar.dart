import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../shared/ui/bible_version_pill.dart';
import '../../engines/scripture/services/bible_download_manager.dart';
import '../models/bible_version.dart';
import '../controllers/bible_controller.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/services/reader_appearance.dart';
import '../../../shared/ui/widgets/reader_appearance_action_button.dart';
import '../../help/controllers/help_tour_controller.dart';
import '../../help/l10n/help_strings_resolver.dart';
import '../../help/models/tour_models.dart';
import '../../help/services/tour_target_registry.dart';

class BibleAppBar extends StatelessWidget implements PreferredSizeWidget {
  const BibleAppBar({
    super.key,
    required this.controller,
    required this.onShowSearch,
    required this.onShowReadingSettings,
    required this.onOpenBookmarks,
    required this.onPushManager,
    required this.onToggleFullscreen,
  });

  final BibleController controller;
  final VoidCallback onShowSearch;
  final VoidCallback onShowReadingSettings;
  final VoidCallback onOpenBookmarks;
  final VoidCallback onPushManager;
  final VoidCallback onToggleFullscreen;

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
      actions: needsCollapsedActions(MediaQuery.sizeOf(context).width)
          ? [
              _MoreMenu(
                appearance: appearance,
                tokens: tokens,
                onSearch: onShowSearch,
                onAppearance: onShowReadingSettings,
                onFullscreen: onToggleFullscreen,
                onDownloads: onPushManager,
                onBooks: () => context.push('/books'),
                onBookmarks: onOpenBookmarks,
              ),
            ]
          : [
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
              _MoreMenu(
                appearance: appearance,
                tokens: tokens,
                onDownloads: onPushManager,
                onBooks: () => context.push('/books'),
                onBookmarks: onOpenBookmarks,
              ),
              IconButton(
                tooltip: 'Enter fullscreen reading',
                icon: Icon(Icons.fullscreen_rounded,
                    color: appearance.textColor(tokens)),
                onPressed: onToggleFullscreen,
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

class _MoreMenu extends StatelessWidget {
  const _MoreMenu({
    required this.appearance,
    required this.tokens,
    required this.onDownloads,
    required this.onBooks,
    required this.onBookmarks,
    this.onSearch,
    this.onAppearance,
    this.onFullscreen,
  });

  final ReaderAppearance appearance;
  final AppTokens tokens;
  final VoidCallback onDownloads;
  final VoidCallback onBooks;
  final VoidCallback onBookmarks;
  final VoidCallback? onSearch;
  final VoidCallback? onAppearance;
  final VoidCallback? onFullscreen;

  @override
  Widget build(BuildContext context) {
    final strings = HelpStringsResolver.of(
      context,
      overrideLangCode: HelpTourController.instance.state.langOverride,
    );
    return KeyedSubtree(
      key: TourTargetRegistry.instance.keyFor(TourKeySlot.bibleMoreMenu),
      child: PopupMenuButton<String>(
        tooltip: 'More',
        icon: Icon(Icons.more_vert, color: appearance.textColor(tokens)),
        color: appearance.surface(tokens),
        onSelected: (value) {
          switch (value) {
            case 'search':
              onSearch?.call();
              break;
            case 'appearance':
              onAppearance?.call();
              break;
            case 'fullscreen':
              onFullscreen?.call();
              break;
            case 'books':
              onBooks();
              break;
            case 'downloads':
              onDownloads();
              break;
            case 'bookmarks':
              onBookmarks();
              break;
            case 'bible_tour':
              HelpTourController.instance.startTour(TourId.bibleStudy);
              break;
          }
        },
        itemBuilder: (ctx) => [
          if (onSearch != null)
            PopupMenuItem(
              value: 'search',
              child: Row(
                children: [
                  Icon(Icons.search,
                      size: 18, color: appearance.textColor(tokens)),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text('Search',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(color: appearance.textColor(tokens))),
                  ),
                ],
              ),
            ),
          if (onAppearance != null)
            PopupMenuItem(
              value: 'appearance',
              child: Row(
                children: [
                  Text(
                    'Aa',
                    style: TextStyle(
                      fontWeight: FontWeight.bold,
                      fontSize: 15,
                      color: appearance.textColor(tokens),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text('Appearance',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(color: appearance.textColor(tokens))),
                  ),
                ],
              ),
            ),
          if (onFullscreen != null)
            PopupMenuItem(
              value: 'fullscreen',
              child: Row(
                children: [
                  Icon(Icons.fullscreen_rounded,
                      size: 18, color: appearance.textColor(tokens)),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text('Fullscreen reading',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(color: appearance.textColor(tokens))),
                  ),
                ],
              ),
            ),
          PopupMenuItem(
            value: 'downloads',
            child: Row(
              children: [
                Icon(Icons.download_for_offline_rounded,
                    size: 18, color: appearance.textColor(tokens)),
                const SizedBox(width: 10),
                Expanded(
                  child: Text('Offline Library & Downloads',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: appearance.textColor(tokens))),
                ),
              ],
            ),
          ),
          PopupMenuItem(
            value: 'books',
            child: Row(
              children: [
                Icon(Icons.library_books_rounded,
                    size: 18, color: appearance.textColor(tokens)),
                const SizedBox(width: 10),
                Expanded(
                  child: Text('Books Library',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: appearance.textColor(tokens))),
                ),
              ],
            ),
          ),
          PopupMenuItem(
            value: 'bookmarks',
            child: Text('Bookmarks',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(color: appearance.textColor(tokens))),
          ),
          PopupMenuItem(
            value: 'bible_tour',
            child: Row(
              children: [
                Icon(Icons.play_circle_outline_rounded,
                    size: 18, color: appearance.textColor(tokens)),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(strings.bibleMoreMenuTourLabel,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: appearance.textColor(tokens))),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
