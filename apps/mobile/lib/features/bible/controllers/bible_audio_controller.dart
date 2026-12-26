import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../audio/controllers/audio_player_controller.dart';
import '../../audio/models/audio_track.dart';
import '../../engines/scripture/services/book_name_service.dart';
import '../models/bible_book.dart';
import '../services/bible_audio_service.dart';

/// Immutable snapshot of Bible audio availability, narrator selection,
/// auto-next preference, and optional verse-sync highlighting.
@immutable
class BibleAudioState {
  final String? versionId;
  final String? versionName;
  final String? languageCode;
  final int readerBookNumber;
  final int readerChapter;
  final bool isVersionSupported;
  final bool isLoadingMetadata;
  final bool hasChapterAudio;
  final List<String> availableNarrators;
  final String? selectedNarrator;
  final bool autoAdvanceChapter;
  final int? activeBookNumber;
  final int? activeChapter;
  final int? activeVerseNumber;
  final List<String> activeNarrators;
  final String? activeNarrator;
  final String? errorMessage;

  const BibleAudioState({
    this.versionId,
    this.versionName,
    this.languageCode,
    this.readerBookNumber = 1,
    this.readerChapter = 1,
    this.isVersionSupported = false,
    this.isLoadingMetadata = false,
    this.hasChapterAudio = false,
    this.availableNarrators = const [],
    this.selectedNarrator,
    this.autoAdvanceChapter = true,
    this.activeBookNumber,
    this.activeChapter,
    this.activeVerseNumber,
    this.activeNarrators = const [],
    this.activeNarrator,
    this.errorMessage,
  });

  BibleAudioState copyWith({
    String? versionId,
    String? versionName,
    String? languageCode,
    int? readerBookNumber,
    int? readerChapter,
    bool? isVersionSupported,
    bool? isLoadingMetadata,
    bool? hasChapterAudio,
    List<String>? availableNarrators,
    String? selectedNarrator,
    bool clearSelectedNarrator = false,
    bool? autoAdvanceChapter,
    int? activeBookNumber,
    int? activeChapter,
    int? activeVerseNumber,
    bool clearActiveVerse = false,
    List<String>? activeNarrators,
    String? activeNarrator,
    String? errorMessage,
    bool clearError = false,
  }) {
    return BibleAudioState(
      versionId: versionId ?? this.versionId,
      versionName: versionName ?? this.versionName,
      languageCode: languageCode ?? this.languageCode,
      readerBookNumber: readerBookNumber ?? this.readerBookNumber,
      readerChapter: readerChapter ?? this.readerChapter,
      isVersionSupported: isVersionSupported ?? this.isVersionSupported,
      isLoadingMetadata: isLoadingMetadata ?? this.isLoadingMetadata,
      hasChapterAudio: hasChapterAudio ?? this.hasChapterAudio,
      availableNarrators: availableNarrators ?? this.availableNarrators,
      selectedNarrator: clearSelectedNarrator
          ? null
          : (selectedNarrator ?? this.selectedNarrator),
      autoAdvanceChapter: autoAdvanceChapter ?? this.autoAdvanceChapter,
      activeBookNumber: activeBookNumber ?? this.activeBookNumber,
      activeChapter: activeChapter ?? this.activeChapter,
      activeVerseNumber: clearActiveVerse
          ? null
          : (activeVerseNumber ?? this.activeVerseNumber),
      activeNarrators: activeNarrators ?? this.activeNarrators,
      activeNarrator: activeNarrator ?? this.activeNarrator,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
    );
  }
}

/// Coordinates HelloAO Bible chapter playback, narrator switching, auto-advance
/// across chapter/book boundaries, and optional verse-sync highlighting with
/// [AudioPlayerController].
class BibleAudioController extends ChangeNotifier {
  static final BibleAudioController instance = BibleAudioController();

  static const String _prefNarratorKey = 'bible_audio_narrator';
  static const String _prefAutoAdvanceKey = 'bible_audio_auto_advance';

  final BibleAudioService _audioService;
  final AudioPlayerController _playerController;

  BibleAudioState _state = const BibleAudioState();
  BibleAudioState get state => _state;

  @visibleForTesting
  void setStateForTesting(BibleAudioState newState) {
    _state = newState;
    notifyListeners();
  }

  /// Optional callback attached by `BibleScreen` while mounted to move the
  /// visible reader to the next/previous chapter when audio advances.
  void Function(String bookName, int chapter)? onNavigateReader;

