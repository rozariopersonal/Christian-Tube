import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import '../../core/dimens.dart';
import '../../core/config/app_config.dart';
import '../../core/config/app_restart.dart';
import 'package:go_router/go_router.dart';
import '../auth/auth_service.dart';
import '../channels/channel_service.dart';
import '../discovery/controllers/feature_discovery_controller.dart';
import '../discovery/widgets/discover_feature_card.dart';
import '../engines/scripture/services/saved_scripture_service.dart';
import '../../core/services/user_preference_service.dart';
import '../help/l10n/help_strings_resolver.dart';
import '../playlists/services/playlist_service.dart';
import '../playlists/services/watch_later_service.dart';
import 'user_service.dart';
import 'widgets/app_share_dialog.dart';
import 'widgets/profile_account_actions.dart';
import 'widgets/environment_selector.dart';
import 'widgets/profile_settings_links.dart';
import 'widgets/profile_watch_history_carousel.dart';
import 'package:package_info_plus/package_info_plus.dart';
import '../feedback/widgets/voice_feedback_sheet.dart';
import '../../core/theme/app_tokens.dart';
import '../../core/theme/theme_service.dart';
import '../../core/layout/content_width.dart';
import '../../core/navigation/navigation_history_service.dart';
import '../../core/models/user.dart';
import '../admin/services/admin_pending_requests_service.dart';

class ProfileScreen extends StatefulWidget {
  final AuthService authService;
  final UserService userService;
  final ChannelService channelService;
  final ThemeService themeService;
  final FeatureDiscoveryController? discoveryController;

  const ProfileScreen({
    super.key,
    required this.authService,
    required this.userService,
    required this.channelService,
    required this.themeService,
    this.discoveryController,
  });

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  bool _switchingEnvironment = false;

