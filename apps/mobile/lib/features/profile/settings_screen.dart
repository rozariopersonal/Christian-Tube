import 'package:flutter/material.dart';
import '../../core/dimens.dart';
import 'package:package_info_plus/package_info_plus.dart';

import '../../core/layout/adaptivity.dart';
import '../../core/layout/content_width.dart';
import '../../core/services/user_preference_service.dart';
import '../../core/theme/app_tokens.dart';
import '../../core/theme/theme_service.dart';
import '../auth/auth_service.dart';
import '../channels/channel_service.dart';
import 'widgets/app_share_dialog.dart';
import 'widgets/settings_app_tab.dart';
import 'widgets/settings_appearance_tab.dart';
import 'widgets/settings_content_tab.dart';

/// Top-level sections inside the unified Settings & Preferences screen.
enum SettingsTab {
  appearance,
  content,
  app;

  static SettingsTab fromQuery(String? value) {
    switch (value?.toLowerCase()) {
      case 'content':
      case 'preferences':
        return SettingsTab.content;
      case 'app':
      case 'system':
        return SettingsTab.app;
      case 'appearance':
      default:
        return SettingsTab.appearance;
    }
  }
}

/// Unified Settings & Preferences screen.
///
/// Renders a 3-tab layout on compact/medium viewports and a 2-pane
/// master-detail layout on expanded viewports (`>= 840dp`).
class SettingsScreen extends StatefulWidget {
  final ThemeService themeService;
  final AuthService? authService;
  final UserPreferenceService? preferenceService;
  final ChannelService? channelService;
  final SettingsTab initialTab;
  final ContentSettingsSection initialContentSection;

  const SettingsScreen({
    super.key,
    required this.themeService,
    this.authService,
    this.preferenceService,
    this.channelService,
    this.initialTab = SettingsTab.appearance,
    this.initialContentSection = ContentSettingsSection.languages,
  });

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabController;
  late SettingsTab _selectedTab;
  late ContentSettingsSection _contentSection;
  String _version = '1.28.0';
  bool _isSaving = false;

  @override
  void initState() {
    super.initState();
    _selectedTab = widget.initialTab;
    _contentSection = widget.initialContentSection;
    _tabController = TabController(
      length: SettingsTab.values.length,
      vsync: this,
      initialIndex: _selectedTab.index,
    );
    _tabController.addListener(_onTabChanged);
    _loadAppInfo();
  }