  int _metadataRequestId = 0;
  int _playbackRequestId = 0;
  String? _activeTrackId;
  String? _activeVersionId;
  String? _activeVersionName;
  String? _activeLanguageCode;
  List<double>? _activeTimings;
  bool _prefsLoaded = false;

  BibleAudioController({
    BibleAudioService? audioService,
    AudioPlayerController? playerController,
  })  : _audioService = audioService ?? BibleAudioService.instance,
        _playerController = playerController ?? AudioPlayerController.instance {
    _registerPlayerHooks();
    _playerController.addListener(_onPlayerUpdate);
    unawaited(_loadPreferences());
  }

  void _registerPlayerHooks() {
    _playerController.onTrackCompletedOverride = _handleTrackCompleted;
    _playerController.onSkipNextOverride = _handleSkipNext;
    _playerController.onSkipPreviousOverride = _handleSkipPrevious;
    _playerController.hasNextOverride = (track) =>
        BibleAudioService.isBibleAudioTrack(track) ? hasNextChapter : null;
    _playerController.hasPreviousOverride = (track) =>
        BibleAudioService.isBibleAudioTrack(track) ? hasPreviousChapter : null;
  }

  Future<void> _loadPreferences() async {
    if (_prefsLoaded) return;
    _prefsLoaded = true;
    try {
      final prefs = await SharedPreferences.getInstance();
      final narrator = prefs.getString(_prefNarratorKey);
      final autoAdvance = prefs.getBool(_prefAutoAdvanceKey) ?? true;
      _state = _state.copyWith(
        selectedNarrator: narrator,
        autoAdvanceChapter: autoAdvance,
      );
      notifyListeners();
    } catch (_) {
      // Non-fatal in test or restricted environments
    }
  }

  /// Syncs the controller with the chapter currently visible in `BibleScreen`.
  Future<void> onReaderContextChanged({
    required String? versionId,
    required String? versionName,
    required String? languageCode,
    required int bookNumber,
    required int chapter,
  }) async {
    final reqId = ++_metadataRequestId;
    await _audioService.refreshBackendSupportedVersions();
    if (reqId != _metadataRequestId) return;

    final supported = _audioService.isSupported(versionId);

    if (!supported || versionId == null) {
      if (_state.versionId != versionId ||
          _state.isVersionSupported ||
          _state.hasChapterAudio ||
          _state.readerBookNumber != bookNumber ||
          _state.readerChapter != chapter) {
        _state = _state.copyWith(
          versionId: versionId,
          versionName: versionName,
          languageCode: languageCode,
          readerBookNumber: bookNumber,
          readerChapter: chapter,
          isVersionSupported: false,
          isLoadingMetadata: false,
          hasChapterAudio: false,
          availableNarrators: const [],
          clearError: true,
        );
        notifyListeners();
      }
      return;
    }

    _state = _state.copyWith(
      versionId: versionId,
      versionName: versionName,
      languageCode: languageCode,
      readerBookNumber: bookNumber,
      readerChapter: chapter,
      isVersionSupported: true,
      isLoadingMetadata: true,
      clearError: true,
    );
    notifyListeners();

    final chapterAudio = await _audioService.fetchChapterAudio(
      versionId: versionId,
      bookNumber: bookNumber,
      chapter: chapter,
    );
    if (reqId != _metadataRequestId) return;

    _state = _state.copyWith(
      isLoadingMetadata: false,
      hasChapterAudio: chapterAudio?.hasAudio ?? false,
      availableNarrators: chapterAudio?.narrators ?? const [],
    );
    notifyListeners();
  }

  /// Whether the active Bible audio track matches the currently displayed chapter.
  bool get isPlayingCurrentReaderChapter {
    final track = _playerController.state.currentTrack;
    if (!BibleAudioService.isBibleAudioTrack(track)) return false;
    final parsed = BibleAudioService.parseTrackId(track!.id);
    if (parsed == null) return false;
    return parsed.versionId == _state.versionId?.toUpperCase() &&
        parsed.bookNumber == _state.readerBookNumber &&
        parsed.chapter == _state.readerChapter;
  }

  bool get hasNextChapter {
    final active = _resolveActiveCoordinates();
    if (active == null) return false;
    return nextBibleChapter(active.bookNumber, active.chapter) != null;
  }

  bool get hasPreviousChapter {
    final active = _resolveActiveCoordinates();
    if (active == null) return false;
    if (_playerController.state.position.inSeconds > 5) return true;
    return prevBibleChapter(active.bookNumber, active.chapter) != null;
  }

