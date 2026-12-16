import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../core/layout/adaptive_sheet_frame.dart';
import '../../core/layout/content_width.dart';
import '../../core/theme/app_tokens.dart';
import '../../features/engines/scripture/models/bible_version_meta.dart';
import '../../features/engines/scripture/services/bible_download_manager.dart';
import '../../features/engines/scripture/services/bible_recent_versions_service.dart';
import '../../features/engines/scripture/services/online_bible_service.dart';
import 'bible_version_native_names.dart';

/// Global adaptive bottom sheet for picking a Bible translation.
///
/// Features:
/// - Quick search across original codes, translation titles, and languages.
/// - Frequently Used translations at the top sorted by usage count.
/// - Recently Used translations in exact chronological order.
/// - Quick chips row with original version code and native language script.
/// - All catalog translations grouped by language with offline availability indicators.
/// - Direct "Manage & Download More Translations" access.
class BibleVersionPickerSheet extends StatefulWidget {
  final String activeVersionId;
  final ValueChanged<String> onSelectVersion;
  final VoidCallback? onOpenManager;

  /// Optional override for the set of IDs to display.
  /// When null and [showAllCatalog] is true, the entire catalog is browsable.
  final Set<String>? installedIdsOverride;

  /// When true (default), all catalog translations are available for selection
  /// (streaming-default), while installed ones display offline indicators.
  final bool showAllCatalog;

  const BibleVersionPickerSheet({
    super.key,
    required this.activeVersionId,
    required this.onSelectVersion,
    this.onOpenManager,
    this.installedIdsOverride,
    this.showAllCatalog = true,
  });

