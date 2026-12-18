import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/app_tokens.dart';
import '../services/profile_update_action.dart';
import '../../../core/services/ai_search_options.dart';
import '../../../core/utils/formatters.dart';
import '../../admin/services/admin_pending_requests_service.dart';

class ProfileSettingsLinks extends StatelessWidget {
  final bool isAdmin;
  final AdminPendingRequestsService pendingRequests;
  const ProfileSettingsLinks({
    super.key,
    required this.isAdmin,
    required this.pendingRequests,
  });

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: pendingRequests,
      builder: (context, _) {
        final count = isAdmin ? pendingRequests.total : 0;
        return Column(
          children: [
            _link(
              context,
              Icons.language,
              'Language',
              'Readable content languages',
              '/profile/settings/language',
            ),
            _link(
              context,
              Icons.category_outlined,
              'Channels',
              'Follows and favorites',
              count > 0 ? '/channels?tab=requests' : '/channels',
              badge: count,
            ),
            _link(
              context,
              Icons.auto_awesome_outlined,
              'Ask AI settings',
              'Response language and detail',
              AskAiOptions.path,
            ),
            _link(
              context,
              Icons.menu_book_outlined,
              'Bible settings',
              'Primary Bible version',
              '/profile/settings/bible',
            ),
            _link(
              context,
              Icons.view_day_outlined,
              'Word Feed settings',
              'Lock-screen scripture cards',
              '/profile/settings/word-feed',
            ),
            _link(
              context,
              Icons.palette_outlined,
              'Appearance',
              'Theme, accent color and font',
              '/profile/settings/appearance',
            ),
            _link(
              context,
              Icons.settings_applications_outlined,
              'App settings',
              'Start page and setup',
              '/profile/settings/app',
            ),
          ],
        );
      },
    );
  }

  Widget _link(
    BuildContext context,
    IconData icon,
    String title,
    String subtitle,
    String path, {
    int badge = 0,
  }) {
    return ProfileLinkTile(
      icon: icon,
      title: title,
      subtitle: subtitle,
      badge: badge,
      onTap: () => context.push(path),
    );
  }
}

class ProfileLinkTile extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;
  final int badge;
  final VoidCallback? onTap;
  const ProfileLinkTile({
    super.key,
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
    this.badge = 0,
  });

  @override
  Widget build(BuildContext context) {
    return ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 16),
      leading: Icon(icon, color: context.tokens.onSurfaceMuted),
      title: Text(title, style: Theme.of(context).textTheme.titleMedium),
      subtitle: Semantics(
        label: subtitle,
        child: ExcludeSemantics(
          child: _FittedSubtitle(subtitle),
        ),
      ),
      trailing: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (badge > 0)
            Text('$badge', style: TextStyle(color: context.tokens.accent)),
          const Icon(Icons.chevron_right, size: 20),
        ],
      ),
      onTap: onTap,
    );
  }
}

class ProfileUpdateAction extends StatefulWidget {
  final String? version;
  final Future<Map<String, dynamic>?> Function()? checkForUpdate;
  const ProfileUpdateAction(
      {super.key, required this.version, this.checkForUpdate});
  @override
  State<ProfileUpdateAction> createState() => _ProfileUpdateActionState();
}

class _ProfileUpdateActionState extends State<ProfileUpdateAction> {
  bool _checking = false;
  Future<void> _check() async {
    if (_checking) return;
    setState(() => _checking = true);
    try {
      await ProfileUpdateActionService.check(context,
          checkForUpdate: widget.checkForUpdate);
    } finally {
      if (mounted) setState(() => _checking = false);
    }
  }

  @override
  Widget build(BuildContext context) => ProfileLinkTile(
        icon: Icons.system_update_rounded,
        title: 'Check for Updates',
        subtitle: widget.version == null
            ? 'Current version: unavailable'
            : 'Current version: ${Formatters.formatAppVersion(widget.version!)}',
        onTap: _checking ? null : _check,
      );
}

/// Keep subtitles on one line down to 85% of the scaled body size.
/// At extreme sizes the visible text can ellipsize; semantics retains it all.
class _FittedSubtitle extends StatelessWidget {
  final String text;
  const _FittedSubtitle(this.text);

  @override
  Widget build(BuildContext context) {
    final style = Theme.of(context).textTheme.bodyMedium!.copyWith(
          color: context.tokens.onSurfaceMuted,
        );
    return LayoutBuilder(builder: (context, constraints) {
      final scaler = MediaQuery.textScalerOf(context);
      final painter = TextPainter(
        text: TextSpan(text: text, style: style),
        textDirection: Directionality.of(context),
        textScaler: scaler,
        maxLines: 1,
      )..layout();
      final factor = painter.width > constraints.maxWidth
          ? (constraints.maxWidth / painter.width)
              .clamp((13 / style.fontSize!).clamp(0.85, 1.0), 1.0)
          : 1.0;
      painter.dispose();
      return Text(text,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: style.copyWith(fontSize: style.fontSize! * factor));
    });
  }
}
