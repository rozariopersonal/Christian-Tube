import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../controllers/downloads_controller.dart';
import '../models/download_category.dart';
import '../widgets/categories/articles_category_view.dart';
import '../widgets/categories/audio_category_view.dart';
import '../widgets/categories/bibles_category_view.dart';
import '../widgets/categories/books_category_view.dart';
import '../widgets/categories/dictionaries_category_view.dart';
import '../widgets/categories/fonts_category_view.dart';
import '../widgets/categories/songs_category_view.dart';
import '../widgets/common/downloads_bento_overview.dart';
import '../widgets/common/downloads_navigation_widgets.dart';
import '../widgets/common/downloads_search_results.dart';
import '../widgets/common/floating_download_dock.dart';
import '../widgets/common/full_language_bundle_card.dart';
import '../widgets/common/smart_storage_cleanup_sheet.dart';
import '../widgets/common/storage_donut_card.dart';
import '../../help/models/tour_models.dart';
import '../../help/widgets/contextual_tip_banner.dart';

/// Unified, adaptive Offline Library & Downloads screen.
class DownloadsManagerScreen extends StatefulWidget {
  final int initialTab;
  final DownloadCategory? initialCategory;
  final DownloadsController? controller;

  const DownloadsManagerScreen({
    super.key,
    this.initialTab = 0,
    this.initialCategory,
    this.controller,
  });

  @override
  State<DownloadsManagerScreen> createState() => _DownloadsManagerScreenState();
}

class _DownloadsManagerScreenState extends State<DownloadsManagerScreen> {
  DownloadsController? _controller;
  bool _ownsController = false;
  late DownloadCategory _activeCategory;
  late bool _openedDirectlyToCategory;
  late final TextEditingController _searchController;
  late final FocusNode _searchFocusNode;
  late final ScrollController _scrollController;
  bool _errorSnackbarScheduled = false;

  DownloadCategory get _resolvedInitial =>
      widget.initialCategory ??
      DownloadCategory.fromLegacyTabIndex(widget.initialTab);

  @override
  void initState() {
    super.initState();
    final initial = _resolvedInitial;
    _activeCategory = initial;
    _openedDirectlyToCategory = initial != DownloadCategory.overview;
    _searchController = TextEditingController();
    _searchFocusNode = FocusNode();
    _scrollController = ScrollController();
    if (!kIsWeb) {
      _attachController(widget.controller);
    }
  }

  void _attachController(DownloadsController? external) {
    if (external != null) {
      _controller = external;
      _ownsController = false;
    } else {
      _controller = DownloadsController();
      _ownsController = true;
    }
    _controller!.addListener(_onControllerChange);
  }

