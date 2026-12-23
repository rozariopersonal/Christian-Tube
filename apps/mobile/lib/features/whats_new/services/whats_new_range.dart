import '../../../core/utils/app_version.dart';
import '../models/whats_new_models.dart';

/// Collects only highlights introduced after the last version the user saw.
WhatsNewRelease? whatsNewRange(
  List<WhatsNewRelease> releases, {
  required String previousVersion,
  required String currentVersion,
}) {
  final previous = AppVersion.parse(previousVersion);
  final current = AppVersion.parse(currentVersion);
  if (previous == null || current == null || previous.compareTo(current) >= 0) {
    return null;
  }
  final matching = <({AppVersion version, WhatsNewRelease release})>[];
  for (final release in releases) {
    final version = AppVersion.parse(release.version);
    if (version != null &&
        release.showOnUpdate &&
        version.compareTo(previous) > 0 &&
        version.compareTo(current) <= 0) {
      matching.add((version: version, release: release));
    }
  }
  matching.sort((a, b) => b.version.compareTo(a.version));
  final ids = <String>{};
  final items = <WhatsNewItem>[];
  for (final entry in matching) {
    for (final item in entry.release.items) {
      if (item.id.isNotEmpty && ids.add(item.id.toLowerCase())) items.add(item);
    }
  }
  if (items.isEmpty) return null;
  items.sort((a, b) => a.badge.priority.compareTo(b.badge.priority));
  return WhatsNewRelease(
    version: currentVersion,
    previousVersion: previousVersion,
    showOnUpdate: true,
    items: List.unmodifiable(items),
  );
}
