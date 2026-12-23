/// Compares the version tags used by the app, ignoring build metadata.
class AppVersion implements Comparable<AppVersion> {
  final List<int> core;
  final List<String> prerelease;

  const AppVersion._(this.core, this.prerelease);

  static AppVersion? parse(String? raw) {
    if (raw == null) return null;
    final match = RegExp(
      r'^v?(\d+)\.(\d+)\.(\d+)(?:-([a-z0-9.-]+))?(?:\+[a-z0-9.-]+)?$',
      caseSensitive: false,
    ).firstMatch(raw.trim());
    if (match == null) return null;
    final core = [for (var i = 1; i <= 3; i++) int.tryParse(match[i]!)];
    final pre = match[4]?.toLowerCase().split(RegExp(r'[.-]')) ?? <String>[];
    if (core.any((part) => part == null) || pre.any((part) => part.isEmpty)) {
      return null;
    }
    return AppVersion._(core.cast<int>(), pre);
  }

  @override
  int compareTo(AppVersion other) {
    for (var i = 0; i < 3; i++) {
      final result = core[i].compareTo(other.core[i]);
      if (result != 0) return result.sign;
    }
    if (prerelease.isEmpty || other.prerelease.isEmpty) {
      if (prerelease.isEmpty == other.prerelease.isEmpty) return 0;
      return prerelease.isEmpty ? 1 : -1;
    }
    for (var i = 0; i < prerelease.length && i < other.prerelease.length; i++) {
      final a = prerelease[i];
      final b = other.prerelease[i];
      final numeric = RegExp(r'^\d+$');
      final an = numeric.hasMatch(a) ? BigInt.tryParse(a) : null;
      final bn = numeric.hasMatch(b) ? BigInt.tryParse(b) : null;
      final result = an != null && bn != null
          ? an.compareTo(bn)
          : an != null
              ? -1
              : bn != null
                  ? 1
                  : a.compareTo(b);
      if (result != 0) return result.sign;
    }
    return prerelease.length.compareTo(other.prerelease.length);
  }
}
