import 'dart:async';
import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import 'package:go_router/go_router.dart';
import '../../../core/models/video.dart';
import '../../playlists/services/watch_later_service.dart';
import '../../../core/services/notification_service.dart';
import '../../auth/auth_service.dart';
import '../services/notifications_feed_service.dart';
import '../services/content_notice.dart';

class NotificationsScreen extends StatefulWidget {
  final NotificationsFeedService? feedService;
  final void Function(String route, {bool playNow})? onOpenRoute;
  final Future<bool> Function(Video)? onSaveWatchLater;
  final void Function(ContentNotice)? onOpenNotice;

  const NotificationsScreen({
    super.key,
    this.feedService,
    this.onOpenRoute,
    this.onSaveWatchLater,
    this.onOpenNotice,
  });

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  late final NotificationsFeedService _service =
      widget.feedService ?? NotificationsFeedService.instance;
  bool _markingAll = false;

  late final bool Function() _isInboxVisible = () {
    final lifecycle = WidgetsBinding.instance.lifecycleState;
    return mounted &&
        (lifecycle == null || lifecycle == AppLifecycleState.resumed) &&
        (ModalRoute.of(context)?.isCurrent ?? true);
  };

  Future<void> _refreshInbox() async {
    await NotificationService().replayPendingWatchLater();
    await _service.refresh();
  }

  @override
  void initState() {
    super.initState();
    _service.addListener(_onChanged);
    _service.observeInboxVisibility(_isInboxVisible);
    unawaited(_refreshInbox());
  }

  @override
  void dispose() {
    _service.stopObservingInboxVisibility(_isInboxVisible);
    _service.removeListener(_onChanged);
    super.dispose();
  }

  void _onChanged() {
    if (mounted) setState(() {});
  }

  String _formatRelativeTime(DateTime publishedAt) {
    final diff = DateTime.now().difference(publishedAt);
    if (diff.inMinutes < 1) return 'Just now';
    if (diff.inMinutes < 60) return '${diff.inMinutes}m ago';
    if (diff.inHours < 24) return '${diff.inHours}h ago';
    if (diff.inDays < 7) return '${diff.inDays}d ago';
    final weeks = diff.inDays ~/ 7;
    return '${weeks}w ago';
  }