  Future<void> _switchEnvironment(AppEnvironment environment) async {
    if (_switchingEnvironment || !AppConfig.canSwitchEnvironment ||
        !widget.authService.isAdmin || widget.authService.isLoading) {
      return;
    }
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        scrollable: true,
        title: Text('Switch to ${environment.name.toUpperCase()}?'),
        content: const Text(
          'This signs you out, clears local data and offline downloads, and restarts the app at onboarding.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: const Text('Switch environment'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted || !widget.authService.isAdmin ||
        widget.authService.isLoading) {
      return;
    }
    setState(() => _switchingEnvironment = true);
    try {
      await widget.authService.signOut();
      await AppConfig.selectEnvironment(environment);
      NavigationHistoryService.instance.resetToTab('/feed');
      AppRestart.restart();
    } catch (error) {
      if (mounted) {
        setState(() => _switchingEnvironment = false);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Could not switch environment. Please try again.'),
          ),
        );
      }
    }
  }

  late final FeatureDiscoveryController _discoveryController =
      widget.discoveryController ?? FeatureDiscoveryController();
  late final bool _ownsDiscoveryController =
      widget.discoveryController == null;

  String? _version;
  Future<void> _loadVersion() async {
    try {
      final info = await PackageInfo.fromPlatform();
      if (mounted) setState(() => _version = info.version);
    } catch (_) {}
  }

  @override
  void initState() {
    super.initState();
    _discoveryController.load('profile');
    _loadVersion();
  }

  @override
  void dispose() {
    if (_ownsDiscoveryController) {
      _discoveryController.dispose();
    }
    super.dispose();
  }

  Future<bool> _confirmAccountSwitch(
    BuildContext context,
    User current,
    User next,
  ) async {
    final currentLabel =
        current.email.isNotEmpty ? current.email : current.displayName;
    final nextLabel = next.email.isNotEmpty ? next.email : next.displayName;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Switch account?'),
        content: Text(
          'Continue as $nextLabel? Local data and offline downloads for $currentLabel will be removed from this device.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Switch account'),
          ),
        ],
      ),
    );
    return confirmed == true;
  }

  Future<bool> _confirmSignOut(BuildContext context) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Sign out and clear this device?'),
        content: const Text(
          'This removes this account’s cached data and offline downloads from this device. Your account and cloud data are not deleted.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: Theme.of(dialogContext).colorScheme.error,
              foregroundColor: Theme.of(dialogContext).colorScheme.onError,
            ),
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Sign out and clear data'),
          ),
        ],
      ),
    );
    return confirmed == true;
  }

  Future<void> _handleSignOut(BuildContext context) async {
    if (!await _confirmSignOut(context) || !context.mounted) return;
    final router = GoRouter.maybeOf(context);
    await widget.authService.signOut();
    NavigationHistoryService.instance.resetToTab('/feed');
    router?.go('/onboarding');
  }

  Future<void> _handleGoogleSignIn(BuildContext context) async {
    final user = await widget.authService.signInWithGoogle(
      onConfirmAccountSwitch: (current, next) =>
          _confirmAccountSwitch(context, current, next),
    );
    if (context.mounted) {
      if (user != null) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Welcome, ${user.displayName}!')),
        );
      } else if (widget.authService.lastError != null) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(widget.authService.lastError!)),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: Listenable.merge([
        widget.authService,
        widget.userService,
        _discoveryController,
        UserPreferenceService.instance,
        WatchLaterService.instance,
        PlaylistService.instance,
      ]),
      builder: (context, _) {
        final user = widget.authService.currentUser;
        final isAdmin = widget.authService.isAdmin;
        final history = widget.userService.history;
        final playlists = PlaylistService.instance.playlists;
        final watchLaterCount = WatchLaterService.instance.count;
        final languages = UserPreferenceService.instance.preferences.languages;
        final helpStrings = HelpStringsResolver.forProfileLanguages(languages);

        return Scaffold(
          appBar: AppBar(
            automaticallyImplyLeading: false,
            titleSpacing: AppDimens.lg,
            title: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Image.asset(
                  'assets/logo.png',
                  height: 26,
                  fit: BoxFit.contain,
                  errorBuilder: (ctx, __, ___) => Icon(Icons.menu_book_rounded,
                      color: Theme.of(ctx).colorScheme.primary),
                ),
                const SizedBox(width: 8),
                const Flexible(
                  child: Text('You',
                      style:
                          TextStyle(fontWeight: FontWeight.bold, fontSize: 20),
                      overflow: TextOverflow.ellipsis),
                ),
              ],
            ),

          ),
          body: MaxWidthBox(
            child: ListView(
              padding: const EdgeInsets.symmetric(vertical: 8),
              children: [
                // User Account Header Card
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: user != null
                      ? Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Row(
                              children: [
                                CircleAvatar(
                                  radius: 28,
                                  backgroundColor:
                                      Theme.of(context).colorScheme.primary,
                                  backgroundImage: user.photoUrl != null
                                      ? NetworkImage(user.photoUrl!)
                                      : null,
                                  child: user.photoUrl == null
                                      ? Text(
                                          user.displayName.isNotEmpty
                                              ? user.displayName[0]
                                                  .toUpperCase()
                                              : 'U',
                                          style: TextStyle(
                                              color: Theme.of(context)
                                                  .colorScheme
                                                  .onPrimary,
                                              fontSize: 22,
                                              fontWeight: FontWeight.bold),
                                        )
                                      : null,
                                ),
                                const SizedBox(width: 14),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          Flexible(
                                            child: Text(
                                              user.displayName,
                                              overflow: TextOverflow.ellipsis,
                                              style: const TextStyle(
                                                  fontWeight: FontWeight.bold,
                                                  fontSize: 18),
                                            ),
                                          ),
                                          if (isAdmin) ...[
                                            const SizedBox(width: 8),
                                            Container(
                                              padding:
                                                  const EdgeInsets.symmetric(
                                                      horizontal: 6,
                                                      vertical: 2),
                                              decoration: BoxDecoration(
                                                color: Theme.of(context)
                                                    .colorScheme
                                                    .primary,
                                                borderRadius:
                                                    BorderRadius.circular(6),
                                              ),
                                              child: Text('ADMIN',
                                                  style: TextStyle(
                                                      color: ColorScheme.of(
                                                              context)
                                                          .onPrimary,
                                                      fontSize: 11,
                                                      fontWeight:
                                                          FontWeight.bold)),
                                            ),
                                          ],
                                        ],
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        user.email,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                            color:
                                                context.tokens.onSurfaceMuted,
                                            fontSize: 13),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 14),
                            ProfileAccountActions(
                              loading: widget.authService.isLoading,
                              onSwitch: () => _handleGoogleSignIn(context),
                              onSignOut: () => _handleSignOut(context),
                            ),
                          ],
                        )
                      : Container(
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            color: context.tokens.surfaceVariant,
                            borderRadius: BorderRadius.circular(16),
                          ),
                          child: Column(
                            children: [
                              const Text(
                                'Sign in to sync your followed channels, playlists, and access admin tools.',
                                textAlign: TextAlign.center,
                                style: TextStyle(fontSize: 13),
                              ),
                              const SizedBox(height: 14),
                              if (widget.authService.isLoading)
                                const Center(
                                    child: Padding(
                                        padding: EdgeInsets.all(8),
                                        child: CircularProgressIndicator()))
                              else
                                ElevatedButton.icon(
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: context.tokens.onSurface,
                                    foregroundColor: context.tokens.background,
                                    elevation: 0,
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 20, vertical: 12),
                                    shape: RoundedRectangleBorder(
                                        borderRadius:
                                            BorderRadius.circular(20)),
                                  ),
                                  onPressed: () => _handleGoogleSignIn(context),
                                  icon: Image.network(
                                    'https://www.gstatic.com/images/branding/product/2x/googleg_48dp.png',
                                    height: 18,
                                    errorBuilder: (ctx, __, ___) => Icon(
                                        Icons.account_circle,
                                        color:
                                            Theme.of(ctx).colorScheme.primary),
                                  ),
                                  label: const Text('Continue with Google',
                                      style: TextStyle(
                                          fontWeight: FontWeight.bold)),
                                ),
                            ],
                          ),
                        ),
                ),
                if (AppConfig.canSwitchEnvironment && isAdmin && !widget.authService.isLoading)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                    child: EnvironmentSelector(
                      enabled: !_switchingEnvironment && !widget.authService.isLoading,
                      onSelect: _switchEnvironment,
                    ),
                  ),
                const SizedBox(height: 16),

                // ADMIN CONSOLE SECTION (If Admin)
                if (isAdmin) ...[
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: Material(
                      color: context.tokens.surfaceVariant,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(16),
                        side: BorderSide(color: context.tokens.surfaceBorder),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(14),
                        child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Icon(Icons.admin_panel_settings,
                                  color: context.tokens.accent, size: 20),
                              const SizedBox(width: 8),
                              Text('Admin Console',
                                  style: TextStyle(
                                      fontWeight: FontWeight.bold,
                                      fontSize: 15,
                                      color: context.tokens.onSurface)),
                            ],
                          ),
                          const SizedBox(height: 8),
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: Icon(Icons.people_alt_outlined,
                                color: context.tokens.accent),
                            title: const Text('User Management',
                                style: TextStyle(
                                    fontWeight: FontWeight.bold, fontSize: 13)),
                            subtitle: const Text(
                                'View registered users, block or unblock accounts',
                                style: TextStyle(fontSize: 13)),
                            trailing: const Icon(Icons.chevron_right, size: 20),
                            onTap: () {
                              context.push('/admin-users');
                            },
                          ),
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: Icon(Icons.analytics_outlined,
                                color: context.tokens.accent),
                            title: const Text('Analytics Heatmap',
                                style: TextStyle(
                                    fontWeight: FontWeight.bold, fontSize: 13)),
                            subtitle: const Text(
                                'Feature adoption, settings usage & discovery lift',
                                style: TextStyle(fontSize: 13)),
                            trailing: const Icon(Icons.chevron_right, size: 20),
                            onTap: () {
                              context.push('/admin/analytics');
                            },
                          ),
                        ],
                      ),
                    ),
                    ),
                  ),
                  const SizedBox(height: 16),
                ],

                if (_discoveryController.state.recommendation != null &&
                    !_discoveryController.state.dismissed) ...[
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: DiscoverFeatureCard(
                      recommendation: _discoveryController.state.recommendation,
                      dismissed: _discoveryController.state.dismissed,
                      onAccept: () => _discoveryController.accept(
                        (route) {
                          if (context.mounted) context.push(route);
                        },
                      ),
                      onDismiss: () => _discoveryController.dismiss(),
                    ),
                  ),
                  const SizedBox(height: 16),
                ],

                // History Section with Horizontal Carousel
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Flexible(child: Text('Watch History',
                          style: TextStyle(
                              fontSize: 17, fontWeight: FontWeight.bold))),
                      TextButton(
                        onPressed: () {
                          context.push('/history');
                        },
                        child: const Text('View all',
                            style: TextStyle(fontWeight: FontWeight.w600)),
                      ),
                    ],
                  ),
                ),

                if (history.isEmpty)
                  Padding(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                    child: Text(
                      'Videos you watch will show up here.',
                      style: TextStyle(
                          color: context.tokens.onSurfaceMuted, fontSize: 13),
                    ),
                  )
                else
                  ProfileWatchHistoryCarousel(
                    videos: history,
                    onOpen: (video) => context.push('/watch/${video.id}', extra: {'video': video}),
                  ),

                const Divider(height: 24),

                ListTile(
                  leading: Icon(Icons.auto_awesome_outlined, color: context.accent),
                  title: const Text('Ask AI settings'),
                  subtitle: const Text('Language and response detail'),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () => context.push('/profile/ask-ai'),
                ),
                // Watch Later Section
                ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 16),
                  leading: Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(
                      color: context.tokens.accent.withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Icon(Icons.watch_later_rounded,
                        color: context.tokens.accent),
                  ),
                  title: const Text('Watch Later',
                      style:
                          TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                  subtitle: Text(
                    watchLaterCount == 1
                        ? '1 video saved'
                        : '$watchLaterCount videos saved',
                    style: TextStyle(
                        color: context.tokens.onSurfaceMuted, fontSize: 13),
                  ),
                  trailing: const Icon(Icons.chevron_right, size: 20),
                  onTap: () {
                    context.push('/watch-later');
                  },
                ),

                // Saved Scriptures & Verses Section
                ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 16),
                  leading: Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(
                      color: context.tokens.accent.withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Icon(Icons.bookmark_rounded,
                        color: context.tokens.accent),
                  ),
                  title: const Text('Saved Scriptures & Verses',
                      style:
                          TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                  subtitle: ValueListenableBuilder<int>(
                    valueListenable: SavedScriptureService().savedCountNotifier,
                    builder: (context, count, _) => Text(
                      count == 1
                          ? '1 favourite verse saved'
                          : '$count favourite verses saved',
                      style: TextStyle(
                          color: context.tokens.onSurfaceMuted, fontSize: 13),
                    ),
                  ),
                  trailing: const Icon(Icons.chevron_right, size: 20),
                  onTap: () {
                    context.push('/saved-scriptures');
                  },
                ),

                if (!kIsWeb)
                  ListTile(
                    contentPadding: const EdgeInsets.symmetric(horizontal: 16),
                    leading: Container(
                      width: 40,
                      height: 40,
                      decoration: BoxDecoration(
                        color: context.tokens.accent.withValues(alpha: 0.15),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Icon(Icons.download_for_offline_rounded,
                          color: context.tokens.accent),
                    ),
                    title: const Text('Offline Library & Downloads',
                        style: TextStyle(
                            fontWeight: FontWeight.bold, fontSize: 15)),
                    subtitle: Text(
                      'Bibles, Dictionaries, Books & Commentaries',
                      style: TextStyle(
                          color: context.tokens.onSurfaceMuted, fontSize: 13),
                    ),
                    trailing: const Icon(Icons.chevron_right, size: 20),
                    onTap: () {
                      context.push('/downloads');
                    },
                  ),

                const Divider(height: 24),

                // Playlists Section Header
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: Row(
                    children: [
                      const Expanded(
                        child: Text(
                          'Playlists',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                              fontSize: 17, fontWeight: FontWeight.bold),
                        ),
                      ),
                      IconButton(
                        icon: const Icon(Icons.add, size: 20),
                        tooltip: 'New Playlist',
                        onPressed: () => _showCreatePlaylistDialog(context),
                      ),
                      TextButton(
                        onPressed: () {
                          context.push('/playlists');
                        },
                        child: const Text('View all',
                            style: TextStyle(fontWeight: FontWeight.w600)),
                      ),
                    ],
                  ),
                ),

                if (playlists.isEmpty)
                  Padding(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                    child: Text(
                      'No playlists yet. Tap + to create your first playlist!',
                      style: TextStyle(
                          color: context.tokens.onSurfaceMuted, fontSize: 13),
                    ),
                  )
                else
                  ...playlists.take(5).map(
                    (p) => ListTile(
                      contentPadding:
                          const EdgeInsets.symmetric(horizontal: 16),
                      leading: Container(
                        width: 44,
                        height: 44,
                        decoration: BoxDecoration(
                          color: context.tokens.surfaceVariant,
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Icon(Icons.playlist_play,
                            color: context.tokens.accent),
                      ),
                      title: Text(p.title,
                          style: const TextStyle(
                              fontWeight: FontWeight.w600, fontSize: 14)),
                      subtitle: Text(
                          p.videoCount == 1
                              ? '1 video'
                              : '${p.videoCount} videos',
                          style: TextStyle(
                              color: context.tokens.onSurfaceMuted,
                              fontSize: 13)),
                      trailing: const Icon(Icons.chevron_right, size: 20),
                      onTap: () {
                        context.push('/playlists/${p.id}', extra: p);
                      },
                    ),
                  ),

                const Divider(height: 24),

                ProfileSettingsLinks(
                  isAdmin: isAdmin,
                  pendingRequests: AdminPendingRequestsService.instance,
                ),

                // Help & Quick Guides Section
                ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 16),
                  leading: const Icon(Icons.help_outline_rounded),
                  title: Text(
                    helpStrings.helpTitle,
                    style: const TextStyle(
                      fontWeight: FontWeight.bold,
                      fontSize: 15,
                    ),
                  ),
                  subtitle: Text(
                    helpStrings.helpSubtitle,
                    style: TextStyle(
                      fontSize: 13,
                      color: context.tokens.onSurfaceMuted,
                    ),
                  ),
                  trailing: const Icon(Icons.chevron_right, size: 20),
                  onTap: () {
                    context.push('/help');
                  },
                ),

                // Share App & QR Code Section
                ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 16),
                  leading: const Icon(Icons.qr_code_2_rounded),
                  title: const Text('Share App & QR Code',
                      style:
                          TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                  subtitle: const Text('Share download link or scan QR code',
                      style: TextStyle(fontSize: 13)),
                  trailing: const Icon(Icons.chevron_right, size: 20),
                  onTap: () => AppShareDialog.show(context),
                ),

                ProfileUpdateAction(version: _version),
                // Feedback & Bug Report Section
                ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 16),
                  leading: const Icon(Icons.feedback_outlined),
                  title: const Text('Send Feedback & Report Issue',
                      style:
                          TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                  subtitle: const Text('Speak or type feedback with automatic screen context',
                      style: TextStyle(fontSize: 13)),
                  trailing: const Icon(Icons.chevron_right, size: 20),
                  onTap: () => VoiceFeedbackSheet.show(context),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  void _showCreatePlaylistDialog(BuildContext context) {
    final titleController = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('New Playlist'),
        content: TextField(
          controller: titleController,
          decoration: const InputDecoration(
              labelText: 'Playlist Title', border: OutlineInputBorder()),
          autofocus: true,
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () async {
              final title = titleController.text.trim();
              if (title.isNotEmpty) {
                await PlaylistService.instance.createPlaylist(title);
                if (ctx.mounted) Navigator.pop(ctx);
              }
            },
            child: const Text('Create'),
          ),
        ],
      ),
    );
  }
}