  /// Displays the [BibleVersionPickerSheet] as a responsive adaptive bottom sheet.
  ///
  /// Returns the selected version ID, or null if dismissed.
  static Future<String?> show(
    BuildContext context, {
    required String activeVersionId,
    ValueChanged<String>? onSelectVersion,
    VoidCallback? onOpenManager,
    Set<String>? installedIdsOverride,
    bool showAllCatalog = true,
  }) {
    // Ensure the download manager cache is refreshed when not overridden
    if (installedIdsOverride == null) {
      try {
        BibleDownloadManager().refreshInstalledList();
      } catch (_) {}
    }

    return showAdaptiveBottomSheet<String>(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (ctx) => BibleVersionPickerSheet(
        activeVersionId: activeVersionId,
        onSelectVersion: (id) {
          onSelectVersion?.call(id);
        },
        onOpenManager: onOpenManager ??
            () {
              if (ctx.mounted) {
                ctx.push('/downloads?tab=bibles');
              }
            },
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
  final TextEditingController _searchController = TextEditingController();
  final BibleRecentVersionsService _recentService =
      BibleRecentVersionsService();

  List<String> _recentVersionIds = [];
  List<String> _frequentVersionIds = [];
  Map<String, int> _frequencyMap = {};
  String _searchQuery = '';
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _searchController.addListener(_onSearchChanged);
    OnlineBibleService.availabilityRevision.addListener(_onAvailabilityChanged);
    OnlineBibleService.ensureAvailabilityChecked();
    _loadHistory();
  }

  @override
  void dispose() {
    _searchController.removeListener(_onSearchChanged);
    OnlineBibleService.availabilityRevision.removeListener(_onAvailabilityChanged);
    _searchController.dispose();
    super.dispose();
  }

  void _onAvailabilityChanged() {
    if (mounted) setState(() {});
  }

  void _onSearchChanged() {
    final query = _searchController.text.trim();
    if (query != _searchQuery) {
      setState(() {
        _searchQuery = query;
      });
    }
  }

  Future<void> _loadHistory() async {
    final recents = await _recentService.getRecentVersions();
    final frequent = await _recentService.getFrequentlyUsedVersions();
    final freqMap = await _recentService.getFrequencyMap();

    // Preseed active version if not yet present
    final active = widget.activeVersionId.trim();
    if (active.isNotEmpty) {
      if (!recents.any((id) => id.toUpperCase() == active.toUpperCase())) {
        recents.insert(0, active);
      }
      if (!frequent.any((id) => id.toUpperCase() == active.toUpperCase())) {
        frequent.insert(0, active);
      }
    }

    if (mounted) {
      setState(() {
        _recentVersionIds = recents;
        _frequentVersionIds = frequent;
        _frequencyMap = freqMap;
        _isLoading = false;
      });
    }
  }

  void _handleSelectVersion(String versionId) async {
    if (OnlineBibleService.isUnavailable(versionId)) return;
    await _recentService.recordRecentVersion(versionId);
    if (!mounted || OnlineBibleService.isUnavailable(versionId)) return;
    widget.onSelectVersion(versionId);
    Navigator.of(context).pop(versionId);
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final downloadManager = BibleDownloadManager();
    final installedIds = downloadManager.installedIds;

    // Determine available versions
    final Set<String> effectiveIds;
    if (widget.installedIdsOverride != null) {
      effectiveIds = widget.installedIdsOverride!;
    } else if (widget.showAllCatalog) {
      effectiveIds = BibleDownloadManager.availableVersions(installedIds: installedIds)
          .map((v) => v.id).toSet();
    } else {
      effectiveIds = installedIds.isEmpty
          ? BibleDownloadManager.availableVersions().map((v) => v.id).toSet()
          : installedIds;
    }

    // Map catalog by uppercase ID for case-insensitive lookup
    final catalogMap = <String, BibleVersionMeta>{
      for (final v in BibleDownloadManager.catalog) v.id.toUpperCase(): v,
    };

    final List<BibleVersionMeta> allVersions = [];
    final seenIds = <String>{};
    for (final id in effectiveIds) {
      final upper = id.toUpperCase();
      if (seenIds.add(upper)) {
        final meta = catalogMap[upper] ?? BibleDownloadManager.getMeta(id);
        allVersions.add(meta);
      }
    }

    // Apply quick search filtering
    final query = _searchQuery.toLowerCase();
    final filteredVersions = query.isEmpty
        ? allVersions
        : allVersions.where((v) {
            final nativeScript = BibleVersionNativeNames.getNativeScript(
              v.id,
              language: v.language,
              languageCode: v.languageCode,
            );
            return v.name.toLowerCase().contains(query) ||
                v.id.toLowerCase().contains(query) ||
                v.language.toLowerCase().contains(query) ||
                nativeScript.toLowerCase().contains(query);
          }).toList();

    // 1. Frequently Used Items (sorted descending by frequency count)
    final List<BibleVersionMeta> frequentItems = [];
    final seenFrequent = <String>{};
    for (final fId in _frequentVersionIds) {
      final upper = fId.toUpperCase();
      if (seenFrequent.contains(upper)) continue;

      final meta = allVersions.cast<BibleVersionMeta?>().firstWhere(
            (v) => v?.id.toUpperCase() == upper,
            orElse: () => null,
          );

      if (meta != null) {
        if (query.isNotEmpty) {
          final nativeScript = BibleVersionNativeNames.getNativeScript(
            meta.id,
            language: meta.language,
            languageCode: meta.languageCode,
          );
          final matches = meta.name.toLowerCase().contains(query) ||
              meta.id.toLowerCase().contains(query) ||
              meta.language.toLowerCase().contains(query) ||
              nativeScript.toLowerCase().contains(query);
          if (!matches) continue;
        }
        seenFrequent.add(upper);
        frequentItems.add(meta);
      }
    }

    // 2. Recently Used Items (in exact chronological order)
    final List<BibleVersionMeta> recentItems = [];
    final seenRecent = <String>{};
    for (final rId in _recentVersionIds) {
      final upper = rId.toUpperCase();
      if (seenRecent.contains(upper)) continue;

      final meta = allVersions.cast<BibleVersionMeta?>().firstWhere(
            (v) => v?.id.toUpperCase() == upper,
            orElse: () => null,
          );

      if (meta != null) {
        if (query.isNotEmpty) {
          final nativeScript = BibleVersionNativeNames.getNativeScript(
            meta.id,
            language: meta.language,
            languageCode: meta.languageCode,
          );
          final matches = meta.name.toLowerCase().contains(query) ||
              meta.id.toLowerCase().contains(query) ||
              meta.language.toLowerCase().contains(query) ||
              nativeScript.toLowerCase().contains(query);
          if (!matches) continue;
        }
        seenRecent.add(upper);
        recentItems.add(meta);
      }
    }

    // 3. Group remaining versions by language
    final Map<String, List<BibleVersionMeta>> groupedByLanguage = {};
    for (final meta in filteredVersions) {
      final lang =
          meta.language.trim().isNotEmpty ? meta.language.trim() : 'Other';
      groupedByLanguage.putIfAbsent(lang, () => []).add(meta);
    }

    // Sort versions within each language group
    for (final lang in groupedByLanguage.keys) {
      groupedByLanguage[lang]!.sort((a, b) => a.name.compareTo(b.name));
    }

    // Determine smart language order:
    // Active/recent languages first, English next, then alphabetical
    final activeLang = allVersions
        .cast<BibleVersionMeta?>()
        .firstWhere(
          (v) => v?.id.toUpperCase() == widget.activeVersionId.toUpperCase(),
          orElse: () => null,
        )
        ?.language;

    final sortedLanguages = groupedByLanguage.keys.toList()
      ..sort((a, b) {
        if (activeLang != null) {
          if (a.toLowerCase() == activeLang.toLowerCase()) return -1;
          if (b.toLowerCase() == activeLang.toLowerCase()) return 1;
        }
        if (a.toLowerCase() == 'english') return -1;
        if (b.toLowerCase() == 'english') return 1;
        return a.compareTo(b);
      });

    // Combined chips list for quick access row
    final quickChips = <BibleVersionMeta>[];
    final seenChips = <String>{};
    for (final item in [...frequentItems, ...recentItems]) {
      if (seenChips.add(item.id.toUpperCase())) {
        quickChips.add(item);
      }
    }

    return AdaptiveSheetFrame(
      maxHeightFactor: 0.88,
      maxWidth: kSheetMaxWidth,
      showDragHandle: false,
      contentPadding: const EdgeInsets.fromLTRB(20, 14, 20, 24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Drag Handle
          Center(
            child: Container(
              width: 38,
              height: 4,
              decoration: BoxDecoration(
                color: tokens.onSurfaceDisabled.withValues(alpha: 0.35),
                borderRadius: BorderRadius.circular(2),
              ),
            ),
          ),
          const SizedBox(height: 14),

          // Header
          Row(
            children: [
              Icon(Icons.menu_book_rounded, color: tokens.accent, size: 22),
              const SizedBox(width: 8),
              Expanded(
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Flexible(
                      child: Text(
                        'Bible Translation',
                        style: TextStyle(
                          color: tokens.onSurface,
                          fontSize: 18,
                          fontWeight: FontWeight.bold,
                        ),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 7, vertical: 2),
                      decoration: BoxDecoration(
                        color: tokens.surfaceVariant,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: tokens.surfaceBorder),
                      ),
                      child: Text(
                        '${allVersions.length}',
                        style: TextStyle(
                          color: tokens.onSurfaceMuted,
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              IconButton(
                icon: Icon(Icons.close, color: tokens.onSurfaceMuted, size: 20),
                tooltip: 'Close',
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints(),
                onPressed: () => Navigator.pop(context),
              ),
            ],
          ),
          const SizedBox(height: 12),

          // Search Bar
          Container(
            height: 42,
            decoration: BoxDecoration(
              color: tokens.surfaceVariant,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: tokens.surfaceBorder),
            ),
            padding: const EdgeInsets.symmetric(horizontal: 10),
            child: Row(
              children: [
                Icon(Icons.search_rounded,
                    color: tokens.onSurfaceMuted, size: 18),
                const SizedBox(width: 8),
                Expanded(
                  child: TextField(
                    controller: _searchController,
                    style: TextStyle(
                      color: tokens.onSurface,
                      fontSize: 13.5,
                    ),
                    decoration: InputDecoration(
                      hintText: 'Search translation, code, or language...',
                      hintStyle: TextStyle(
                        color: tokens.onSurfaceMuted,
                        fontSize: 13,
                      ),
                      border: InputBorder.none,
                      isDense: true,
                      contentPadding: EdgeInsets.zero,
                    ),
                  ),
                ),
                if (_searchQuery.isNotEmpty)
                  GestureDetector(
                    onTap: () {
                      _searchController.clear();
                      setState(() => _searchQuery = '');
                    },
                    child: Padding(
                      padding: const EdgeInsets.all(4.0),
                      child: Icon(
                        Icons.close_rounded,
                        color: tokens.onSurfaceMuted,
                        size: 16,
                      ),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 8),

          // Quick Chips (when not actively searching)
          if (_searchQuery.isEmpty && quickChips.isNotEmpty) ...[
            Padding(
              padding: const EdgeInsets.only(top: 4, bottom: 8),
              child: SizedBox(
                height: 32,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  physics: const BouncingScrollPhysics(),
                  itemCount: quickChips.length,
                  separatorBuilder: (_, __) => const SizedBox(width: 6),
                  itemBuilder: (context, index) {
                    final meta = quickChips[index];
                    final isSelected = meta.id.toUpperCase() ==
                        widget.activeVersionId.toUpperCase();
                    final isUnavailable =
                        OnlineBibleService.isUnavailable(meta.id);
                    return _QuickRecentChip(
                      meta: meta,
                      isSelected: isSelected,
                      unavailableLabel:
                          OnlineBibleService.unavailableLabel(meta.id),
                      onTap: isUnavailable
                          ? null
                          : () => _handleSelectVersion(meta.id),
                    );
                  },
                ),
              ),
            ),
          ],

          // Main List of Translations
          Flexible(
            child: filteredVersions.isEmpty &&
                    recentItems.isEmpty &&
                    frequentItems.isEmpty
                ? _buildEmptyState(tokens)
                : ListView(
                    shrinkWrap: true,
                    physics: const BouncingScrollPhysics(),
                    children: [
                      // 1. Frequently Used Section
                      if (!_isLoading && frequentItems.isNotEmpty) ...[
                        _buildSectionHeader(
                          title: 'Frequently Used',
                          icon: Icons.trending_up_rounded,
                          count: frequentItems.length,
                          isAccent: true,
                          tokens: tokens,
                        ),
                        const SizedBox(height: 4),
                        ...frequentItems.map((meta) {
                          final isSelected = meta.id.toUpperCase() ==
                              widget.activeVersionId.toUpperCase();
                          final count =
                              _frequencyMap[meta.id.toUpperCase()] ?? 0;
                          final isInstalled =
                              downloadManager.isInstalled(meta.id);
                          return _buildVersionTile(
                            meta: meta,
                            isSelected: isSelected,
                            isInstalled: isInstalled,
                            tokens: tokens,
                            frequencyCount: count,
                          );
                        }),
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 8),
                          child:
                              Divider(color: tokens.surfaceBorder, height: 1),
                        ),
                      ],

                      // 2. Recently Used Section
                      if (!_isLoading && recentItems.isNotEmpty) ...[
                        _buildSectionHeader(
                          title: 'Recently Used',
                          icon: Icons.history_rounded,
                          count: recentItems.length,
                          tokens: tokens,
                        ),
                        const SizedBox(height: 4),
                        ...recentItems.map((meta) {
                          final isSelected = meta.id.toUpperCase() ==
                              widget.activeVersionId.toUpperCase();
                          final isInstalled =
                              downloadManager.isInstalled(meta.id);
                          return _buildVersionTile(
                            meta: meta,
                            isSelected: isSelected,
                            isInstalled: isInstalled,
                            tokens: tokens,
                          );
                        }),
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 8),
                          child:
                              Divider(color: tokens.surfaceBorder, height: 1),
                        ),
                      ],

                      // 3. Language Groups
                      for (final lang in sortedLanguages) ...[
                        _buildSectionHeader(
                          title: lang,
                          icon: Icons.language_rounded,
                          count: groupedByLanguage[lang]!.length,
                          tokens: tokens,
                        ),
                        const SizedBox(height: 4),
                        ...groupedByLanguage[lang]!.map((meta) {
                          final isSelected = meta.id.toUpperCase() ==
                              widget.activeVersionId.toUpperCase();
                          final isInstalled =
                              downloadManager.isInstalled(meta.id);
                          return _buildVersionTile(
                            meta: meta,
                            isSelected: isSelected,
                            isInstalled: isInstalled,
                            tokens: tokens,
                          );
                        }),
                        const SizedBox(height: 8),
                      ],
                    ],
                  ),
          ),
          const SizedBox(height: 12),

          // Manage & Download Button
          SizedBox(
            width: double.infinity,
            child: OutlinedButton.icon(
              onPressed: () {
                Navigator.pop(context);
                widget.onOpenManager?.call();
              },
              icon: const Icon(Icons.download_rounded, size: 18),
              label: const Text('Manage & Download More Translations'),
              style: OutlinedButton.styleFrom(
                foregroundColor: tokens.onSurface,
                side: BorderSide(color: tokens.surfaceBorder),
                padding: const EdgeInsets.symmetric(vertical: 12),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSectionHeader({
    required String title,
    required IconData icon,
    required int count,
    required AppTokens tokens,
    bool isAccent = false,
  }) {
    final color = isAccent ? tokens.accent : tokens.onSurfaceMuted;
    return Padding(
      padding: const EdgeInsets.only(top: 8, bottom: 4),
      child: Row(
        children: [
          Icon(icon, size: 14, color: color),
          const SizedBox(width: 6),
          Text(
            title.toUpperCase(),
            style: TextStyle(
              color: color,
              fontSize: 11.5,
              fontWeight: FontWeight.w700,
              letterSpacing: 0.6,
            ),
          ),
          const SizedBox(width: 6),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
            decoration: BoxDecoration(
              color: isAccent
                  ? tokens.accent.withValues(alpha: 0.12)
                  : tokens.surfaceVariant,
              borderRadius: BorderRadius.circular(8),
            ),
            child: Text(
              '$count',
              style: TextStyle(
                color: color,
                fontSize: 10,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildVersionTile({
    required BibleVersionMeta meta,
    required bool isSelected,
    required bool isInstalled,
    required AppTokens tokens,
    int? frequencyCount,
  }) {
    final nativeScript = BibleVersionNativeNames.getNativeScript(
      meta.id,
      language: meta.language,
      languageCode: meta.languageCode,
    );
    final unavailableLabel = OnlineBibleService.unavailableLabel(meta.id);
    final isUnavailable = unavailableLabel != null;

    return Semantics(
      button: true,
      enabled: !isUnavailable,
      label: unavailableLabel == null
          ? meta.name
          : '${meta.name}, $unavailableLabel',
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(10),
          onTap: isUnavailable ? null : () => _handleSelectVersion(meta.id),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
          child: Row(
            children: [
              // Shortname pill (accent themed when selected, surfaceVariant otherwise)
              Container(
                constraints: const BoxConstraints(minWidth: 62),
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                decoration: BoxDecoration(
                  color: isSelected && !isUnavailable
                      ? tokens.accent.withValues(alpha: 0.14)
                      : tokens.surfaceVariant,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(
                    color: isSelected && !isUnavailable
                        ? tokens.accent
                        : tokens.surfaceBorder,
                    width: isSelected && !isUnavailable ? 1.2 : 1.0,
                  ),
                ),
                alignment: Alignment.center,
                child: Text(
                  meta.id,
                  style: TextStyle(
                    color: isUnavailable
                        ? tokens.onSurfaceDisabled
                        : (isSelected ? tokens.accent : tokens.onSurface),
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0.3,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              const SizedBox(width: 10),

              // Title and details
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      meta.name,
                      style: TextStyle(
                        color: isUnavailable
                            ? tokens.onSurfaceDisabled
                            : (isSelected ? tokens.accent : tokens.onSurface),
                        fontWeight:
                            isSelected ? FontWeight.bold : FontWeight.w500,
                        fontSize: 14,
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 2),
                    Row(
                      children: [
                        Flexible(
                          child: Text(
                            nativeScript.isNotEmpty && nativeScript != meta.language
                                ? '${meta.language} ($nativeScript) • ${meta.sizeDisplay}'
                                : '${meta.language} • ${meta.sizeDisplay}',
                            style: TextStyle(
                              color: isUnavailable
                                  ? tokens.onSurfaceDisabled
                                  : (isSelected
                                      ? tokens.accent.withValues(alpha: 0.8)
                                      : tokens.onSurfaceMuted),
                              fontSize: 11.5,
                            ),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        if (isUnavailable) ...[
                          const SizedBox(width: 6),
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 5, vertical: 1),
                            decoration: BoxDecoration(
                              color: tokens.surfaceVariant,
                              borderRadius: BorderRadius.circular(6),
                              border: Border.all(color: tokens.surfaceBorder),
                            ),
                            child: Text(
                              unavailableLabel,
                              style: TextStyle(
                                color: tokens.onSurfaceDisabled,
                                fontSize: 9.5,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        ],
                        if (isInstalled && !meta.isOnlineOnly) ...[
                          const SizedBox(width: 6),
                          Icon(
                            Icons.offline_pin_rounded,
                            size: 13,
                            color: tokens.accent,
                          ),
                        ],
                        if (frequencyCount != null && frequencyCount > 1) ...[
                          const SizedBox(width: 6),
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 5, vertical: 1),
                            decoration: BoxDecoration(
                              color: tokens.accent.withValues(alpha: 0.1),
                              borderRadius: BorderRadius.circular(6),
                            ),
                            child: Text(
                              '$frequencyCount reads',
                              style: TextStyle(
                                color: tokens.accent,
                                fontSize: 9.5,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),

              // Selection checkmark
              isSelected
                  ? Icon(
                      Icons.check_circle_rounded,
                      color: isUnavailable
                          ? tokens.onSurfaceDisabled
                          : tokens.accent,
                      size: 20,
                    )
                  : Icon(
                      Icons.radio_button_unchecked,
                      color: tokens.onSurfaceDisabled,
                      size: 20,
                    ),
            ],
          ),
        ),
      ),
    ),
    );
  }

  Widget _buildEmptyState(AppTokens tokens) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 36, horizontal: 16),
      child: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.search_off_rounded,
                size: 38, color: tokens.onSurfaceMuted),
            const SizedBox(height: 10),
            Text(
              'No translations found',
              style: TextStyle(
                color: tokens.onSurface,
                fontSize: 15,
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              'Try searching with a different name or language code',
              style: TextStyle(
                color: tokens.onSurfaceMuted,
                fontSize: 12,
              ),
              textAlign: TextAlign.center,
            ),
          ],
        ),
      ),
    );
  }
}

class _QuickRecentChip extends StatelessWidget {
  final BibleVersionMeta meta;
  final bool isSelected;
  final String? unavailableLabel;
  final VoidCallback? onTap;

  const _QuickRecentChip({
    required this.meta,
    required this.isSelected,
    this.unavailableLabel,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final nativeScript = BibleVersionNativeNames.getNativeScript(
      meta.id,
      language: meta.language,
      languageCode: meta.languageCode,
    );

    final displayLang = nativeScript.isNotEmpty ? nativeScript : meta.language;

    final isDisabled = onTap == null;

    return Semantics(
      button: true,
      enabled: !isDisabled,
      label: unavailableLabel == null
          ? 'Switch to ${meta.name}'
          : 'Switch to ${meta.name}, $unavailableLabel',
      child: Material(
        color: isSelected && !isDisabled
            ? tokens.accent.withValues(alpha: 0.15)
            : tokens.surfaceVariant,
        borderRadius: BorderRadius.circular(16),
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: onTap,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(16),
              border: Border.all(
                color: isSelected && !isDisabled
                    ? tokens.accent
                    : tokens.surfaceBorder,
                width: isSelected && !isDisabled ? 1.2 : 1.0,
              ),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (isSelected) ...[
                  Icon(
                    Icons.check,
                    size: 12,
                    color: isDisabled
                        ? tokens.onSurfaceDisabled
                        : tokens.accent,
                  ),
                  const SizedBox(width: 4),
                ],
                Text(
                  meta.id,
                  style: TextStyle(
                    color: isDisabled
                        ? tokens.onSurfaceDisabled
                        : (isSelected ? tokens.accent : tokens.onSurface),
                    fontWeight: isSelected ? FontWeight.bold : FontWeight.w600,
                    fontSize: 11.5,
                  ),
                ),
                const SizedBox(width: 5),
                Text(
                  displayLang,
                  style: TextStyle(
                    color: isDisabled
                        ? tokens.onSurfaceDisabled
                        : (isSelected
                            ? tokens.accent.withValues(alpha: 0.85)
                            : tokens.onSurfaceMuted),
                    fontSize: 10.5,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
