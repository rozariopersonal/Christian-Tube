import 'package:flutter/foundation.dart';

@immutable
class UserPreference {
  static const String audioNavKeepPlaying = 'keepPlaying';
  static const String audioNavPause = 'pause';

  final List<String> languages;
  final String primaryBibleVersionId;
  final String themeMode;
  final String accentColor;
  final String defaultPage;
  final bool lockScreenWordFeedEnabled;
  final int lockScreenRefreshIntervalMinutes;
  final bool hasCompletedOnboarding;

  /// `'keepPlaying'` | `'pause'` when navigating across audio/app surfaces.
  final String audioNavigationPlayback;

  /// Preferred audio playback rate (e.g. `0.75`..`2.5`, default `1.0`).
  final double audioPlaybackSpeed;

  /// Monotonic epoch-ms watermark before which audio listening history is cleared.
  final int? audioHistoryClearBefore;

  /// Whether backgrounding a video hands off playback to the audio engine.
  final bool videoBackgroundAudioHandoff;

  const UserPreference({
    this.languages = const ['en'],
    this.primaryBibleVersionId = 'NASB',
    this.themeMode = 'system',
    this.accentColor = 'blue',
    this.defaultPage = 'feed',
    this.lockScreenWordFeedEnabled = false,
    this.lockScreenRefreshIntervalMinutes = 60,
    this.hasCompletedOnboarding = false,
    this.audioNavigationPlayback = audioNavKeepPlaying,
    this.audioPlaybackSpeed = 1.0,
    this.audioHistoryClearBefore,
    this.videoBackgroundAudioHandoff = true,
  });

  factory UserPreference.defaults() => const UserPreference();

  static String _normalizeAudioNavigationPlayback(dynamic raw) {
    final value = raw?.toString().trim();
    if (value == audioNavPause) return audioNavPause;
    return audioNavKeepPlaying;
  }

  static double _normalizeAudioPlaybackSpeed(dynamic raw) {
    if (raw is num && raw.isFinite) {
      return raw.toDouble().clamp(0.5, 3.0);
    }
    return 1.0;
  }

  factory UserPreference.fromJson(Map<String, dynamic> json) {
    List<String> parseStringList(dynamic value,
        [List<String> fallback = const []]) {
      if (value is List) {
        return value
            .map((e) => e.toString().trim())
            .where((e) => e.isNotEmpty)
            .toList();
      }
      return fallback;
    }

    final rawClearBefore = (json['audioHistoryClearBefore'] as num?)?.toInt();

    return UserPreference(
      languages: parseStringList(json['languages'], const ['en']),
      primaryBibleVersionId:
          (json['primaryBibleVersionId'] as String?)?.trim().isNotEmpty == true
              ? (json['primaryBibleVersionId'] as String).trim()
              : 'NASB',
      themeMode: (json['themeMode'] as String?) ?? 'system',
      accentColor: (json['accentColor'] as String?) ?? 'blue',
      defaultPage: (json['defaultPage'] as String?)?.trim().isNotEmpty == true
          ? (json['defaultPage'] as String).trim()
          : 'feed',
      lockScreenWordFeedEnabled: json['lockScreenWordFeedEnabled'] == true,
      lockScreenRefreshIntervalMinutes:
          (json['lockScreenRefreshIntervalMinutes'] as num?)?.toInt() ?? 60,
      hasCompletedOnboarding: json['hasCompletedOnboarding'] == true,
      audioNavigationPlayback:
          _normalizeAudioNavigationPlayback(json['audioNavigationPlayback']),
      audioPlaybackSpeed:
          _normalizeAudioPlaybackSpeed(json['audioPlaybackSpeed']),
      audioHistoryClearBefore:
          (rawClearBefore != null && rawClearBefore > 0) ? rawClearBefore : null,
      videoBackgroundAudioHandoff: json['videoBackgroundAudioHandoff'] is bool
          ? json['videoBackgroundAudioHandoff'] as bool
          : true,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'languages': languages,
      'primaryBibleVersionId': primaryBibleVersionId,
      'themeMode': themeMode,
      'accentColor': accentColor,
      'defaultPage': defaultPage,
      'lockScreenWordFeedEnabled': lockScreenWordFeedEnabled,
      'lockScreenRefreshIntervalMinutes': lockScreenRefreshIntervalMinutes,
      'hasCompletedOnboarding': hasCompletedOnboarding,
      'audioNavigationPlayback': audioNavigationPlayback,
      'audioPlaybackSpeed': audioPlaybackSpeed,
      if (audioHistoryClearBefore != null)
        'audioHistoryClearBefore': audioHistoryClearBefore,
      'videoBackgroundAudioHandoff': videoBackgroundAudioHandoff,
    };
  }

