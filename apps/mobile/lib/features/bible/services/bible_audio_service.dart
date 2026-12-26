import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import '../../../core/config/app_config.dart';
import '../../audio/models/audio_track.dart';
import '../models/book_abbreviation.dart';

/// Chapter audio metadata fetched from Bible Brain (via backend proxy) or
/// HelloAO (`https://bible.helloao.org`).
class BibleChapterAudio {
  final String versionId;
  final String providerId;
  final int bookNumber;
  final int chapter;
  final Map<String, String> audioLinks;
  final Map<String, String> timingLinks;
  final DateTime? expiresAt;

  const BibleChapterAudio({
    required this.versionId,
    required this.providerId,
    required this.bookNumber,
    required this.chapter,
    required this.audioLinks,
    this.timingLinks = const {},
    this.expiresAt,
  });

  bool get hasAudio => audioLinks.isNotEmpty;

  bool get isExpired =>
      expiresAt != null && DateTime.now().isAfter(expiresAt!);

  List<String> get narrators => audioLinks.keys.toList(growable: false);
}

/// Typed exception for Bible audio metadata fetch failures.
class BibleAudioFetchException implements Exception {
  final String message;
  const BibleAudioFetchException(this.message);

  @override
  String toString() => message;
}

/// Fetches and caches chapter audio URLs and verse-level timings from:
/// 1. Backend Bible Brain proxy (`/api/bible/audio/...`) when configured (gives
///    all Bible Brain languages/versions + verse-level highlight timings).
/// 2. HelloAO (`https://bible.helloao.org`) directly for exact-match open Bibles.
class BibleAudioService {
  static final BibleAudioService instance = BibleAudioService();

  static const String _helloAoBaseUrl = 'https://bible.helloao.org/api';
  static const String bibleAudioSeriesPrefix = 'bible_audio:';
  static const Duration _timeout = Duration(seconds: 6);
  static const Duration _bibleBrainChapterTtl = Duration(minutes: 4);

  /// Strict exact mapping from local catalog version IDs to HelloAO IDs.
  static const Map<String, String> helloAoTranslationIds = {
    'BSB': 'BSB',
    'KJV': 'eng_kjv',
    'TAM_IRV': 'tam_irv',
    'VIETNAMESE': 'vie_1934',
    'HIN_IRV': 'HINIRV',
    'MAL1910': 'mal_fbf',
    'KOREAN': 'kor_old',
    'JAPKOUGO': 'jpn_kou',
    'CUT': 'cmn_cuv',
    'RIVEDUTA': 'ita_riv',
    'KAROLI': 'hun_wp',
    'BKR': 'ces_bkr',
  };

  final http.Client _client;
  final String Function()? _apiBaseUrlProvider;
  final Map<String, BibleChapterAudio> _chapterCache = {};
  final Map<String, List<double>> _timingsCache = {};
  final Set<String> _backendSupportedIds = {};
  bool _backendStatusLoaded = false;
  Future<void>? _backendStatusInFlight;

  BibleAudioService({
    http.Client? client,
    String Function()? apiBaseUrlProvider,
  })  : _client = client ?? http.Client(),
        _apiBaseUrlProvider = apiBaseUrlProvider;

  String get _apiBaseUrl =>
      _apiBaseUrlProvider?.call() ?? AppConfig.apiBaseUrl;

  /// Returns the HelloAO translation ID for [versionId], or `null` if that
  /// exact translation is not mapped on HelloAO.
  static String? helloAoIdForVersion(String? versionId) {
    if (versionId == null || versionId.trim().isEmpty) return null;
    return helloAoTranslationIds[versionId.trim().toUpperCase()];
  }

  /// Whether [versionId] supports HelloAO or backend-proxied Bible Brain audio.
  bool isSupported(String? versionId) {
    if (versionId == null || versionId.trim().isEmpty) return false;
    final normalized = versionId.trim().toUpperCase();
    return helloAoTranslationIds.containsKey(normalized) ||
        _backendSupportedIds.contains(normalized);
  }