  Future<void> _markAllRead() async {
    if (_markingAll) return;
    setState(() => _markingAll = true);
    final saved = await _service.markRead(markAll: true);
    if (!mounted) return;
    setState(() => _markingAll = false);
    if (!saved) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not save read status on this device. Try again.')),
      );
    }
  }

  void _openItem(UserNotificationItem item) {
    unawaited(_service.markRead(videoId: item.videoId));
    if (widget.onOpenRoute != null) {
      widget.onOpenRoute!(item.route, playNow: true);
      return;
    }
    if (item.route.startsWith('/watch/')) {
      context.push(item.route, extra: const {'playNow': true});
    } else {
      context.push(item.route);
    }
  }

  Future<void> _addToWatchLater(UserNotificationItem item) async {
    final video = Video(
      id: item.videoId,
      title: item.title,
      thumbnailUrl:
          item.thumbnail ?? 'https://img.youtube.com/vi/${item.videoId}/hqdefault.jpg',
      channelId: item.channelId ?? '',
      channelTitle: item.channelName,
      channelAvatarUrl: item.channelThumbnail,
      publishedAt: item.publishedAt,
      duration: item.duration ?? '0:00',
      type: item.type,
      mediaKind: item.mediaKind,
    );
    final owner = AuthService.shared?.currentUser?.id;
    var saved = false;
    try {
      final saveOverride = widget.onSaveWatchLater;
      if (saveOverride != null) {
        saved = await saveOverride(video);
      } else if (owner != null) {
        saved = await WatchLaterService.instance.saveFromNotification(video, userId: owner);
      }
      if (saved && (saveOverride != null || AuthService.shared?.currentUser?.id == owner)) {
        await _service.markRead(videoId: video.id);
      }
    } catch (_) {}
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(saved ? 'Saved to Watch Later' : 'Could not save to Watch Later. Try again.'),
    ));
  }

  Widget _noticeLeading(ContentNotice notice) {
    final fallback = Icon(notice.removesChannel
        ? Icons.remove_circle_outline
        : notice.opensChannel
            ? Icons.add_circle_outline
            : notice.article != null
                ? Icons.article_outlined
                : Icons.notifications_outlined);
    final logo = notice.channelThumbnail;
    if (logo == null) return fallback;
    return ClipOval(
      child: Image.network(
        logo,
        width: 36,
        height: 36,
        fit: BoxFit.cover,
        cacheWidth: 96,
        excludeFromSemantics: true,
        errorBuilder: (_, error, stackTrace) => fallback,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final items = _service.items;
    final hasUnread = items.any((i) => !i.isRead);
    final colorScheme = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(
        automaticallyImplyLeading: false,
        titleSpacing: AppDimens.lg,
        title: const Text('Notifications'),
        bottom: _service.error == null
            ? null
            : const PreferredSize(
                preferredSize: Size.fromHeight(32),
                child: Padding(
                  padding: EdgeInsets.only(bottom: 8),
                  child: Text('Could not refresh. Pull down to retry.'),
                ),
              ),
        actions: [
          if (hasUnread)
            TextButton(
              onPressed: _markingAll ? null : _markAllRead,
              child: const Text('Mark all read'),
            ),
        ],
      ),
      body: MaxWidthBox(
        child: _buildInbox(context, items, colorScheme),
      ),
    );
  }

  Widget _buildInbox(
    BuildContext context,
    List<UserNotificationItem> items,
    ColorScheme colorScheme,
  ) {
    return RefreshIndicator(
        onRefresh: _refreshInbox,
        child: _service.isLoading && items.isEmpty
            ? const Center(child: CircularProgressIndicator())
            : items.isEmpty
                ? ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    children: [
                      SizedBox(
                        height: MediaQuery.sizeOf(context).height * 0.65,
                        child: Center(
                          child: Padding(
                            padding: const EdgeInsets.all(24),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  Icons.notifications_none_rounded,
                                  size: 56,
                                  color: colorScheme.onSurfaceVariant,
                                ),
                                const SizedBox(height: 12),
                                Text(
                                  'Your notifications live here',
                                  style: Theme.of(context).textTheme.titleMedium,
                                  textAlign: TextAlign.center,
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  'Follow channels to get notified when new videos are uploaded.',
                                  style: Theme.of(context)
                                      .textTheme
                                      .bodyMedium
                                      ?.copyWith(color: colorScheme.onSurfaceVariant),
                                  textAlign: TextAlign.center,
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ],
                  )
                : ListView.builder(
                    itemCount: items.length,
                    itemBuilder: (context, index) {
                      final item = items[index];
                      final notice = item.notice;
                      if (notice != null) {
                        final scheme = Theme.of(context).colorScheme;
                        return ListTile(
                          tileColor: item.isRead ? null : scheme.surfaceContainer,
                          leading: _noticeLeading(notice),
                          title: Text(notice.title),
                          subtitle: Text(
                            '${notice.body}\n${_formatRelativeTime(notice.publishedAt)}',
                          ),
                          trailing: item.isRead ? null : Icon(
                            Icons.circle, size: 8, color: scheme.primary,
                            semanticLabel: 'Unread',
                          ),
                          onTap: () {
                            unawaited(_service.markRead(videoId: notice.inboxId));
                            widget.onOpenNotice?.call(notice);
                          },
                        );
                      }
                      return InkWell(
                        onTap: () => _openItem(item),
                        child: Container(
                          color: item.isRead
                              ? null
                              : colorScheme.primary.withValues(alpha: 0.06),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 10,
                          ),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Padding(
                                padding: const EdgeInsets.only(top: 16, right: 6),
                                child: SizedBox(
                                  width: 8,
                                  height: 8,
                                  child: item.isRead
                                      ? null
                                      : DecoratedBox(
                                          decoration: BoxDecoration(
                                            color: colorScheme.primary,
                                            shape: BoxShape.circle,
                                          ),
                                        ),
                                ),
                              ),
                              CircleAvatar(
                                radius: 18,
                                backgroundImage: (item.channelThumbnail != null &&
                                        item.channelThumbnail!.isNotEmpty)
                                    ? NetworkImage(item.channelThumbnail!)
                                    : null,
                                child: (item.channelThumbnail == null ||
                                        item.channelThumbnail!.isEmpty)
                                    ? Text(
                                        item.channelName.isNotEmpty
                                            ? item.channelName[0].toUpperCase()
                                            : 'C',
                                      )
                                    : null,
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      '${item.channelName}: ${item.title}',
                                      maxLines: 3,
                                      overflow: TextOverflow.ellipsis,
                                      style: Theme.of(context)
                                          .textTheme
                                          .bodyMedium
                                          ?.copyWith(
                                            fontWeight: item.isRead
                                                ? FontWeight.w400
                                                : FontWeight.w600,
                                          ),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      _formatRelativeTime(item.publishedAt),
                                      style: Theme.of(context)
                                          .textTheme
                                          .bodySmall
                                          ?.copyWith(color: colorScheme.onSurfaceVariant),
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(width: 10),
                              Stack(
                                alignment: Alignment.bottomRight,
                                children: [
                                  ClipRRect(
                                    borderRadius: BorderRadius.circular(6),
                                    child: SizedBox(
                                      width: 96,
                                      height: 54,
                                      child: (item.thumbnail != null &&
                                              item.thumbnail!.isNotEmpty)
                                          ? Image.network(
                                              item.thumbnail!,
                                              fit: BoxFit.cover,
                                              errorBuilder: (_, __, ___) =>
                                                  ColoredBox(
                                                color: context.tokens.surfaceVariant,
                                                child: const Icon(Icons.play_arrow),
                                              ),
                                            )
                                          : ColoredBox(
                                              color: context.tokens.surfaceVariant,
                                              child: const Icon(Icons.play_arrow),
                                            ),
                                    ),
                                  ),
                                  if (item.duration != null &&
                                      item.duration!.isNotEmpty &&
                                      item.duration != '0:00')
                                    Container(
                                      margin: const EdgeInsets.all(4),
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 4,
                                        vertical: 1,
                                      ),
                                      decoration: BoxDecoration(
                                        color: context.tokens.scrim.withValues(alpha: 0.78),
                                        borderRadius: BorderRadius.circular(3),
                                      ),
                                      child: Text(
                                        item.duration!,
                                        style: TextStyle(
                                          color: context.tokens.onScrim,
                                          fontSize: 10,
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                    ),
                                ],
                              ),
                              PopupMenuButton<String>(
                                icon: const Icon(Icons.more_vert, size: 18),
                                onSelected: (value) {
                                  if (value == 'watch_later') {
                                    unawaited(_addToWatchLater(item));
                                  } else if (value == 'play') {
                                    _openItem(item);
                                  }
                                },
                                itemBuilder: (_) => const [
                                  PopupMenuItem(
                                    value: 'play',
                                    child: Text('Play now'),
                                  ),
                                  PopupMenuItem(
                                    value: 'watch_later',
                                    child: Text('Save to Watch Later'),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
    );
  }
}