  /// Starts playing the current reader chapter (or a specified book/chapter).
  Future<bool> playChapter({
    String? versionId,
    String? versionName,
    String? languageCode,
    int? bookNumber,
    int? chapter,
    String? preferredNarrator,
    int resumePositionSec = 0,
  }) async {
    final vId = versionId ?? _state.versionId;
    final vName = versionName ?? _state.versionName ?? vId ?? 'Audio Bible';
    final lang = languageCode ?? _state.languageCode;
    final bNum = bookNumber ?? _state.readerBookNumber;
    final ch = chapter ?? _state.readerChapter;
    await _audioService.refreshBackendSupportedVersions();
    if (vId == null || !_audioService.isSupported(vId)) {
      return false;
    }

    final reqId = ++_playbackRequestId;
    _state = _state.copyWith(clearError: true);
    notifyListeners();

    try {
      final chapterAudio = await _audioService.fetchChapterAudio(
        versionId: vId,
        bookNumber: bNum,
        chapter: ch,
        throwOnNetworkError: true,
      );
      if (reqId != _playbackRequestId) return false;

      if (chapterAudio == null || !chapterAudio.hasAudio) {
        _state = _state.copyWith(
          errorMessage: 'Audio is not available for this chapter.',
        );
        notifyListeners();
        return false;
      }

      final narrator = _pickNarrator(
        chapterAudio.narrators,
        preferred: preferredNarrator ?? _state.selectedNarrator,
      );
      final bookName = BookNameService.englishNameFor(bNum);
      final track = _audioService.buildTrack(
        chapterAudio: chapterAudio,
        narrator: narrator,
        bookName: bookName,
        versionName: vName,
        languageCode: lang,
      );

      _activeTrackId = track.id;
      _activeVersionId = vId;
      _activeVersionName = vName;
      _activeLanguageCode = lang;
      _activeTimings = null;

      _state = _state.copyWith(
        activeBookNumber: bNum,
        activeChapter: ch,
        activeNarrators: chapterAudio.narrators,
        activeNarrator: narrator,
        clearActiveVerse: true,
      );
      notifyListeners();

      unawaited(_loadTimingsInBackground(
        chapterAudio: chapterAudio,
        narrator: narrator,
        trackId: track.id,
        reqId: reqId,
      ));

      await _playerController.playTrack(
        track,
        queue: [track],
        resumePositionSec: resumePositionSec,
      );
      return true;
    } on BibleAudioFetchException catch (e) {
      if (reqId == _playbackRequestId) {
        _state = _state.copyWith(errorMessage: e.message);
        notifyListeners();
      }
      return false;
    } catch (_) {
      if (reqId == _playbackRequestId) {
        _state = _state.copyWith(
          errorMessage: 'Unable to play chapter audio right now.',
        );
        notifyListeners();
      }
      return false;
    }
  }