  /// Static check for HelloAO-only support (preserved for existing callers/tests).
  static bool isVersionSupported(String? versionId) =>
      helloAoIdForVersion(versionId) != null;

  /// Whether [track] is a Bible audio chapter track created by this service.
  static bool isBibleAudioTrack(AudioTrack? track) =>
      track != null && track.seriesId.startsWith(bibleAudioSeriesPrefix);

  /// Formats a raw narrator/style key for UI display.
  static String formatNarratorName(String key) {
    if (key.isEmpty) return 'Narrator';
    switch (key.toLowerCase()) {
      case 'wordproject':
        return 'WordProject';
      case 'wordproject_mandarin':
        return 'Mandarin';
      case 'wordproject_cantonese':
        return 'Cantonese';
      case 'dramatized':
        return 'Dramatized';
      case 'standard':
        return 'Standard';
      default:
        return key[0].toUpperCase() + key.substring(1);
    }
  }

  /// Fetches backend Bible Brain audio availability once per session (non-fatal).
  Future<bool> refreshBackendSupportedVersions({bool force = false}) async {
    if (_backendStatusLoaded && !force) return _backendSupportedIds.isNotEmpty;
    if (_backendStatusInFlight != null) {
      await _backendStatusInFlight;
      return _backendSupportedIds.isNotEmpty;
    }

    final base = _apiBaseUrl;
    if (base.isEmpty) {
      _backendStatusLoaded = true;
      return false;
    }

    final completer = Completer<void>();
    _backendStatusInFlight = completer.future;
    try {
      final uri = Uri.parse('$base/bible/audio/status');
      final response = await _client.get(uri).timeout(const Duration(seconds: 4));
      if (response.statusCode >= 200 && response.statusCode < 300) {
        final decoded = jsonDecode(response.body);
        if (decoded is Map && decoded['bibleBrainConfigured'] == true) {
          final rawIds = decoded['supportedVersionIds'];
          if (rawIds is List) {
            _backendSupportedIds
              ..clear()
              ..addAll(rawIds.map((e) => e.toString().trim().toUpperCase()));
          }
        }
      }
      _backendStatusLoaded = true;
    } catch (_) {
      // Non-fatal: HelloAO versions continue working offline from backend.
      _backendStatusLoaded = true;
    } finally {
      _backendStatusInFlight = null;
      if (!completer.isCompleted) completer.complete();
    }
    return _backendSupportedIds.isNotEmpty;
  }

  @visibleForTesting
  void setBackendSupportedVersionsForTesting(Iterable<String> versionIds) {
    _backendSupportedIds
      ..clear()
      ..addAll(versionIds.map((e) => e.trim().toUpperCase()));
    _backendStatusLoaded = true;
  }

  /// Parses an optional HelloAO or normalized timing payload into a list of
  /// 0-indexed verse start times in seconds (index 0 = verse 1).
  static List<double>? parseVerseTimings(dynamic decoded) {
    List<dynamic>? rawList;
    if (decoded is List) {
      rawList = decoded;
    } else if (decoded is Map) {
      final candidate = decoded['verses'] ?? decoded['timings'];
      if (candidate is List) {
        rawList = candidate;
      }
    }
    if (rawList == null || rawList.isEmpty) return null;

    final result = <double>[];
    for (final item in rawList) {
      if (item is num) {
        result.add(item.toDouble());
      } else if (item is Map && item['start'] is num) {
        result.add((item['start'] as num).toDouble());
      }
    }
    return result.isEmpty ? null : result;
  }

  /// Returns the 1-indexed active verse number for [position] given [timings],
  /// or `null` if [timings] is empty.
  static int? activeVerseForPosition(List<double> timings, Duration position) {
    if (timings.isEmpty) return null;
    final seconds = position.inMilliseconds / 1000.0;
    var active = 1;
    for (var i = 0; i < timings.length; i++) {
      if (seconds >= timings[i]) {
        active = i + 1;
      } else {
        break;
      }
    }
    return active;
  }

