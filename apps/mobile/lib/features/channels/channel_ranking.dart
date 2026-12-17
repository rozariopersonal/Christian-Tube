import 'package:flutter/foundation.dart';

import '../../core/models/channel.dart';
import '../../core/models/video.dart';
import '../../core/services/user_preference_service.dart';
import '../../shared/ui/language_meta.dart';
import '../profile/user_service.dart';

/// Presentation-only ranking using existing personal watch history.
/// The first 100 entries are the same bounded history maintained by UserService.
class ChannelRanking {
  static Listenable get changes =>
      Listenable.merge([UserService(), UserPreferenceService.instance]);

  final Map<String, int> _frequency = {};
  final Set<String> _preferredLanguages;

  ChannelRanking({
    required Iterable<Video> history,
    required Iterable<String> preferredLanguages,
  }) : _preferredLanguages = preferredLanguages
           .map(_languageKey)
           .where((key) => key.isNotEmpty && key != 'all')
           .toSet() {
    // All means there is no language priority, even in a mixed legacy value.
    if (preferredLanguages.any((value) => _languageKey(value) == 'all')) {
      _preferredLanguages.clear();
    }
    final seen = <String>{};
    for (final video in history.take(100)) {
      if (video.id.isEmpty || video.channelId.isEmpty || !seen.add(video.id)) {
        continue;
      }
      _frequency.update(
        video.channelId,
        (count) => count + 1,
        ifAbsent: () => 1,
      );
    }
  }

  factory ChannelRanking.current({Iterable<String>? preferredLanguages}) {
    final service = UserPreferenceService.instance;
    return ChannelRanking(
      history: UserService().history,
      preferredLanguages: preferredLanguages ??
          (service.hasSavedPreferences
              ? service.preferences.languages
              : const []),
    );
  }

  static String _languageKey(String raw) {
    final canonical = LanguageMeta.canonicalCode(raw.trim());
    return canonical.replaceAll('_', '-').split('-').first;
  }

  List<Channel> channels(Iterable<Channel> source) => sort(
    source,
    channelId: (c) => c.id,
    title: (c) => c.title,
    language: (c) => c.language,
  );

  List<T> sort<T>(
    Iterable<T> source, {
    required String Function(T) channelId,
    required String Function(T) title,
    required String? Function(T) language,
    String Function(T)? stableId,
  }) {
    final entries = source
        .map(
          (item) => (
            item: item,
            count: _frequency[channelId(item)] ?? 0,
            preferred: _preferredLanguages.contains(
              _languageKey(language(item) ?? ''),
            ),
            title: title(item).trim().toLowerCase(),
            id: (stableId ?? channelId)(item),
          ),
        )
        .toList();
    entries.sort((a, b) {
      final usage = b.count.compareTo(a.count);
      if (usage != 0) return usage;
      if (a.preferred != b.preferred) return a.preferred ? -1 : 1;
      final alphabetical = a.title.compareTo(b.title);
      return alphabetical != 0 ? alphabetical : a.id.compareTo(b.id);
    });
    return entries.map((entry) => entry.item).toList(growable: false);
  }
}
