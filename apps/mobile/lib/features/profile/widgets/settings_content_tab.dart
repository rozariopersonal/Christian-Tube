import 'package:flutter/material.dart';

import '../../../core/layout/adaptivity.dart';
import '../../../core/models/user_preference.dart';
import '../../../core/services/user_preference_service.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/bible_version_native_names.dart';
import '../../../shared/ui/channel_follow_tile.dart';
import '../../../shared/ui/channel_selection_indicator.dart';
import '../../../shared/ui/language_meta.dart';
import '../../auth/auth_service.dart';
import '../../channels/channel_ranking.dart';
import '../../channels/channel_service.dart';
import '../../engines/scripture/services/bible_download_manager.dart';
import '../user_service.dart';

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
  String _languageSearch = '';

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

  Future<void> _updatePreferences(UserPreference updated) async {
    setState(() {
      _currentPref = updated;
    });
    widget.onSavingChanged?.call(true);

    final auth = widget.authService;
    await _preferenceService.savePreferences(
      updated,
      auth: auth,
      syncWithBackend: auth?.isAuthenticated ?? false,
    );

    if (mounted) {
      widget.onSavingChanged?.call(false);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Preferences saved & synchronized!'),
          duration: Duration(seconds: 1),
        ),
      );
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
            ContentSettingsSection.languages => _buildLanguagesView(context),
            ContentSettingsSection.channels => _buildChannelsView(context),
            ContentSettingsSection.bible => _buildBibleView(context),
          },
        ),
      ],
    );
  }

  Widget _buildLanguagesView(BuildContext context) {
    final tokens = context.tokens;
    final allLanguages = LanguageMeta.supportedLanguages.values
        .where((l) => l.code.toLowerCase() != 'all')
        .toList();

    final query = _languageSearch.trim().toLowerCase();
    final filtered = query.isEmpty
        ? allLanguages
        : allLanguages.where((l) {
            return l.englishName.toLowerCase().contains(query) ||
                l.nativeName.toLowerCase().contains(query) ||
                l.code.toLowerCase().contains(query);
          }).toList();

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Library & Audio Languages',
            style: TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.bold,
              color: context.primary,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            'Filter books, sermons, articles, and songs by your selected languages.',
            style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
          ),
          const SizedBox(height: 12),
          TextField(
            decoration: InputDecoration(
              hintText: 'Search languages...',
              prefixIcon: const Icon(Icons.search, size: 18),
              isDense: true,
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
              filled: true,
              fillColor: tokens.surfaceVariant,
            ),
            onChanged: (val) => setState(() => _languageSearch = val),
          ),
          const SizedBox(height: 10),
          Expanded(
            child: ListView.separated(
              padding: EdgeInsets.only(
                bottom: MediaQuery.paddingOf(context).bottom + 24,
              ),
              itemCount: filtered.length,
              separatorBuilder: (_, __) => const SizedBox(height: 6),
              itemBuilder: (context, index) {
                final lang = filtered[index];
                final isSelected = _currentPref.languages.contains(lang.code);

                return Material(
                  color: isSelected
                      ? context.primary.withValues(alpha: 0.1)
                      : tokens.surface,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                    side: BorderSide(
                      color: isSelected ? context.primary : tokens.surfaceBorder,
                      width: isSelected ? 1.5 : 1.0,
                    ),
                  ),
                  child: MergeSemantics(
                    child: Semantics(
                      checked: isSelected,
                      child: ListTile(
                        trailing: ChannelSelectionIndicator(selected: isSelected),
                        dense: true,
                        title: Text(
                          lang.englishName,
                          style: TextStyle(
                            fontWeight:
                                isSelected ? FontWeight.bold : FontWeight.normal,
                          ),
                        ),
                        subtitle: lang.nativeName.isNotEmpty &&
                                lang.nativeName != lang.englishName
                            ? Text(
                                lang.nativeName,
                                style: TextStyle(
                                  fontSize: 13,
                                  color: tokens.onSurfaceMuted,
                                ),
                              )
                            : null,
                        onTap: () {
                          final newLangs = List<String>.from(_currentPref.languages);
                          if (!isSelected) {
                            if (!newLangs.contains(lang.code)) {
                              newLangs.add(lang.code);
                            }
                          } else {
                            if (newLangs.length > 1) {
                              newLangs.remove(lang.code);
                            } else {
                              ScaffoldMessenger.of(context).showSnackBar(
                                const SnackBar(
                                  content: Text('At least one language is required'),
                                ),
                              );
                              return;
                            }
                          }
                          _updatePreferences(
                            _currentPref.copyWith(languages: newLangs),
                          );
                        },
                      ),
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      ),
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

  Widget _buildBibleView(BuildContext context) {
    final tokens = context.tokens;
    final selectedLanguages =
        _currentPref.languages.map((code) => code.toLowerCase()).toSet();

    final candidateBibles = BibleDownloadManager.catalog.where((b) {
      return selectedLanguages.contains(b.languageCode.toLowerCase());
    }).toList();

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Primary Bible Version',
            style: TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.bold,
              color: context.primary,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            'Choose your default Bible translation for reading and study.',
            style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
          ),
          const SizedBox(height: 12),
          Expanded(
            child: candidateBibles.isEmpty
                ? Center(
                    child: Text(
                      'No Bible versions found for your selected languages.',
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
                    itemCount: candidateBibles.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 6),
                    itemBuilder: (context, index) {
                      final b = candidateBibles[index];
                      final isPrimary =
                          _currentPref.primaryBibleVersionId.toUpperCase() ==
                              b.id.toUpperCase();

                      final nativeScript =
                          BibleVersionNativeNames.getNativeScript(
                        b.id,
                        language: b.language,
                        languageCode: b.languageCode,
                      );

                      return Material(
                        color: isPrimary
                            ? context.primary.withValues(alpha: 0.1)
                            : tokens.surface,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                          side: BorderSide(
                            color: isPrimary
                                ? context.primary
                                : tokens.surfaceBorder,
                            width: isPrimary ? 1.5 : 1.0,
                          ),
                        ),
                        child: ListTile(
                          dense: true,
                          onTap: () {
                            if (!isPrimary) {
                              _updatePreferences(
                                _currentPref.copyWith(
                                  primaryBibleVersionId: b.id,
                                ),
                              );
                            }
                          },
                          title: Row(
                            children: [
                              Text(
                                b.id,
                                style: const TextStyle(
                                  fontWeight: FontWeight.bold,
                                  fontSize: 13,
                                ),
                              ),
                              const SizedBox(width: 8),
                              Flexible(
                                child: Text(
                                  b.name,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(fontSize: 13),
                                ),
                              ),
                            ],
                          ),
                          subtitle: nativeScript.isNotEmpty &&
                                  nativeScript != b.name
                              ? Text(
                                  '$nativeScript • ${b.language}',
                                  style: TextStyle(
                                    fontSize: 13,
                                    color: tokens.onSurfaceMuted,
                                  ),
                                )
                              : Text(
                                  b.language,
                                  style: TextStyle(
                                    fontSize: 13,
                                    color: tokens.onSurfaceMuted,
                                  ),
                                ),
                          trailing: isPrimary
                              ? Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 8,
                                    vertical: 3,
                                  ),
                                  decoration: BoxDecoration(
                                    color: context.primary,
                                    borderRadius: BorderRadius.circular(10),
                                  ),
                                  child: Text(
                                    'PRIMARY',
                                    style: TextStyle(
                                      color: Theme.of(context)
                                          .colorScheme
                                          .onPrimary,
                                      fontSize: 10,
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                )
                              : Icon(
                                  Icons.radio_button_unchecked,
                                  size: 20,
                                  color: tokens.onSurfaceMuted,
                                ),
                        ),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}