  /// Fetches chapter audio metadata for [versionId], [bookNumber] (1..66), and
  /// [chapter]. Prefers Bible Brain (when backend-enabled, for verse-level
  /// timings) and falls back cleanly to HelloAO.
  Future<BibleChapterAudio?> fetchChapterAudio({
    required String versionId,
    required int bookNumber,
    required int chapter,
    bool throwOnNetworkError = false,
  }) async {
    final normalizedVersion = versionId.trim().toUpperCase();
    final usfm = BookAbbreviation.abbreviationFor(bookNumber);
    if (usfm == null || chapter < 1) return null;

    if (!_backendStatusLoaded) {
      await refreshBackendSupportedVersions();
    }

    // 1. Try backend Bible Brain proxy when this version is supported there.
    if (_backendSupportedIds.contains(normalizedVersion)) {
      final cacheKey = 'bb:$normalizedVersion:$bookNumber:$chapter';
      final cached = _chapterCache[cacheKey];
      if (cached != null && !cached.isExpired) {
        return cached;
      }
      final bbResult = await _fetchFromBackendBibleBrain(
        versionId: normalizedVersion,
        bookNumber: bookNumber,
        chapter: chapter,
      );
      if (bbResult != null && bbResult.hasAudio) {
        _chapterCache[cacheKey] = bbResult;
        return bbResult;
      }
    }

    // 2. Fallback to HelloAO direct API for exact-match open Bibles.
    final helloAoId = helloAoIdForVersion(normalizedVersion);
    if (helloAoId == null) {
      if (throwOnNetworkError && _backendSupportedIds.contains(normalizedVersion)) {
        throw const BibleAudioFetchException(
          'Audio is temporarily unavailable for this chapter.',
        );
      }
      return null;
    }

    final cacheKey = 'helloao:$helloAoId:$usfm:$chapter';
    final cached = _chapterCache[cacheKey];
    if (cached != null) return cached;

    final uri = Uri.parse('$_helloAoBaseUrl/$helloAoId/$usfm/$chapter.json');
    try {
      final response = await _client.get(uri).timeout(_timeout);
      if (response.statusCode == 404) {
        final empty = BibleChapterAudio(
          versionId: normalizedVersion,
          providerId: helloAoId,
          bookNumber: bookNumber,
          chapter: chapter,
          audioLinks: const {},
        );
        _chapterCache[cacheKey] = empty;
        return empty;
      }
      if (response.statusCode < 200 || response.statusCode >= 300) {
        if (throwOnNetworkError) {
          throw BibleAudioFetchException(
            'Unable to load chapter audio (HTTP ${response.statusCode}).',
          );
        }
        return null;
      }

      final decoded = jsonDecode(response.body);
      if (decoded is! Map<String, dynamic>) return null;

      final audioLinks = _stringMap(decoded['thisChapterAudioLinks']);
      final timingLinks = _stringMap(decoded['thisChapterAudioTimings']);

      final chapterAudio = BibleChapterAudio(
        versionId: normalizedVersion,
        providerId: helloAoId,
        bookNumber: bookNumber,
        chapter: chapter,
        audioLinks: audioLinks,
        timingLinks: timingLinks,
      );
      _chapterCache[cacheKey] = chapterAudio;
      return chapterAudio;
    } on TimeoutException {
      if (throwOnNetworkError) {
        throw const BibleAudioFetchException(
          'Timed out loading Bible audio. Check your connection and try again.',
        );
      }
      return null;
    } catch (e) {
      if (e is BibleAudioFetchException) rethrow;
      if (throwOnNetworkError) {
        throw const BibleAudioFetchException(
          'Network error loading Bible audio.',
        );
      }
      return null;
    }
  }