  void _onControllerChange() {
    final controller = _controller;
    if (controller == null) return;
    final error = controller.state.errorMessage;
    if (error != null && error.isNotEmpty && mounted && !_errorSnackbarScheduled) {
      _errorSnackbarScheduled = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _errorSnackbarScheduled = false;
        if (!mounted) return;
        final active = _controller;
        if (active == null) return;
        final currentError = active.state.errorMessage;
        if (currentError == null || currentError.isEmpty) return;
        active.clearError();
        final colorScheme = Theme.of(context).colorScheme;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(currentError),
            backgroundColor: colorScheme.error,
            action: SnackBarAction(
              label: 'OK',
              textColor: colorScheme.onError,
              onPressed: () {
                if (mounted) ScaffoldMessenger.of(context).hideCurrentSnackBar();
              },
            ),
          ),
        );
      });
    }
  }

  @override
  void didUpdateWidget(DownloadsManagerScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!kIsWeb && oldWidget.controller != widget.controller) {
      _controller?.removeListener(_onControllerChange);
      if (_ownsController) _controller?.dispose();
      _attachController(widget.controller);
    }
    if (oldWidget.initialTab != widget.initialTab ||
        oldWidget.initialCategory != widget.initialCategory) {
      final next = _resolvedInitial;
      _activeCategory = next;
      _openedDirectlyToCategory = next != DownloadCategory.overview;
      if (_searchController.text.isNotEmpty ||
          (_controller?.state.globalSearch.isNotEmpty ?? false)) {
        _searchController.clear();
        _controller?.clearGlobalSearchSilently();
      }
    }
  }

  @override
  void dispose() {
    _controller?.removeListener(_onControllerChange);
    _searchController.dispose();
    _searchFocusNode.dispose();
    _scrollController.dispose();
    if (_ownsController) _controller?.dispose();
    super.dispose();
  }

  void _selectCategory(DownloadCategory category) {
    final controller = _controller;
    if (controller == null) return;
    final hadSearch = _searchController.text.isNotEmpty ||
        controller.state.globalSearch.isNotEmpty;
    if (hadSearch) {
      _searchController.clear();
      controller.setGlobalSearch('');
    }
    if (_activeCategory == category && !hadSearch) return;
    setState(() => _activeCategory = category);
    if (_scrollController.hasClients) _scrollController.jumpTo(0);
  }

  void _clearSearch() {
    _searchController.clear();
    _controller?.setGlobalSearch('');
    setState(() {});
  }

  String _headerTitle(ScreenClass screenClass, bool isSearching) {
    if (isSearching) return 'Search Results';
    if (screenClass.isCompact && _activeCategory != DownloadCategory.overview) {
      return _activeCategory.label;
    }
    return 'Offline Library';
  }

  Widget _buildSearchField(BuildContext context, {bool compact = false}) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;
    return TextField(
      key: const ValueKey('downloads_global_search'),
      controller: _searchController,
      focusNode: _searchFocusNode,
      onChanged: (value) {
        _controller?.setGlobalSearch(value);
        setState(() {});
      },
      style: textTheme.bodyMedium?.copyWith(color: tokens.onSurface),
      textInputAction: TextInputAction.search,
      decoration: InputDecoration(
        hintText: 'Search Bibles, books, fonts, audio…',
        hintStyle: textTheme.bodyMedium?.copyWith(color: tokens.onSurfaceMuted),
        prefixIcon: Icon(Icons.search_rounded, color: tokens.onSurfaceMuted),
        suffixIcon: _searchController.text.isNotEmpty
            ? IconButton(
                icon: Icon(Icons.close_rounded, color: tokens.onSurfaceMuted),
                tooltip: 'Clear search',
                onPressed: _clearSearch,
              )
            : null,
        isDense: true,
        filled: true,
        fillColor: tokens.surfaceVariant,
        contentPadding: EdgeInsets.symmetric(
          horizontal: AppDimens.md,
          vertical: compact ? AppDimens.md : AppDimens.sm,
        ),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppDimens.radiusPill),
          borderSide: BorderSide(color: tokens.surfaceBorder),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppDimens.radiusPill),
          borderSide: BorderSide(color: tokens.surfaceBorder),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppDimens.radiusPill),
          borderSide: BorderSide(color: tokens.accent),
        ),
      ),
    );
  }

  Widget _buildCategoryView(
    DownloadsController controller,
    DownloadCategory category,
  ) {
    switch (category) {
      case DownloadCategory.overview:
      case DownloadCategory.bibles:
        return BiblesCategoryView(controller: controller);
      case DownloadCategory.books:
        return BooksCategoryView(controller: controller);
      case DownloadCategory.articles:
        return ArticlesCategoryView(controller: controller);
      case DownloadCategory.dictionaries:
        return DictionariesCategoryView(controller: controller);
      case DownloadCategory.fonts:
        return FontsCategoryView(controller: controller);
      case DownloadCategory.audio:
        return AudioCategoryView(controller: controller);
      case DownloadCategory.songs:
        return SongsCategoryView(controller: controller);
    }
  }

  Widget _buildBody(
    BuildContext context,
    DownloadsController controller,
    ScreenClass screenClass,
    bool isSearching,
  ) {
    const dockClearance = SizedBox(height: 88);
    void openCleanup() => SmartStorageCleanupSheet.show(context, controller);

    if (isSearching) {
      return SingleChildScrollView(
        controller: _scrollController,
        padding: const EdgeInsets.all(AppDimens.lg),
        child: MaxWidthBox(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              DownloadsSearchResults(controller: controller, onResetSearch: _clearSearch),
              dockClearance,
            ],
          ),
        ),
      );
    }

    if (screenClass.isCompact) {
      if (_activeCategory == DownloadCategory.overview) {
        return SingleChildScrollView(
          controller: _scrollController,
          padding: const EdgeInsets.all(AppDimens.lg),
          child: MaxWidthBox(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                DownloadsBentoOverview(
                  controller: controller,
                  onSelectCategory: _selectCategory,
                  onOptimize: openCleanup,
                ),
                dockClearance,
              ],
            ),
          ),
        );
      }
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          DownloadsCategoryStrip(
            categories: DownloadCategory.values,
            selected: _activeCategory,
            onSelectCategory: _selectCategory,
          ),
          Expanded(
            child: SingleChildScrollView(
              controller: _scrollController,
              padding: const EdgeInsets.fromLTRB(AppDimens.lg, AppDimens.sm, AppDimens.lg, AppDimens.lg),
              child: MaxWidthBox(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [_buildCategoryView(controller, _activeCategory), dockClearance],
                ),
              ),
            ),
          ),
        ],
      );
    }

    final effective = _activeCategory == DownloadCategory.overview
        ? DownloadCategory.bibles
        : _activeCategory;

    if (screenClass == ScreenClass.medium) {
      return SingleChildScrollView(
        controller: _scrollController,
        padding: const EdgeInsets.all(AppDimens.lg),
        child: MaxWidthBox(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              StorageDonutCard(controller: controller, onOptimize: openCleanup),
              const SizedBox(height: AppDimens.md),
              FullLanguageBundleCard(controller: controller),
              const SizedBox(height: AppDimens.md),
              DownloadsCategoryStrip(
                categories: DownloadCategory.browsingCategories,
                selected: effective,
                onSelectCategory: _selectCategory,
              ),
              const SizedBox(height: AppDimens.md),
              _buildCategoryView(controller, effective),
              dockClearance,
            ],
          ),
        ),
      );
    }

    return Padding(
      padding: const EdgeInsets.fromLTRB(AppDimens.xl, AppDimens.lg, AppDimens.xl, 0),
      child: MaxWidthBox(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            DownloadsExpandedRail(
              controller: controller,
              selectedCategory: effective,
              onSelectCategory: _selectCategory,
              onOptimize: openCleanup,
            ),
            const SizedBox(width: AppDimens.xl),
            Expanded(
              child: SingleChildScrollView(
                controller: _scrollController,
                padding: const EdgeInsets.only(bottom: AppDimens.lg),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    FullLanguageBundleCard(controller: controller),
                    const SizedBox(height: AppDimens.lg),
                    _buildCategoryView(controller, effective),
                    dockClearance,
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (kIsWeb) return const DownloadsWebInfoScaffold();
    final controller = _controller!;

    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;
    final screenClass = ScreenClass.of(context);
    final isSearching = _searchController.text.trim().isNotEmpty;
    final shouldReturnToOverview = screenClass.isCompact &&
        !_openedDirectlyToCategory &&
        _activeCategory != DownloadCategory.overview;
    final canPopDirectly = !isSearching && !shouldReturnToOverview;

    return PopScope(
      canPop: canPopDirectly,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop || !mounted) return;
        if (isSearching) {
          _clearSearch();
        } else if (shouldReturnToOverview) {
          _selectCategory(DownloadCategory.overview);
        }
      },
      child: Scaffold(
        backgroundColor: tokens.background,
        appBar: AppBar(
          backgroundColor: tokens.background,
          elevation: 0,
          automaticallyImplyLeading: false,
          title: screenClass.isCompact
              ? Text(
                  _headerTitle(screenClass, isSearching),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: textTheme.titleLarge?.copyWith(
                    color: tokens.onSurface,
                    fontWeight: FontWeight.bold,
                  ),
                )
              : Row(
                  children: [
                    Expanded(
                      child: Text(
                        _headerTitle(screenClass, isSearching),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: textTheme.titleLarge?.copyWith(
                          color: tokens.onSurface,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                    const SizedBox(width: AppDimens.md),
                    Flexible(
                      child: ConstrainedBox(
                        constraints: BoxConstraints(
                          maxWidth: screenClass == ScreenClass.medium ? 240 : 320,
                        ),
                        child: _buildSearchField(context),
                      ),
                    ),
                  ],
                ),
          actions: [
            IconButton(
              icon: Icon(Icons.refresh, color: tokens.onSurfaceMuted),
              tooltip: 'Recalculate Storage & Status',
              onPressed: controller.refreshAll,
            ),
          ],
        ),
        body: Stack(
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (screenClass.isCompact)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(AppDimens.lg, AppDimens.xs, AppDimens.lg, AppDimens.xs),
                    child: _buildSearchField(context, compact: true),
                  ),
                const MaxWidthBox(
                  maxWidth: 1080,
                  child: ContextualTipBanner(
                    tipId: ContextualTipId.downloads,
                    margin: EdgeInsets.fromLTRB(
                      AppDimens.lg,
                      AppDimens.sm,
                      AppDimens.lg,
                      AppDimens.xs,
                    ),
                  ),
                ),
                Expanded(child: _buildBody(context, controller, screenClass, isSearching)),
              ],
            ),
            Positioned(
              left: AppDimens.lg,
              right: AppDimens.lg,
              bottom: AppDimens.lg,
              child: SafeArea(
                top: false,
                child: FloatingDownloadDock(
                  controller: controller,
                  onJumpToCategory: _selectCategory,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
