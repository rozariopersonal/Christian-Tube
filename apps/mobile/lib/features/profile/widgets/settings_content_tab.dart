import 'package:flutter/material.dart';

import '../../../core/layout/adaptivity.dart';
import '../../../core/models/user_preference.dart';
import '../../../core/services/user_preference_service.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/channel_follow_tile.dart';
import '../../auth/auth_service.dart';
import '../../channels/channel_ranking.dart';
import '../../channels/channel_service.dart';
import '../user_service.dart';
import 'language_bible_content.dart';

/// Sub-sections inside the Content & Feeds settings tab.
enum ContentSettingsSection {
  languages,
  channels,
  bible,
}

/// Content & feed preferences tab: languages, followed channels, primary Bible.
class SettingsContentTab extends StatefulWidget {
  final AuthService? authService;
  final UserPreferenceService? preferenceService;
  final ChannelService? channelService;
  final ContentSettingsSection section;
  final ValueChanged<ContentSettingsSection>? onSectionChanged;
  final bool showSectionSwitcher;
  final ValueChanged<bool>? onSavingChanged;

  const SettingsContentTab({
    super.key,
    this.authService,
    this.preferenceService,
    this.channelService,
    this.section = ContentSettingsSection.languages,
    this.onSectionChanged,
    this.showSectionSwitcher = true,
    this.onSavingChanged,
  });

  @override
  State<SettingsContentTab> createState() => _SettingsContentTabState();
}

class _SettingsContentTabState extends State<SettingsContentTab> {
  late final UserPreferenceService _preferenceService;
  late final ChannelService _channelService;
  late ContentSettingsSection _section;
  late UserPreference _currentPref;
  String _channelSearch = '';

  @override
  void initState() {
    super.initState();
    _section = widget.section;
    _preferenceService =
        widget.preferenceService ?? UserPreferenceService.instance;
    _channelService = widget.channelService ?? ChannelService();
    _currentPref = _preferenceService.preferences;
    _channelService.addListener(_onChannelsChanged);
    UserService().addListener(_onChannelsChanged);
    if (widget.channelService == null) {
      _channelService.fetchChannels();
    }
    _preferenceService.addListener(_onPrefChanged);
  }