  Future<BibleChapterAudio?> _fetchFromBackendBibleBrain({
    required String versionId,
    required int bookNumber,
    required int chapter,
  }) async {
    final base = _apiBaseUrl;
    if (base.isEmpty) return null;

    final uri = Uri.parse('$base/bible/audio/$versionId/$bookNumber/$chapter');
    try {
      final response = await _client.get(uri).timeout(_timeout);
      if (response.statusCode < 200 || response.statusCode >= 300) return null;

      final decoded = jsonDecode(response.body);
      if (decoded is! Map<String, dynamic>) return null;

      final audioLinks = _stringMap(decoded['audioLinks']);
      if (audioLinks.isEmpty) return null;

      final timingLinks = <String, String>{};
      final rawTimings = decoded['timings'];
      if (rawTimings is Map) {
        for (final entry in rawTimings.entries) {
          final narrator = entry.key.toString();
          final parsed = parseVerseTimings(entry.value);
          if (parsed != null && parsed.isNotEmpty) {
            final inlineKey = 'inline:$versionId:$bookNumber:$chapter:$narrator';
            _timingsCache[inlineKey] = parsed;
            timingLinks[narrator] = inlineKey;
          }
        }
      }

      return BibleChapterAudio(
        versionId: versionId,
        providerId: 'biblebrain',
        bookNumber: bookNumber,
        chapter: chapter,
        audioLinks: audioLinks,
        timingLinks: Map.unmodifiable(timingLinks),
        expiresAt: DateTime.now().add(_bibleBrainChapterTtl),
      );
    } catch (_) {
      return null;
    }
  }

  /// Fetches optional verse start timings for [timingsUrl]. Returns `null` if
  /// missing, empty, or unreachable (non-fatal).
  Future<List<double>?> fetchVerseTimings(String timingsUrl) async {
    if (timingsUrl.isEmpty) return null;
    final cached = _timingsCache[timingsUrl];
    if (cached != null) return cached;
    if (timingsUrl.startsWith('inline:')) return null;

    try {
      final response = await _client.get(Uri.parse(timingsUrl)).timeout(_timeout);
      if (response.statusCode < 200 || response.statusCode >= 300) return null;
      final parsed = parseVerseTimings(jsonDecode(response.body));
      if (parsed != null) {
        _timingsCache[timingsUrl] = parsed;
      }
      return parsed;
    } catch (_) {
      return null;
    }
  }

  /// Builds an [AudioTrack] compatible with `AudioPlayerController`.
  AudioTrack buildTrack({
    required BibleChapterAudio chapterAudio,
    required String narrator,
    required String bookName,
    required String versionName,
    String? languageCode,
  }) {
    final url = chapterAudio.audioLinks[narrator] ??
        chapterAudio.audioLinks.values.first;
    final normalizedVersion = chapterAudio.versionId.toUpperCase();
    return AudioTrack(
      id: 'bible_audio:$normalizedVersion:${chapterAudio.bookNumber}:${chapterAudio.chapter}:$narrator',
      title: '$bookName ${chapterAudio.chapter}',
      seriesId: '$bibleAudioSeriesPrefix$normalizedVersion',
      seriesTitle: versionName,
      speaker: formatNarratorName(narrator),
      durationSeconds: 0,
      audioUrl: url,
      language: languageCode,
      scriptureBook: bookName,
      scriptureChapter: chapterAudio.chapter,
    );
  }

  /// Extracts `(versionId, bookNumber, chapter, narrator)` from a Bible track ID.
  static ({String versionId, int bookNumber, int chapter, String narrator})?
      parseTrackId(String trackId) {
    if (!trackId.startsWith(bibleAudioSeriesPrefix)) return null;
    final parts = trackId.split(':');
    if (parts.length < 5) return null;
    final bookNumber = int.tryParse(parts[2]);
    final chapter = int.tryParse(parts[3]);
    if (bookNumber == null || chapter == null) return null;
    return (
      versionId: parts[1],
      bookNumber: bookNumber,
      chapter: chapter,
      narrator: parts.sublist(4).join(':'),
    );
  }

  static Map<String, String> _stringMap(dynamic raw) {
    if (raw is! Map) return const {};
    final out = <String, String>{};
    for (final entry in raw.entries) {
      final k = entry.key?.toString().trim() ?? '';
      final v = entry.value?.toString().trim() ?? '';
      if (k.isNotEmpty && v.isNotEmpty) {
        out[k] = v;
      }
    }
    return Map.unmodifiable(out);
  }
}