  UserPreference copyWith({
    List<String>? languages,
    String? primaryBibleVersionId,
    String? themeMode,
    String? accentColor,
    String? defaultPage,
    bool? lockScreenWordFeedEnabled,
    int? lockScreenRefreshIntervalMinutes,
    bool? hasCompletedOnboarding,
    String? audioNavigationPlayback,
    double? audioPlaybackSpeed,
    int? audioHistoryClearBefore,
    bool clearAudioHistoryClearBefore = false,
    bool? videoBackgroundAudioHandoff,
  }) {
    return UserPreference(
      languages: languages ?? this.languages,
      primaryBibleVersionId:
          primaryBibleVersionId ?? this.primaryBibleVersionId,
      themeMode: themeMode ?? this.themeMode,
      accentColor: accentColor ?? this.accentColor,
      defaultPage: defaultPage ?? this.defaultPage,
      lockScreenWordFeedEnabled:
          lockScreenWordFeedEnabled ?? this.lockScreenWordFeedEnabled,
      lockScreenRefreshIntervalMinutes: lockScreenRefreshIntervalMinutes ??
          this.lockScreenRefreshIntervalMinutes,
      hasCompletedOnboarding:
          hasCompletedOnboarding ?? this.hasCompletedOnboarding,
      audioNavigationPlayback: audioNavigationPlayback != null
          ? _normalizeAudioNavigationPlayback(audioNavigationPlayback)
          : this.audioNavigationPlayback,
      audioPlaybackSpeed: audioPlaybackSpeed != null
          ? _normalizeAudioPlaybackSpeed(audioPlaybackSpeed)
          : this.audioPlaybackSpeed,
      audioHistoryClearBefore: clearAudioHistoryClearBefore
          ? null
          : (audioHistoryClearBefore ?? this.audioHistoryClearBefore),
      videoBackgroundAudioHandoff:
          videoBackgroundAudioHandoff ?? this.videoBackgroundAudioHandoff,
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is UserPreference &&
          runtimeType == other.runtimeType &&
          listEquals(languages, other.languages) &&
          primaryBibleVersionId == other.primaryBibleVersionId &&
          themeMode == other.themeMode &&
          accentColor == other.accentColor &&
          defaultPage == other.defaultPage &&
          lockScreenWordFeedEnabled == other.lockScreenWordFeedEnabled &&
          lockScreenRefreshIntervalMinutes ==
              other.lockScreenRefreshIntervalMinutes &&
          hasCompletedOnboarding == other.hasCompletedOnboarding &&
          audioNavigationPlayback == other.audioNavigationPlayback &&
          audioPlaybackSpeed == other.audioPlaybackSpeed &&
          audioHistoryClearBefore == other.audioHistoryClearBefore &&
          videoBackgroundAudioHandoff == other.videoBackgroundAudioHandoff;

  @override
  int get hashCode => Object.hash(
        Object.hashAll(languages),
        primaryBibleVersionId,
        themeMode,
        accentColor,
        defaultPage,
        lockScreenWordFeedEnabled,
        lockScreenRefreshIntervalMinutes,
        hasCompletedOnboarding,
        audioNavigationPlayback,
        audioPlaybackSpeed,
        audioHistoryClearBefore,
        videoBackgroundAudioHandoff,
      );
}
