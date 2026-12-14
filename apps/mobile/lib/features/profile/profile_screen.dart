import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:go_router/go_router.dart';
import '../auth/auth_service.dart';
import '../channels/channel_service.dart';
import '../discovery/controllers/feature_discovery_controller.dart';
import '../discovery/widgets/discover_feature_card.dart';
import '../engines/scripture/services/saved_scripture_service.dart';
import '../help/controllers/help_tour_controller.dart';
import '../help/l10n/help_strings_resolver.dart';
import '../playlists/services/playlist_service.dart';
import '../playlists/services/watch_later_service.dart';
import 'user_service.dart';
import 'widgets/app_share_dialog.dart';
import '../feedback/widgets/voice_feedback_sheet.dart';
import '../../core/theme/app_tokens.dart';
import '../../core/theme/theme_service.dart';
import '../../core/layout/adaptivity.dart';
import '../../core/layout/content_width.dart';
import '../../core/navigation/navigation_history_service.dart';
import '../../core/models/video.dart';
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
  late final FeatureDiscoveryController _discoveryController =
      widget.discoveryController ?? FeatureDiscoveryController();
  late final bool _ownsDiscoveryController =
      widget.discoveryController == null;

  @override
  void initState() {
    super.initState();
    _discoveryController.load('profile');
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
        HelpTourController.instance,
        WatchLaterService.instance,
        PlaylistService.instance,
      ]),
      builder: (context, _) {
        final user = widget.authService.currentUser;
        final isAdmin = widget.authService.isAdmin;
        final history = widget.userService.history;
        final playlists = PlaylistService.instance.playlists;
        final watchLaterCount = WatchLaterService.instance.count;
        final helpStrings = HelpStringsResolver.of(
          context,
          overrideLangCode: HelpTourController.instance.state.langOverride,
        );

        return Scaffold(
          appBar: AppBar(
            automaticallyImplyLeading: false,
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
            actions: needsCollapsedActions(MediaQuery.sizeOf(context).width)
                ? [
                    PopupMenuButton<String>(
                      icon: const Icon(Icons.more_vert),
                      tooltip: 'More',
                      onSelected: (value) {
                        if (value == 'settings') {
                          context.push('/settings');
                        }
                      },
                      itemBuilder: (context) => const [
                        PopupMenuItem(
                          value: 'settings',
                          child: ListTile(
                            leading: Icon(Icons.settings_outlined),
                            title: Text('Settings'),
                            contentPadding: EdgeInsets.zero,
                          ),
                        ),
                      ],
                    ),
                  ]
                : [
                    IconButton(
                      icon: const Icon(Icons.settings_outlined),
                      tooltip: 'Settings',
                      onPressed: () {
                        context.push('/settings');
                      },
                    ),
                  ],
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
                            Row(
                              children: [
                                Expanded(
                                  child: TextButton.icon(
                                    onPressed: widget.authService.isLoading
                                        ? null
                                        : () => _handleGoogleSignIn(context),
                                    style: TextButton.styleFrom(
                                      backgroundColor:
                                          context.tokens.surfaceVariant,
                                      foregroundColor:
                                          context.tokens.onSurface,
                                      shape: const StadiumBorder(),
                                      minimumSize: const Size(0, 38),
                                      padding: const EdgeInsets.symmetric(
                                          horizontal: 12),
                                    ),
                                    icon: Icon(
                                      Icons.switch_account_outlined,
                                      size: 18,
                                      color:
                                          Theme.of(context).colorScheme.primary,
                                    ),
                                    label: const Text(
                                      'Switch account',
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                          fontSize: 13,
                                          fontWeight: FontWeight.w500),
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 8),
                                TextButton.icon(
                                  onPressed: () => _handleSignOut(context),
                                  style: TextButton.styleFrom(
                                    backgroundColor: Theme.of(context)
                                        .colorScheme
                                        .error
                                        .withValues(alpha: 0.10),
                                    foregroundColor:
                                        Theme.of(context).colorScheme.error,
                                    shape: const StadiumBorder(),
                                    minimumSize: const Size(0, 38),
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 14),
                                  ),
                                  icon: const Icon(Icons.logout, size: 18),
                                  label: const Text(
                                    'Sign out',
                                    style: TextStyle(
                                        fontSize: 13,
                                        fontWeight: FontWeight.w500),
                                  ),
                                ),
                              ],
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
                                'Sign in to sync your followed channels, watch plans, and access admin tools.',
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
                      const Text('History',
                          style: TextStyle(
                              fontSize: 17, fontWeight: FontWeight.bold)),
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
                  SizedBox(
                    height: 150,
                    child: ListView.builder(
                      scrollDirection: Axis.horizontal,
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      itemCount: history.length > 8 ? 8 : history.length,
                      itemBuilder: (context, index) {
                        final video = history[index];
                        return _buildHistoryItem(context, video);
                      },
                    ),
                  ),

                const Divider(height: 24),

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

                // Daily Watch Plans (kept separate from personal playlists)
                ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 16),
                  leading: const Icon(Icons.alarm_rounded),
                  title: const Text('Daily Watch Plans',
                      style:
                          TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                  trailing: const Icon(Icons.chevron_right, size: 20),
                  onTap: () {
                    context.push('/watch-plans');
                  },
                ),

                const Divider(height: 24),

                // Channels Section
                ListenableBuilder(
                  listenable: AdminPendingRequestsService.instance,
                  builder: (context, _) {
                    final pendingCount = widget.authService.isAdmin
                        ? AdminPendingRequestsService.instance.total
                        : 0;
                    return ListTile(
                      contentPadding: const EdgeInsets.symmetric(horizontal: 16),
                      leading: const Icon(Icons.category_outlined),
                      title: const Text(
                        'Channels',
                        style: TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 15,
                        ),
                      ),
                      trailing: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          if (pendingCount > 0) ...[
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                                vertical: 2,
                              ),
                              decoration: BoxDecoration(
                                color: context.tokens.accent,
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Text(
                                '$pendingCount',
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.bold,
                                  color: context.tokens.onSurface,
                                ),
                              ),
                            ),
                            const SizedBox(width: 6),
                          ],
                          const Icon(Icons.chevron_right, size: 20),
                        ],
                      ),
                      onTap: () {
                        context.push(
                          pendingCount > 0
                              ? '/channels?tab=requests'
                              : '/channels',
                        );
                      },
                    );
                  },
                ),

                // Unified Settings & Preferences Section
                ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 16),
                  leading: const Icon(Icons.settings_outlined),
                  title: const Text('Settings & Preferences',
                      style:
                          TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                  subtitle: const Text(
                      'Theme, languages, channels, Bible, lock screen',
                      style: TextStyle(fontSize: 13)),
                  trailing: const Icon(Icons.chevron_right, size: 20),
                  onTap: () {
                    context.push('/settings');
                  },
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

  Widget _buildHistoryItem(BuildContext context, Video video) {
    return Container(
      width: 140,
      margin: const EdgeInsets.only(right: 12),
      child: InkWell(
        onTap: () {
          context.push('/watch/${video.id}', extra: {'video': video});
        },
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Stack(
              children: [
                ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: AspectRatio(
                    aspectRatio: 16 / 9,
                    child: CachedNetworkImage(
                      imageUrl: video.thumbnailUrl,
                      fit: BoxFit.cover,
                      errorWidget: (_, __, ___) =>
                          Container(color: context.tokens.surfaceVariant),
                    ),
                  ),
                ),
                if (video.duration != null && video.duration!.isNotEmpty)
                  Positioned(
                    right: 4,
                    bottom: 4,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 4, vertical: 1),
                      decoration: BoxDecoration(
                        color: context.tokens.scrim,
                        borderRadius: BorderRadius.circular(4),
                      ),
                      child: Text(
                        video.duration!,
                        style: TextStyle(
                            color: context.tokens.onScrim,
                            fontSize: 11,
                            fontWeight: FontWeight.bold),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              video.title,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                  fontSize: 13, fontWeight: FontWeight.w600, height: 1.2),
            ),
            Text(
              video.channelTitle,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style:
                  TextStyle(fontSize: 13, color: context.tokens.onSurfaceMuted),
            ),
          ],
        ),
      ),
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
