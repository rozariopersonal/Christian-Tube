import 'package:flutter/widgets.dart';

import '../models/tour_models.dart';

/// Concrete widget key slots registered by screens for tour spotlight anchoring.
enum TourKeySlot {
  navBottomBar,
  navRail,
  feedSearchBtn,
  feedHelpBtn,
  feedSyncAvatar,
  railSyncAvatar,
  feedOverflowMenu,
  bibleVersionPill,
  bibleVerseArea,
  bibleAppearanceBtn,
  bibleMoreMenu,
}

/// Resolved layout bounds and winning slot for a [TourTargetId].
@immutable
class ResolvedTourTarget {
  final Rect rect;
  final TourKeySlot slot;

  const ResolvedTourTarget({
    required this.rect,
    required this.slot,
  });

  bool get isRail => slot == TourKeySlot.navRail;

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) return true;
    return other is ResolvedTourTarget &&
        other.rect == rect &&
        other.slot == slot;
  }

  @override
  int get hashCode => Object.hash(rect, slot);
}

/// Singleton registry mapping [TourKeySlot]s to cached [GlobalKey]s and
/// resolving logical [TourTargetId]s through responsive fallback chains.
class TourTargetRegistry {
  TourTargetRegistry._();

  static final TourTargetRegistry instance = TourTargetRegistry._();

  static const Map<TourTargetId, List<TourKeySlot>> _fallbackChains =
      <TourTargetId, List<TourKeySlot>>{
    TourTargetId.navShell: <TourKeySlot>[
      TourKeySlot.navBottomBar,
      TourKeySlot.navRail,
    ],
    TourTargetId.globalSearch: <TourKeySlot>[
      TourKeySlot.feedSearchBtn,
      TourKeySlot.feedOverflowMenu,
    ],
    TourTargetId.profileSync: <TourKeySlot>[
      TourKeySlot.feedSyncAvatar,
      TourKeySlot.railSyncAvatar,
      TourKeySlot.feedOverflowMenu,
    ],
    TourTargetId.helpButton: <TourKeySlot>[
      TourKeySlot.feedHelpBtn,
      TourKeySlot.feedOverflowMenu,
    ],
    TourTargetId.bibleVersionPicker: <TourKeySlot>[
      TourKeySlot.bibleVersionPill,
    ],
    TourTargetId.bibleVerseArea: <TourKeySlot>[
      TourKeySlot.bibleVerseArea,
    ],
    TourTargetId.bibleAppearance: <TourKeySlot>[
      TourKeySlot.bibleAppearanceBtn,
      TourKeySlot.bibleMoreMenu,
    ],
  };

  final Map<TourKeySlot, GlobalKey> _keys = <TourKeySlot, GlobalKey>{};

  /// Lazily creates and caches a [GlobalKey] for [slot].
  GlobalKey keyFor(TourKeySlot slot) {
    return _keys.putIfAbsent(
      slot,
      () => GlobalKey(debugLabel: 'tour_${slot.name}'),
    );
  }

  /// Resolves the first mounted, non-zero-sized [RenderBox] in the fallback
  /// chain for [targetId], returning its [Rect] in [relativeTo] coordinates
  /// (or global coordinates if [relativeTo] is null).
  ResolvedTourTarget? resolve(
    TourTargetId targetId, {
    RenderBox? relativeTo,
  }) {
    final slots = _fallbackChains[targetId];
    if (slots == null) return null;

    final ancestor =
        (relativeTo != null && relativeTo.attached) ? relativeTo : null;

    for (final slot in slots) {
      final key = _keys[slot];
      if (key == null) continue;
      final renderObject = key.currentContext?.findRenderObject();
      if (renderObject is! RenderBox) continue;
      if (!renderObject.attached || !renderObject.hasSize) continue;
      final size = renderObject.size;
      if (size.width <= 0 || size.height <= 0) continue;

      final offset = renderObject.localToGlobal(
        Offset.zero,
        ancestor: ancestor,
      );
      return ResolvedTourTarget(
        rect: offset & size,
        slot: slot,
      );
    }

    return null;
  }

  @visibleForTesting
  void reset() {
    _keys.clear();
  }
}
