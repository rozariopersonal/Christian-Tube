import 'dart:async';
import 'dart:convert';
import 'package:http/http.dart' as http;
import '../../audio/models/audio_track.dart';
import '../models/book_abbreviation.dart';

/// Chapter audio metadata fetched from the Free Use Bible API (HelloAO).
class BibleChapterAudio {
  final String versionId;
  final String helloAoId;
  final int bookNumber;
  final int chapter;
  final Map<String, String> audioLinks;
  final Map<String, String> timingLinks;

  const BibleChapterAudio({
    required this.versionId,
    required this.helloAoId,
    required this.bookNumber,
    required this.chapter,
    required this.audioLinks,
    this.timingLinks = const {},
  });

  bool get hasAudio => audioLinks.isNotEmpty;

  List<String> get narrators => audioLinks.keys.toList(growable: false);
}

/// Typed exception for Bible audio metadata fetch failures.
class BibleAudioFetchException implements Exception {
  final String message;
  const BibleAudioFetchException(this.message);

  @override
  String toString() => message;
}

/// Fetches and caches chapter audio URLs and optional verse-level timings from
/// HelloAO (`https://bible.helloao.org`).
///
/// Only Bible versions with exact audio equivalents in HelloAO are mapped;
/// unmapped versions (such as `TAOBVSI`, `WEB`, `NASB`, `NIV`) return no audio.
class BibleAudioService {
  static final BibleAudioService instance = BibleAudioService();

  static const String _baseUrl = 'https://bible.helloao.org/api';
  static const String bibleAudioSeriesPrefix = 'bible_audio:';
  static const Duration _timeout = Duration(seconds: 6);

  /// Strict exact mapping from local catalog version IDs to HelloAO IDs.
  static const Map<String, String> helloAoTranslationIds = {
    'BSB': 'BSB',
    'KJV': 'eng_kjv',
    'TAM_IRV': 'tam_irv',
    'VIETNAMESE': 'vie_1934',
  };

  final http.Client _client;
  final Map<String, BibleChapterAudio> _chapterCache = {};
  final Map<String, List<double>> _timingsCache = {};

  BibleAudioService({http.Client? client}) : _client = client ?? http.Client();

  /// Returns the HelloAO translation ID for [versionId], or `null` if that
  /// exact translation has no supported audio.
  static String? helloAoIdForVersion(String? versionId) {
    if (versionId == null || versionId.trim().isEmpty) return null;
    return helloAoTranslationIds[versionId.trim().toUpperCase()];
  }

  /// Whether [versionId] supports exact-match HelloAO audio.
  static bool isVersionSupported(String? versionId) =>
      helloAoIdForVersion(versionId) != null;

  /// Whether [track] is a Bible audio chapter track created by this service.
  static bool isBibleAudioTrack(AudioTrack? track) =>
      track != null && track.seriesId.startsWith(bibleAudioSeriesPrefix);

  /// Formats a raw HelloAO narrator key (e.g. `david`, `wordproject`) for UI.
  static String formatNarratorName(String key) {
    if (key.isEmpty) return 'Narrator';
    if (key.toLowerCase() == 'wordproject') return 'WordProject';
    return key[0].toUpperCase() + key.substring(1);
  }

  /// Parses an optional HelloAO `.audioTimings.json` payload into a list of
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
  /// [chapter]. Returns `null` when the version is unsupported or audio is absent.
  ///
  /// When [throwOnNetworkError] is true, network/HTTP failures throw a
  /// [BibleAudioFetchException] so user-initiated playback can surface an error.
  Future<BibleChapterAudio?> fetchChapterAudio({
    required String versionId,
    required int bookNumber,
    required int chapter,
    bool throwOnNetworkError = false,
  }) async {
    final helloAoId = helloAoIdForVersion(versionId);
    if (helloAoId == null) return null;

    final usfm = BookAbbreviation.abbreviationFor(bookNumber);
    if (usfm == null || chapter < 1) return null;

    final cacheKey = '$helloAoId:$usfm:$chapter';
    final cached = _chapterCache[cacheKey];
    if (cached != null) return cached;

    final uri = Uri.parse('$_baseUrl/$helloAoId/$usfm/$chapter.json');
    try {
      final response = await _client.get(uri).timeout(_timeout);
      if (response.statusCode == 404) {
        final empty = BibleChapterAudio(
          versionId: versionId.toUpperCase(),
          helloAoId: helloAoId,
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
        versionId: versionId.toUpperCase(),
        helloAoId: helloAoId,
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

  /// Fetches optional verse start timings for [timingsUrl]. Returns `null` if
  /// missing, empty, or unreachable (non-fatal).
  Future<List<double>?> fetchVerseTimings(String timingsUrl) async {
    if (timingsUrl.isEmpty) return null;
    final cached = _timingsCache[timingsUrl];
    if (cached != null) return cached;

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