  @override
  void didUpdateWidget(covariant SettingsContentTab oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.section != oldWidget.section && widget.section != _section) {
      _section = widget.section;
    }
  }

  @override
  void dispose() {
    _channelService.removeListener(_onChannelsChanged);
    UserService().removeListener(_onChannelsChanged);
    _preferenceService.removeListener(_onPrefChanged);
    super.dispose();
  }

  void _onChannelsChanged() {
    if (mounted) setState(() {});
  }

  void _onPrefChanged() {
    if (mounted) {
      setState(() {
        _currentPref = _preferenceService.preferences;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (widget.showSectionSwitcher)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
            child: SegmentedButton<ContentSettingsSection>(
              segments: const [
                ButtonSegment(
                  value: ContentSettingsSection.languages,
                  label: Text('Languages', overflow: TextOverflow.ellipsis),
                  icon: Icon(Icons.translate_rounded, size: 16),
                ),
                ButtonSegment(
                  value: ContentSettingsSection.channels,
                  label: Text('Channels', overflow: TextOverflow.ellipsis),
                  icon: Icon(Icons.subscriptions_outlined, size: 16),
                ),
                ButtonSegment(
                  value: ContentSettingsSection.bible,
                  label: Text('Bible', overflow: TextOverflow.ellipsis),
                  icon: Icon(Icons.menu_book_rounded, size: 16),
                ),
              ],
              selected: {_section},
              showSelectedIcon: false,
              onSelectionChanged: (selection) {
                final next = selection.first;
                setState(() => _section = next);
                widget.onSectionChanged?.call(next);
              },
            ),
          ),
        Expanded(
          child: switch (_section) {
            ContentSettingsSection.languages => LanguageBibleContent(
              preferenceService: _preferenceService, authService: widget.authService,
              onSavingChanged: widget.onSavingChanged, showBible: false,
            ),
            ContentSettingsSection.channels => _buildChannelsView(context),
            ContentSettingsSection.bible => LanguageBibleContent(
              preferenceService: _preferenceService, authService: widget.authService,
              onSavingChanged: widget.onSavingChanged, showBible: true,
            ),
          },
        ),
      ],
    );
  }

  Widget _buildChannelsView(BuildContext context) {
    final tokens = context.tokens;
    final channels = ChannelRanking.current(
      preferredLanguages: _preferenceService.hasSavedPreferences
          ? _currentPref.languages
          : const [],
    ).channels(_channelService.channels);
    final followedIds = _channelService.subscribedChannelIds;

    if (_channelService.isLoading && channels.isEmpty) {
      return const Center(
        child: Padding(
          padding: EdgeInsets.all(32),
          child: CircularProgressIndicator(),
        ),
      );
    }

    final query = _channelSearch.trim().toLowerCase();
    final filtered = query.isEmpty
        ? channels
        : channels.where((c) {
            return c.name.toLowerCase().contains(query) ||
                (c.description ?? '').toLowerCase().contains(query);
          }).toList();

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Followed Channels',
            style: TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.bold,
              color: context.primary,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            'Channels featured in your video and shorts feeds.',
            style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: TextField(
                  decoration: InputDecoration(
                    hintText: 'Search channels...',
                    prefixIcon: const Icon(Icons.search, size: 18),
                    isDense: true,
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                    filled: true,
                    fillColor: tokens.surfaceVariant,
                  ),
                  onChanged: (val) => setState(() => _channelSearch = val),
                ),
              ),
              const SizedBox(width: 6),
              TextButton(
                style: TextButton.styleFrom(
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  minimumSize: const Size(44, 36),
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                ),
                onPressed: channels.isEmpty
                    ? null
                    : () async {
                        final allIds = channels.map((c) => c.id).toSet();
                        await _channelService.saveChannelSelections(
                          Set<String>.from(followedIds),
                          allIds,
                        );
                      },
                child: const Text('All'),
              ),
              TextButton(
                style: TextButton.styleFrom(
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  minimumSize: const Size(44, 36),
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                ),
                onPressed: followedIds.isEmpty
                    ? null
                    : () async {
                        await _channelService.saveChannelSelections(
                          Set<String>.from(followedIds),
                          const <String>{},
                        );
                      },
                child: const Text('Clear'),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Expanded(
            child: filtered.isEmpty
                ? Center(
                    child: Text(
                      'No channels found',
                      style: TextStyle(
                        fontSize: 13,
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                  )
                : ListView.separated(
                    padding: EdgeInsets.only(
                      bottom: MediaQuery.paddingOf(context).bottom + 24,
                    ),
                    itemCount: filtered.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 8),
                    itemBuilder: (context, index) {
                      final ch = filtered[index];
                      final isFollowed = followedIds.contains(ch.id);

                      return ChannelFollowTile(
                        channelId: ch.id,
                        title: ch.name,
                        avatarUrl: ch.avatarUrl,
                        subscriberCount: ch.subscriberCount,
                        videoCount: ch.videoCount,
                        isFollowed: isFollowed,
                        badge: ch.hasShorts
                            ? Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 5,
                                  vertical: 2,
                                ),
                                decoration: BoxDecoration(
                                  color: Theme.of(context)
                                      .colorScheme
                                      .error
                                      .withValues(alpha: 0.15),
                                  borderRadius: BorderRadius.circular(4),
                                ),
                                child: ScreenClass.of(context).isCompact
                                    ? Icon(
                                        Icons.bolt_rounded,
                                        size: 12,
                                        color: Theme.of(context)
                                            .colorScheme
                                            .error,
                                        semanticLabel: 'Shorts',
                                      )
                                    : Text(
                                        'SHORTS',
                                        style: TextStyle(
                                          color: Theme.of(context)
                                              .colorScheme
                                              .error,
                                          fontSize: 10,
                                          fontWeight: FontWeight.bold,
                                        ),
                                      ),
                              )
                            : null,
                        onToggleFollow: () =>
                            _channelService.toggleFollow(ch.id),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }

}