  /// Switches narrator mid-chapter while preserving the current playhead position.
  Future<void> switchNarrator(String narrator) async {
    _state = _state.copyWith(selectedNarrator: narrator);
    notifyListeners();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_prefNarratorKey, narrator);
    } catch (_) {}

    final active = _resolveActiveCoordinates();
    if (active == null) return;
    final resumeSec = _playerController.state.position.inSeconds;
    await playChapter(
      versionId: active.versionId,
      versionName: _activeVersionName ?? _state.versionName,
      languageCode: _activeLanguageCode ?? _state.languageCode,
      bookNumber: active.bookNumber,
      chapter: active.chapter,
      preferredNarrator: narrator,
      resumePositionSec: resumeSec,
    );
  }

  /// Toggles auto-play to next chapter and persists preference.
  Future<void> toggleAutoAdvance() async {
    final next = !_state.autoAdvanceChapter;
    _state = _state.copyWith(autoAdvanceChapter: next);
    notifyListeners();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool(_prefAutoAdvanceKey, next);
    } catch (_) {}
  }

  Future<bool> _handleTrackCompleted(AudioTrack completedTrack) async {
    if (!BibleAudioService.isBibleAudioTrack(completedTrack)) return false;
    if (!_state.autoAdvanceChapter) return true;
    await _moveChapter(delta: 1);
    return true;
  }

  Future<bool> _handleSkipNext(AudioTrack currentTrack) async {
    if (!BibleAudioService.isBibleAudioTrack(currentTrack)) return false;
    await _moveChapter(delta: 1);
    return true;
  }

  Future<bool> _handleSkipPrevious(AudioTrack currentTrack) async {
    if (!BibleAudioService.isBibleAudioTrack(currentTrack)) return false;
    await _moveChapter(delta: -1);
    return true;
  }

  Future<void> _moveChapter({required int delta}) async {
    final active = _resolveActiveCoordinates();
    if (active == null) return;

    final target = delta > 0
        ? nextBibleChapter(active.bookNumber, active.chapter)
        : prevBibleChapter(active.bookNumber, active.chapter);
    if (target == null) return;

    final (nextBook, nextChapter) = target;
    final nextBookName = BookNameService.englishNameFor(nextBook);
    onNavigateReader?.call(nextBookName, nextChapter);

    await playChapter(
      versionId: active.versionId,
      versionName: _activeVersionName ?? _state.versionName ?? active.versionId,
      languageCode: _activeLanguageCode ?? _state.languageCode,
      bookNumber: nextBook,
      chapter: nextChapter,
      preferredNarrator: active.narrator,
      resumePositionSec: 0,
    );
  }

  ({String versionId, int bookNumber, int chapter, String narrator})?
      _resolveActiveCoordinates() {
    final track = _playerController.state.currentTrack;
    if (track != null) {
      final parsed = BibleAudioService.parseTrackId(track.id);
      if (parsed != null) return parsed;
    }
    if (_activeVersionId != null &&
        _state.activeBookNumber != null &&
        _state.activeChapter != null) {
      return (
        versionId: _activeVersionId!,
        bookNumber: _state.activeBookNumber!,
        chapter: _state.activeChapter!,
        narrator: _state.activeNarrator ?? _state.selectedNarrator ?? '',
      );
    }
    return null;
  }

  String _pickNarrator(List<String> available, {String? preferred}) {
    if (preferred != null && available.contains(preferred)) {
      return preferred;
    }
    return available.first;
  }

  Future<void> _loadTimingsInBackground({
    required BibleChapterAudio chapterAudio,
    required String narrator,
    required String trackId,
    required int reqId,
  }) async {
    final timingUrl = chapterAudio.timingLinks[narrator];
    if (timingUrl == null || timingUrl.isEmpty) return;

    final timings = await _audioService.fetchVerseTimings(timingUrl);
    if (reqId != _playbackRequestId || _activeTrackId != trackId) return;
    if (timings == null || timings.isEmpty) return;

    _activeTimings = timings;
    _updateActiveVerseFromPosition();
  }

  void _onPlayerUpdate() {
    final track = _playerController.state.currentTrack;
    if (!BibleAudioService.isBibleAudioTrack(track)) {
      if (_activeTimings != null || _state.activeVerseNumber != null) {
        _activeTimings = null;
        _activeTrackId = null;
        _state = _state.copyWith(clearActiveVerse: true);
        notifyListeners();
      }
      return;
    }

    // Rehydrate metadata if the track was restored from disk/cloud on startup.
    if (_activeTrackId != track!.id) {
      final parsed = BibleAudioService.parseTrackId(track.id);
      if (parsed != null) {
        _activeTrackId = track.id;
        _activeVersionId = parsed.versionId;
        _activeVersionName = track.seriesTitle;
        _activeLanguageCode = track.language;
        _activeTimings = null;
        unawaited(_refreshActiveNarrators(parsed));
      }
    }

    _updateActiveVerseFromPosition();
  }

  Future<void> _refreshActiveNarrators(
    ({String versionId, int bookNumber, int chapter, String narrator}) parsed,
  ) async {
    final audio = await _audioService.fetchChapterAudio(
      versionId: parsed.versionId,
      bookNumber: parsed.bookNumber,
      chapter: parsed.chapter,
    );
    if (audio == null || !audio.hasAudio) return;
    _state = _state.copyWith(
      activeBookNumber: parsed.bookNumber,
      activeChapter: parsed.chapter,
      activeNarrators: audio.narrators,
      activeNarrator: parsed.narrator,
    );
    notifyListeners();
  }

  void _updateActiveVerseFromPosition() {
    final timings = _activeTimings;
    if (timings == null || timings.isEmpty) return;
    final verse = BibleAudioService.activeVerseForPosition(
      timings,
      _playerController.state.position,
    );
    if (verse != _state.activeVerseNumber) {
      _state = _state.copyWith(activeVerseNumber: verse);
      notifyListeners();
    }
  }

  @override
  void dispose() {
    _playerController.removeListener(_onPlayerUpdate);
    super.dispose();
  }
}
