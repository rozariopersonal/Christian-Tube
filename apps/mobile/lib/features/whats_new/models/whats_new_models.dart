/// Action deep-link for a What's New feature item.
class WhatsNewAction {
  final String label;
  final String route;

  const WhatsNewAction({
    required this.label,
    required this.route,
  });

  factory WhatsNewAction.fromJson(Map<String, dynamic> json) {
    return WhatsNewAction(
      label: (json['label'] as String? ?? '').trim(),
      route: (json['route'] as String? ?? '').trim(),
    );
  }
}

/// Badge/category type for a What's New item, ordered by priority.
enum WhatsNewBadge {
  newFeature,
  criticalFix,
  fix,
  improved;

  static WhatsNewBadge parse(String raw) {
    switch (raw.trim().toLowerCase()) {
      case 'new':
        return WhatsNewBadge.newFeature;
      case 'critical_fix':
        return WhatsNewBadge.criticalFix;
      case 'fix':
        return WhatsNewBadge.fix;
      default:
        return WhatsNewBadge.improved;
    }
  }

  String get label {
    switch (this) {
      case WhatsNewBadge.newFeature:
        return 'New';
      case WhatsNewBadge.criticalFix:
      case WhatsNewBadge.fix:
        return 'Resolved';
      case WhatsNewBadge.improved:
        return 'Improved';
    }
  }

  int get priority {
    switch (this) {
      case WhatsNewBadge.newFeature:
        return 0;
      case WhatsNewBadge.criticalFix:
        return 1;
      case WhatsNewBadge.fix:
        return 2;
      case WhatsNewBadge.improved:
        return 3;
    }
  }
}

/// Single feature highlight shown on the post-update What's New screen.
class WhatsNewItem {
  final String id;
  final WhatsNewBadge badge;
  final bool important;
  final String title;
  final String summary;
  final String detail;
  final WhatsNewAction? action;

  const WhatsNewItem({
    required this.id,
    required this.badge,
    this.important = false,
    required this.title,
    required this.summary,
    required this.detail,
    this.action,
  });

  factory WhatsNewItem.fromJson(Map<String, dynamic> json) {
    final actionJson = json['action'];
    return WhatsNewItem(
      id: (json['id'] as String? ?? '').trim(),
      badge: WhatsNewBadge.parse(json['badge'] as String? ?? 'improved'),
      important: json['important'] as bool? ?? false,
      title: (json['title'] as String? ?? '').trim(),
      summary: (json['summary'] as String? ?? '').trim(),
      detail: (json['detail'] as String? ?? '').trim(),
      action: actionJson is Map<String, dynamic>
          ? WhatsNewAction.fromJson(actionJson)
          : null,
    );
  }
}

/// Release payload for a single app version in `whats_new.json`.
class WhatsNewRelease {
  final String version;
  final String? previousVersion;
  final bool showOnUpdate;
  final List<WhatsNewItem> items;

  const WhatsNewRelease({
    required this.version,
    this.previousVersion,
    required this.showOnUpdate,
    required this.items,
  });

  factory WhatsNewRelease.fromJson(Map<String, dynamic> json) {
    final rawItems = json['items'] as List<dynamic>? ?? const [];
    final items = rawItems
        .whereType<Map<String, dynamic>>()
        .map(WhatsNewItem.fromJson)
        .toList()
      ..sort((a, b) => a.badge.priority.compareTo(b.badge.priority));

    return WhatsNewRelease(
      version: (json['version'] as String? ?? '').trim(),
      showOnUpdate: json['showOnUpdate'] as bool? ?? false,
      items: List.unmodifiable(items),
    );
  }
}