  @override
  void didUpdateWidget(covariant SettingsScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.initialTab != oldWidget.initialTab &&
        widget.initialTab != _selectedTab) {
      _selectTab(widget.initialTab);
    }
    if (widget.initialContentSection != oldWidget.initialContentSection) {
      _contentSection = widget.initialContentSection;
    }
  }

  @override
  void dispose() {
    _tabController.removeListener(_onTabChanged);
    _tabController.dispose();
    super.dispose();
  }

  void _onTabChanged() {
    if (_tabController.indexIsChanging) return;
    final next = SettingsTab.values[_tabController.index];
    if (next != _selectedTab) {
      setState(() => _selectedTab = next);
    }
  }

  void _selectTab(SettingsTab tab) {
    setState(() => _selectedTab = tab);
    if (_tabController.index != tab.index) {
      _tabController.animateTo(tab.index);
    }
  }

  Future<void> _loadAppInfo() async {
    try {
      final info = await PackageInfo.fromPlatform();
      if (mounted) {
        setState(() => _version = info.version);
      }
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final screenClass = ScreenClass.of(context);
    final isExpanded = screenClass == ScreenClass.expanded;
    final tokens = context.tokens;

    return Theme(
      data: Theme.of(context).copyWith(
        listTileTheme: Theme.of(context).listTileTheme.copyWith(
              titleTextStyle: Theme.of(context).textTheme.titleMedium?.copyWith(
                    color: tokens.onSurface,
                    fontWeight: FontWeight.w700,
                  ),
            ),
      ),
      child: Scaffold(
        backgroundColor: tokens.background,
        appBar: AppBar(
          automaticallyImplyLeading: false,
          titleSpacing: AppDimens.lg,
          title: const Text('Settings & Preferences'),
          actions: [
            if (_isSaving)
              const Padding(
                padding: EdgeInsets.symmetric(horizontal: 12),
                child: Center(
                  child: SizedBox(
                    width: 16,
                    height: 16,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  ),
                ),
              ),
            IconButton(
              icon: const Icon(Icons.qr_code_2_rounded),
              tooltip: 'Share App & QR Code',
              onPressed: () => AppShareDialog.show(context, version: _version),
            ),
          ],
          bottom: isExpanded
              ? null
              : TabBar(
                  controller: _tabController,
                  labelColor: context.accent,
                  unselectedLabelColor: tokens.onSurfaceMuted,
                  indicatorColor: context.accent,
                  tabs: const [
                    Tab(
                      text: 'Appearance',
                      icon: Icon(Icons.palette_outlined, size: 18),
                    ),
                    Tab(
                      text: 'Content',
                      icon: Icon(Icons.tune_rounded, size: 18),
                    ),
                    Tab(
                      text: 'App',
                      icon:
                          Icon(Icons.settings_applications_outlined, size: 18),
                    ),
                  ],
                ),
        ),
        body: isExpanded
            ? _buildExpandedMasterDetail(context)
            : MaxWidthBox(
                maxWidth: 840,
                child: TabBarView(
                  controller: _tabController,
                  children: [
                    SettingsAppearanceTab(themeService: widget.themeService),
                    SettingsContentTab(
                      authService: widget.authService,
                      preferenceService: widget.preferenceService,
                      channelService: widget.channelService,
                      section: _contentSection,
                      onSectionChanged: (s) =>
                          setState(() => _contentSection = s),
                      onSavingChanged: (saving) =>
                          setState(() => _isSaving = saving),
                    ),
                    SettingsAppTab(
                      version: _version,
                      preferenceService: widget.preferenceService,
                    ),
                  ],
                ),
              ),
      ),
    );
  }

  Widget _buildExpandedMasterDetail(BuildContext context) {
    final tokens = context.tokens;

    return MaxWidthBox(
      maxWidth: 1080,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            width: 240,
            child: ListView(
              padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 12),
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(12, 4, 12, 8),
                  child: Text(
                    'CATEGORIES',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.bold,
                      letterSpacing: 0.8,
                      color: tokens.onSurfaceMuted,
                    ),
                  ),
                ),
                _RailTile(
                  icon: Icons.palette_outlined,
                  label: 'Appearance',
                  selected: _selectedTab == SettingsTab.appearance,
                  onTap: () => _selectTab(SettingsTab.appearance),
                ),
                const SizedBox(height: 4),
                _RailTile(
                  icon: Icons.tune_rounded,
                  label: 'Content & Feeds',
                  selected: _selectedTab == SettingsTab.content,
                  onTap: () => _selectTab(SettingsTab.content),
                ),
                Padding(
                  padding: const EdgeInsets.only(left: 20, top: 4, bottom: 4),
                  child: Column(
                    children: [
                      _RailSubTile(
                        label: 'Languages',
                        selected: _selectedTab == SettingsTab.content &&
                            _contentSection == ContentSettingsSection.languages,
                        onTap: () {
                          _selectTab(SettingsTab.content);
                          setState(() {
                            _contentSection = ContentSettingsSection.languages;
                          });
                        },
                      ),
                      _RailSubTile(
                        label: 'Followed Channels',
                        selected: _selectedTab == SettingsTab.content &&
                            _contentSection == ContentSettingsSection.channels,
                        onTap: () {
                          _selectTab(SettingsTab.content);
                          setState(() {
                            _contentSection = ContentSettingsSection.channels;
                          });
                        },
                      ),
                      _RailSubTile(
                        label: 'Primary Bible',
                        selected: _selectedTab == SettingsTab.content &&
                            _contentSection == ContentSettingsSection.bible,
                        onTap: () {
                          _selectTab(SettingsTab.content);
                          setState(() {
                            _contentSection = ContentSettingsSection.bible;
                          });
                        },
                      ),
                    ],
                  ),
                ),
                _RailTile(
                  icon: Icons.settings_applications_outlined,
                  label: 'App & System',
                  selected: _selectedTab == SettingsTab.app,
                  onTap: () => _selectTab(SettingsTab.app),
                ),
              ],
            ),
          ),
          VerticalDivider(width: 1, color: tokens.surfaceBorder),
          Expanded(
            child: switch (_selectedTab) {
              SettingsTab.appearance =>
                SettingsAppearanceTab(themeService: widget.themeService),
              SettingsTab.content => SettingsContentTab(
                  authService: widget.authService,
                  preferenceService: widget.preferenceService,
                  channelService: widget.channelService,
                  section: _contentSection,
                  showSectionSwitcher: false,
                  onSectionChanged: (s) => setState(() => _contentSection = s),
                  onSavingChanged: (saving) =>
                      setState(() => _isSaving = saving),
                ),
              SettingsTab.app => SettingsAppTab(
                  version: _version,
                  preferenceService: widget.preferenceService,
                ),
            },
          ),
        ],
      ),
    );
  }
}

class _RailTile extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _RailTile({
    required this.icon,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return ListTile(
      dense: true,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      tileColor: selected ? context.primary.withValues(alpha: 0.12) : null,
      leading: Icon(
        icon,
        size: 20,
        color: selected ? context.primary : tokens.onSurfaceMuted,
      ),
      title: Text(
        label,
        style: TextStyle(
          fontSize: 14,
          fontWeight: selected ? FontWeight.bold : FontWeight.w500,
          color: selected ? context.primary : tokens.onSurface,
        ),
      ),
      onTap: onTap,
    );
  }
}

class _RailSubTile extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _RailSubTile({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return ListTile(
      dense: true,
      visualDensity: VisualDensity.compact,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
      tileColor: selected ? context.primary.withValues(alpha: 0.08) : null,
      title: Text(
        label,
        style: TextStyle(
          fontSize: 13,
          fontWeight: selected ? FontWeight.w600 : FontWeight.normal,
          color: selected ? context.primary : tokens.onSurfaceMuted,
        ),
      ),
      onTap: onTap,
    );
  }
}
