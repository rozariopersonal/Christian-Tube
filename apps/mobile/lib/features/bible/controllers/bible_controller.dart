import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../engines/scripture/services/bible_download_manager.dart';
import '../../engines/scripture/services/bible_recent_versions_service.dart';
import '../../engines/scripture/services/book_name_service.dart';
import '../../engines/scripture/services/local_bible_service.dart';
import '../../../core/services/user_preference_service.dart';
import '../../onboarding/services/onboarding_bible_version_resolver.dart';
import '../models/bible_book.dart';
import '../models/bible_settings.dart';
import '../models/bible_verse.dart';
import '../models/bible_verse_counts.dart';
import '../models/bible_version.dart';
import '../models/bible_background_note.dart';
import '../models/cross_reference.dart';
import '../services/bible_bookmark_service.dart';
import '../services/bible_highlight_service.dart';
import '../services/bible_background_service.dart';
import '../services/bible_chapter_stream.dart';
import '../services/bible_settings_service.dart';
import '../services/bible_selection_resolver.dart';
import '../services/bible_verse_counts_service.dart';
import '../services/bible_verse_index.dart';
import '../services/cross_reference_service.dart';
import '../../../shared/services/reader_appearance.dart';
import '../../../shared/services/reader_fonts_service.dart';
import '../../../shared/services/note_service.dart';
import '../../../shared/models/note.dart';
import '../../../core/theme/highlight_palette.dart';
import 'package:uuid/uuid.dart';

typedef SelectedBibleVerse = BibleSelectionReference;

/// Immutable snapshot of every field the Bible reader UI needs.
///
/// The controller replaces the entire object on every state change and calls
/// [notifyListeners].  Widgets must therefore read only from [BibleControllerState]
/// and never from the controller's private fields.
@immutable
class BibleControllerState {
  const BibleControllerState({
    this.versions = const [],
    this.selectedVersion,
    this.currentBook = 'Genesis',
    this.currentChapter = 1,
    this.isLoading = true,
    this.chapterEmpty = false,
    this.selection = const {},
    this.settings = const BibleSettings(),
    this.settingsLoaded = false,
    this.highlightedVerse,
    this.verseHighlights = const {},
    this.highlightColorForSelection,
    this.selectionHasHighlight = false,
    this.chapterCrossRefs = const {},
    this.crossRefTexts = const {},
    this.crossRefsInstalled = false,
    this.crossRefsLoading = false,
    this.chapterBackgrounds = const {},
    this.loadedCrossRefs = const {},
    this.loadedBackgrounds = const {},
    this.counts = const BibleVerseCounts([]),
    this.loadedChapters = const {},
    this.verseNotes = const {},
    this.bookmarkedVerses = const {},
    this.index,
  });

  final List<BibleVersion> versions;
  final BibleVersion? selectedVersion;
  final String currentBook;
  final int currentChapter;
  final bool isLoading;
  final bool chapterEmpty;
  // Store the displayed row with its identity so copying still works if the
  // stream evicts its chapter. Insertion order tracks the floating-bar anchor.
  final Map<SelectedBibleVerse, BibleVerse?> selection;
  SelectedBibleVerse? get selectionAnchor => selection.keys.lastOrNull;

  // Legacy convenience for single-chapter callers; use selection for actions.
  Set<int> get selectedVerses => {for (final target in selection.keys) target.number};
  String? get selectedBook => selectionAnchor?.book;
  int? get selectedChapter => selectionAnchor?.chapter;

  List<SelectedBibleVerse> get orderedSelection => selection.keys.toList()
    ..sort((a, b) {
      final book = bookNumber(a.book).compareTo(bookNumber(b.book));
      if (book != 0) return book;
      final chapter = a.chapter.compareTo(b.chapter);
      return chapter == 0 ? a.number.compareTo(b.number) : chapter;
    });

  Map<({String book, int chapter}), List<SelectedBibleVerse>>
      get selectionByChapter {
    final groups = <({String book, int chapter}), List<SelectedBibleVerse>>{};
    for (final target in orderedSelection) {
      (groups[(book: target.book, chapter: target.chapter)] ??= []).add(target);
    }
    return groups;
  }

  String selectionReference(String Function(String) formatBook) =>
      selectionByChapter.entries.map((entry) {
        final numbers = <int>{
          for (final target in entry.value)
            for (var number = target.number;
                number <= (selection[target]?.endNumber ?? target.number);
                number++)
              number,
        }.toList()..sort();
        return '${formatBook(entry.key.book)} ${entry.key.chapter}:'
            '${formatVerseNumbers(numbers)}';
      }).join('; ');
  final BibleSettings settings;
  final bool settingsLoaded;
  final int? highlightedVerse;

  /// Per-verse highlight color index, keyed by `book:chapter:verse`.
  final Map<String, int> verseHighlights;

  /// The highlight color index shared by all currently selected verses, or null
  /// when the selection has no single common color (or is empty).
  final int? highlightColorForSelection;

  /// True when at least one currently selected verse has a highlight.
  final bool selectionHasHighlight;
  final Map<int, List<CrossReference>> chapterCrossRefs;
  final Map<String, String> crossRefTexts;
  final bool crossRefsInstalled;
  final bool crossRefsLoading;
  final Map<int, List<BibleBackgroundNote>> chapterBackgrounds;

  /// Cross-references grouped by verse number, keyed by [bibleChapterId].
  final Map<int, Map<int, List<CrossReference>>> loadedCrossRefs;

  /// Background notes grouped by verse number, keyed by [bibleChapterId].
  final Map<int, Map<int, List<BibleBackgroundNote>>> loadedBackgrounds;

  /// Per-chapter verse-row counts for the active version. Empty counts mean the
  /// reader degrades to a single-chapter list ([totalRows] from [verses]).
  final BibleVerseCounts counts;

  /// Chapters streamed into memory so far, keyed by [bibleChapterId].
  final Map<int, List<BibleVerse>> loadedChapters;

  /// Canonical keys (`book:chapter:verse`) of verses that have a user note.
  /// Drives the small note indicator in the verse gutter.
  final Set<String> verseNotes;

  /// Canonical keys (`versionId:book:chapter:verse`) of verses bookmarked by the user.
  final Set<String> bookmarkedVerses;

  /// Whole-Bible row index derived from [counts]; null when counts are absent.
  final BibleVerseIndex? index;

  // ── Derived helpers ────────────────────────────────────────────────────

  int bookNumber(String book) =>
      BookNameService.englishBookNames.indexOf(book) + 1;

  /// Rows of the currently visible chapter (reads from the stream buffer).
  List<BibleVerse> get verses =>
      loadedChapters[bibleChapterId(bookNumber(currentBook), currentChapter)] ??
      const [];

  /// Number of items the reader list should build: the whole canon when counts
  /// are available, otherwise just the current chapter's rows.
  int get totalRows => index?.totalVerses ?? verses.length;

  bool get canFetchPrev {
    if (isLoading || selectedVersion == null) return false;
    if (currentChapter > 1) return true;
    final books = bibleBooks.keys.toList();
    final currentIndex = books.indexOf(currentBook);
    return currentIndex > 0;
  }

  bool get canFetchNext {
    if (isLoading || selectedVersion == null) return false;
    final maxChapters = bibleBooks[currentBook] ?? 1;
    if (currentChapter < maxChapters) return true;
    final books = bibleBooks.keys.toList();
    final currentIndex = books.indexOf(currentBook);
    return currentIndex < books.length - 1;
  }

  String selectedText({String prefix = ''}) {
    final multipleChapters = selectionByChapter.length > 1;
    return orderedSelection
      .where((target) => selection[target] != null)
      .map((target) {
        final row = selection[target]!;
        final address = multipleChapters
            ? '${target.book} ${target.chapter}:${row.verseDisplay}'
            : row.verseDisplay;
        return '$prefix[$address] ${row.text}';
      }).join('\n');
  }

  /// Canonical map key for a verse's highlight lookup.
  static String verseHighlightKey(String book, int chapter, int verse) =>
      '$book:$chapter:$verse';

  /// Canonical key for a bookmarked verse lookup.
  static String bookmarkKey(
          String versionId, String book, int chapter, int verse) =>
      '$versionId:$book:$chapter:$verse';

  /// True when every currently selected verse has an active bookmark.
  bool get selectionIsBookmarked {
    if (selection.isEmpty || selectedVersion == null) return false;
    final id = selectedVersion!.shortname;
    return selection.keys.every((target) => bookmarkedVerses.contains(
        bookmarkKey(id, target.book, target.chapter, target.number)));
  }
}

/// Convenience extension to reduce per-call boilerplate when constructing
/// a new [BibleControllerState] that only changes one or two fields.
extension _StateCopy on BibleControllerState {
  BibleControllerState copyWith({
    List<BibleVersion>? versions,
    BibleVersion? selectedVersion,
    String? currentBook,
    int? currentChapter,
    bool? isLoading,
    bool? chapterEmpty,
    Map<SelectedBibleVerse, BibleVerse?>? selection,
    BibleSettings? settings,
    bool? settingsLoaded,
    int? highlightedVerse,
    bool clearHighlighted = false,
    Map<String, int>? verseHighlights,
    int? highlightColorForSelection,
    bool clearHighlightColorForSelection = false,
    bool? selectionHasHighlight,
    Map<int, List<CrossReference>>? chapterCrossRefs,
    Map<String, String>? crossRefTexts,
    bool? crossRefsInstalled,
    bool? crossRefsLoading,
    Map<int, List<BibleBackgroundNote>>? chapterBackgrounds,
    Map<int, Map<int, List<CrossReference>>>? loadedCrossRefs,
    Map<int, Map<int, List<BibleBackgroundNote>>>? loadedBackgrounds,
    BibleVerseCounts? counts,
    Map<int, List<BibleVerse>>? loadedChapters,
    Set<String>? verseNotes,
    Set<String>? bookmarkedVerses,
    BibleVerseIndex? index,
    bool clearIndex = false,
  }) =>
      BibleControllerState(
        versions: versions ?? this.versions,
        selectedVersion: selectedVersion ?? this.selectedVersion,
        currentBook: currentBook ?? this.currentBook,
        currentChapter: currentChapter ?? this.currentChapter,
        isLoading: isLoading ?? this.isLoading,
        chapterEmpty: chapterEmpty ?? this.chapterEmpty,
        selection: selection ?? this.selection,
        settings: settings ?? this.settings,
        settingsLoaded: settingsLoaded ?? this.settingsLoaded,
        highlightedVerse: clearHighlighted ? null : (highlightedVerse ?? this.highlightedVerse),
        verseHighlights: verseHighlights ?? this.verseHighlights,
        highlightColorForSelection: clearHighlightColorForSelection
            ? null
            : (highlightColorForSelection ?? this.highlightColorForSelection),
        selectionHasHighlight:
            selectionHasHighlight ?? this.selectionHasHighlight,
        chapterCrossRefs: chapterCrossRefs ?? this.chapterCrossRefs,
        crossRefTexts: crossRefTexts ?? this.crossRefTexts,
        crossRefsInstalled: crossRefsInstalled ?? this.crossRefsInstalled,
        crossRefsLoading: crossRefsLoading ?? this.crossRefsLoading,
        chapterBackgrounds: chapterBackgrounds ?? this.chapterBackgrounds,
        loadedCrossRefs: loadedCrossRefs ?? this.loadedCrossRefs,
        loadedBackgrounds: loadedBackgrounds ?? this.loadedBackgrounds,
        counts: counts ?? this.counts,
        loadedChapters: loadedChapters ?? this.loadedChapters,
        verseNotes: verseNotes ?? this.verseNotes,
        bookmarkedVerses: bookmarkedVerses ?? this.bookmarkedVerses,
        index: clearIndex ? null : index ?? this.index,
      );
}

/// The verse a caller wants the reader to land on once its chapter is loaded.
///
/// Holding book+chapter (not just a verse number) lets the screen wait until
/// the matching chapter has actually been loaded before scrolling, instead of
/// racing the async chapter fetch with a fixed retry count.
class BibleScrollTarget {
  final String book;
  final int chapter;
  final int verse;
  final bool highlight;

  const BibleScrollTarget({
    required this.book,
    required this.chapter,
    required this.verse,
    this.highlight = true,
  });
}

/// Encapsulates every business-logic operation for the Bible reader.
///
/// The screen is responsible for:
///   * scroll-to-verse (needs GlobalKeys / ScrollController)
///   * highlight timer (pure UI)
///   * navigation / route pushing (needs BuildContext)
///
/// Everything else — data loading, selection toggling, bookmark toggling,
/// chapter navigation — lives here.
class BibleController extends ChangeNotifier {
  BibleController({
    required this.initialVersionId,
    required this.initialBook,
    required this.initialChapter,
    required this.initialVerse,
    required this.saveProgress,
    BibleDownloadManager? downloads,
    LocalBibleService? localBibleService,
  })  : _downloadManager = downloads ?? BibleDownloadManager(),
        _localBibleService = localBibleService ?? LocalBibleService(),
        _scrollTarget = (initialVerse != null && initialBook != null)
            ? BibleScrollTarget(
                book: initialBook,
                chapter: (initialChapter != null && initialChapter >= 1)
                    ? initialChapter
                    : 1,
                verse: initialVerse,
                highlight: true,
              )
            : null,
        _currentBook = (initialBook != null && bibleBooks.containsKey(initialBook))
            ? initialBook
            : 'Genesis',
        _currentChapter =
            (initialChapter != null && initialChapter >= 1) ? initialChapter : 1,
        _currentVerse = (initialVerse != null && initialVerse >= 1) ? initialVerse : 1;

  // ── Constructor-supplied launch parameters ─────────────────────────────

  final String? initialVersionId;
  final String? initialBook;
  final int? initialChapter;
  final int? initialVerse;
  final bool saveProgress;

  // ── Services ───────────────────────────────────────────────────────────

  final LocalBibleService _localBibleService;
  final BibleSettingsService _settingsService = BibleSettingsService();
  final BibleBookmarkService _bookmarkService = BibleBookmarkService();
  final BibleHighlightService _highlightService = BibleHighlightService();
  final NoteService _noteService = NoteService.instance;
  final BibleDownloadManager _downloadManager;
  BibleDownloadManager get downloadManager => _downloadManager;
  final BookNameService _bookNames = BookNameService();
  final CrossReferenceService _crossRefService = CrossReferenceService();
  final BibleBackgroundService _backgroundService = BibleBackgroundService();
  final BibleVerseCountsService _countsService = BibleVerseCountsService();

  final ReaderAppearance appearance = ReaderAppearance();

  // ── Private mutable state (not exposed directly) ───────────────────────

  bool _resumeApplied = false;
  bool _initialJumpPending = true;
  BibleScrollTarget? _scrollTarget;
  int _crossRefBookNumber = 0;
  int _crossRefChapter = 0;
  int _loadEpoch = 0;
  bool _downloadFailed = false;
  bool _retryRepair = false;
  bool get downloadFailed => _downloadFailed;
  bool _disposed = false;
  int _versionSelectionRequest = 0;
  BibleVersion? _preparingVersion;
  String? _versionSwitchError;

  BibleVersion? get preparingVersion => _preparingVersion;
  String? get versionSwitchError => _versionSwitchError;

  String _currentBook;
  int _currentChapter;
  int _currentVerse;

  BibleChapterStream? _stream;

  // ── Public state ───────────────────────────────────────────────────────

  BibleControllerState _state = const BibleControllerState();
  BibleControllerState get state => _state;

  /// Versions list (needed by the screen for version picker).
  List<BibleVersion> get versions => _state.versions;

  /// Selected version (needed by the screen for version picker / display).
  BibleVersion? get selectedVersion => _state.selectedVersion;

  /// Current book (needed for display in the screen's title).
  String get currentBook => _currentBook;

  /// Current chapter (needed for display in the screen's title).
  int get currentChapter => _currentChapter;

  /// Current verse — the top-most visible verse during scrolling, falling
  /// back to the last highlighted verse or the first verse.
  int get currentVerse => _currentVerse > 0 ? _currentVerse : (_state.highlightedVerse ?? 1);

  /// Resolves a reader position in either the continuous or single-chapter
  /// list. Editions can have different verse counts for the same chapter.
  int? readerRowFor(String book, int chapter, int verse) {
    final number = bookNumber(book);
    final rows = _state.loadedChapters[bibleChapterId(number, chapter)];
    int? localRow;
    if (rows != null && rows.isNotEmpty) {
      final next = rows.indexWhere((row) => row.number > verse);
      localRow = next < 0 ? rows.length - 1 : (next - 1).clamp(0, rows.length - 1);
    }
    final index = _state.index;
    if (index != null) {
      return index.rowForReference(
        bookNumber: number, chapter: chapter,
        verse: localRow == null ? verse : rows![localRow].number,
      );
    }
    if (book != _currentBook || chapter != _currentChapter) {
      return null;
    }
    return localRow;
  }

  int get initialReaderRow => readerRowFor(_currentBook, _currentChapter, currentVerse) ?? 0;

  /// Returns and clears the pending scroll target once its target chapter is
  /// buffered by the stream. Returns null while the chapter is still loading;
  /// callers should re-check after the next notify.
  ///
  /// Called by the screen when `state.isLoading == false`.
  BibleScrollTarget? consumeScrollTargetIfReady() {
    final target = _scrollTarget;
    if (target == null) return null;
    final bn = bookNumber(target.book);
    final stream = _stream;
    if (!BookNameService.englishBookNames.contains(target.book) ||
        stream == null ||
        !stream.contains(bn, target.chapter) ||
        stream.isChapterEmpty(bn, target.chapter)) {
      return null;
    }
    _scrollTarget = null;
    return target;
  }

  // ── Book name helpers ──────────────────────────────────────────────────

  int bookNumber(String book) =>
      BookNameService.englishBookNames.indexOf(book) + 1;

  String displayBookName(String book) =>
      _bookNames.nameFor(_state.selectedVersion?.shortname ?? 'TAOBVSI', bookNumber(book));

  String displayChapterTitle(int chapter) {
    final v = _state.selectedVersion;
    final lang = (v?.lang ?? '').toLowerCase();
    final short = (v?.shortname ?? '').toLowerCase();

    if (lang == 'ta' || lang == 'tam' || short.contains('taobvsi') || short.contains('tamil')) {
      return 'அதிகாரம் $chapter';
    } else if (lang == 'hi' || lang == 'hin' || short.contains('hin')) {
      return 'अध्याय $chapter';
    } else if (lang == 'te' || lang == 'tel' || short.contains('tel')) {
      return 'అధ్యాయము $chapter';
    } else if (lang == 'ml' || lang == 'mal' || short.contains('mal')) {
      return 'അധ്യായം $chapter';
    } else if (lang == 'kn' || lang == 'kan' || short.contains('kan')) {
      return 'ಅಧ್ಯಾಯ $chapter';
    } else if (lang == 'es' || lang == 'spa' || short.contains('sse') || short.contains('valera')) {
      return 'Capítulo $chapter';
    } else if (lang == 'pt' || lang == 'por') {
      return 'Capítulo $chapter';
    } else if (lang == 'fr' || lang == 'fra' || short.contains('martin')) {
      return 'Chapitre $chapter';
    } else if (lang == 'de' || lang == 'deu' || short.contains('elberfelder') || short.contains('luther')) {
      return 'Kapitel $chapter';
    } else if (lang == 'it' || lang == 'ita' || short.contains('diodati') || short.contains('riveduta')) {
      return 'Capitolo $chapter';
    } else if (lang == 'nl' || lang == 'nld' || short.contains('statenvertaling')) {
      return 'Hoofdstuk $chapter';
    } else if (lang == 'tl' || lang == 'tgl' || short.contains('tagalog')) {
      return 'Kabanata $chapter';
    } else if (lang == 'eo' || lang == 'epo' || short.contains('esperanto')) {
      return 'Ĉapitro $chapter';
    } else if (lang == 'pl' || lang == 'pol' || short.contains('polgdanska')) {
      return 'Rozdział $chapter';
    } else if (lang == 'ru' || lang == 'rus') {
      return 'Глава $chapter';
    }
    return 'Chapter $chapter';
  }

  // ── Lifecycle ──────────────────────────────────────────────────────────

  Future<void> init() async {
    _downloadManager.addListener(_onDownloadManagerChanged);
    await _bookNames.ensureLoaded();
    await appearance.loadFromPrefs();
    unawaited(ReaderFontsService.instance
        .ensureResolved(appearance.fontFamily, appearance.languageCode));
    appearance.addListener(notifyListeners);
    await _fetchData();
    _checkCrossRefsInstalled();
  }

  @override
  void dispose() {
    _disposed = true;
    _downloadManager.removeListener(_onDownloadManagerChanged);
    appearance.removeListener(notifyListeners);
    super.dispose();
  }

  // ── Private helpers ────────────────────────────────────────────────────

  void _update(BibleControllerState Function(BibleControllerState) transform) {
    if (_disposed) return;
    _state = transform(_state);
    notifyListeners();
  }

  void _syncAppearanceLanguage() {
    final lang = (_state.selectedVersion?.lang ?? '');
    if (lang.isNotEmpty && appearance.languageCode != lang) {
      appearance.languageCode = lang;
    }
  }

  Future<void> _checkCrossRefsInstalled() async {
    try {
      final installed = await _crossRefService.isInstalled();
      _update((s) => s.copyWith(crossRefsInstalled: installed));
    } catch (e) {
      debugPrint('BibleController _checkCrossRefsInstalled error: $e');
    }
  }

  Future<void> _loadSettings() async {
    try {
      final settings = await _settingsService.loadSettings();
      _update((s) => s.copyWith(settings: settings, settingsLoaded: true));
    } catch (e, stack) {
      debugPrint('BibleController _loadSettings error: $e\n$stack');
      _update((s) => s.copyWith(settingsLoaded: true));
    }
  }

  bool _applySavedProgress() {
    if (_resumeApplied) return false;
    if (initialBook != null || initialVersionId != null) {
      _resumeApplied = true;
      return false;
    }
    if (!_state.settingsLoaded) return false;
    if (!_state.settings.hasProgress) {
      _resumeApplied = true;
      return false;
    }
    final savedBook = _state.settings.lastBook;
    final savedChapter = _state.settings.lastChapter;
    final savedVersion = _state.settings.lastVersion;
    if (savedBook == null || !bibleBooks.containsKey(savedBook) ||
        savedChapter < 1 || savedChapter > bibleBooks[savedBook]!) {
      return false;
    }
    if (savedVersion != _state.selectedVersion?.shortname) return false;
    _currentBook = savedBook;
    _currentChapter = savedChapter;
    _currentVerse = 1;
    _update((s) => s.copyWith(
          currentBook: _currentBook,
          currentChapter: _currentChapter,
        ));
    return true;
  }

  void _applyInitialJump() {
    if (!_initialJumpPending || _state.versions.isEmpty) return;
    _initialJumpPending = false;
    BibleVersion? newVersion = _state.selectedVersion;
    if (initialVersionId != null &&
        _state.versions.any((v) => v.shortname == initialVersionId)) {
      newVersion = _state.versions.firstWhere((v) => v.shortname == initialVersionId);
    }
    if (initialBook != null && bibleBooks.containsKey(initialBook)) {
      _currentBook = initialBook!;
    }
    if (initialChapter != null && initialChapter! >= 1) {
      _currentChapter = initialChapter!;
    }
    _update((s) => s.copyWith(
          selectedVersion: newVersion,
          currentBook: _currentBook,
          currentChapter: _currentChapter,
        ));
  }

  void _onDownloadManagerChanged() {
    if (!_disposed) notifyListeners();
  }

  Future<void> _fetchData() async {
    _update((s) => s.copyWith(isLoading: true));
    try {
      try {
        await _localBibleService.initialize();
        await _downloadManager.refreshInstalledList();
      } catch (e) {
        // Storage setup must not leave an inert, empty translation picker.
        debugPrint('Bible storage setup failed: $e');
      }
      await _loadSettings();
      if (_disposed) return;
      await _loadVersions();
      if (_disposed) return;
      _applyInitialJump();
      _applySavedProgress();
      _syncAppearanceLanguage();
      unawaited(_loadBookmarks());
      if (_state.selectedVersion != null) {
        await _loadChapter();
      } else {
        _update((s) => s.copyWith(isLoading: false));
      }
    } catch (e, stack) {
      debugPrint('BibleController _fetchData error: $e\n$stack');
      _update((s) => s.copyWith(isLoading: false, chapterEmpty: true));
    }
  }

  String get _readerSelectionKey {
    final preference = UserPreferenceService.instance.preferences;
    return 'bible_reader_selection_${preference.languages.join(',')}_${preference.primaryBibleVersionId}';
  }

  Future<void> _loadVersions() async {
    final preference = UserPreferenceService.instance.preferences;
    final matching = OnboardingBibleVersionResolver.availableForLanguages(
      preference.languages,
      includeEnglishFallback: false,
    ).map((v) => v.id).toSet();
    final preferred = OnboardingBibleVersionResolver.resolve(
      preference.languages,
      currentVersionId: preference.primaryBibleVersionId,
    );
    final lastRead = _state.settings.hasProgress
        ? _state.settings.lastVersion
        : null;
    final versions = BibleDownloadManager.availableVersions(
      installedIds: _downloadManager.installedIds,
    ).map((meta) => BibleVersion(
      id: meta.id,
      name: meta.name,
      shortname: meta.id,
      description: meta.description,
      lang: meta.languageCode,
    )).toList();
    BibleVersion? find(String? id) => versions
        .where((version) => version.shortname == id?.toUpperCase())
        .firstOrNull;
    String? choice;
    try {
      choice = (await SharedPreferences.getInstance()).getString(_readerSelectionKey);
    } catch (e) {
      debugPrint('Could not restore Bible selection: $e');
    }
    final selected = _state.selectedVersion ??
        find(initialVersionId) ??
        find(choice) ??
        (matching.contains(preference.primaryBibleVersionId.toUpperCase())
            ? find(preference.primaryBibleVersionId)
            : null) ??
        // Don't resume a legacy auto-selected Tamil copy for readers whose
        // selected languages don't include Tamil.
        (matching.contains(lastRead) ? find(lastRead) : null) ??
        find(preferred);
    _update((s) => s.copyWith(versions: versions, selectedVersion: selected));
  }

  Future<void> _loadCrossReferencesForChapter(int bookNumber, int chapter) async {
    if (_state.selectedVersion == null) return;
    final cid = bibleChapterId(bookNumber, chapter);
    if (_state.loadedCrossRefs.containsKey(cid)) return;

    final isNewChapter =
        bookNumber != _crossRefBookNumber || chapter != _crossRefChapter;
    if (_state.crossRefsLoading && isNewChapter) return;

    final epoch = _loadEpoch;
    _update((s) => s.copyWith(crossRefsLoading: true));
    Map<int, List<CrossReference>> chapterRefs;
    try {
      chapterRefs = await _crossRefService.getForChapter(
        bookNumber,
        chapter,
        allowOnline: !_state.crossRefsInstalled,
      );
    } catch (_) {
      chapterRefs = {};
    }
    if (epoch != _loadEpoch) return; // stale

    final passages = <(int, int, int, int?)>[];
    final seen = <String>{};
    for (final refs in chapterRefs.values) {
      for (final ref in refs) {
        if (seen.add(ref.textKey)) {
          passages.add((ref.bookNumber, ref.chapter, ref.verse, ref.endVerse));
        }
      }
    }
    Map<String, String> resolved = {};
    if (passages.isNotEmpty) {
      try {
        resolved = await _localBibleService.resolvePassages(
          versionId: _state.selectedVersion!.shortname,
          passages: passages,
        );
      } catch (_) {
        resolved = {};
      }
    }
    if (epoch != _loadEpoch) return; // stale

    _crossRefBookNumber = bookNumber;
    _crossRefChapter = chapter;
    final mergedCrossRefs = Map<int, Map<int, List<CrossReference>>>.from(_state.loadedCrossRefs);
    mergedCrossRefs[cid] = chapterRefs;
    final mergedTexts = Map<String, String>.from(_state.crossRefTexts)..addAll(resolved);
    _update((s) => s.copyWith(
          loadedCrossRefs: mergedCrossRefs,
          chapterCrossRefs: chapterRefs,
          crossRefTexts: mergedTexts,
          crossRefsLoading: false,
        ));
  }

  Future<List<Map<String, dynamic>>> _fetchVersesForChapter(
    BibleVersion version,
    String book,
    int chapter,
  ) async {
    try {
      return await _localBibleService.getChapter(version.shortname, book, chapter);
    } catch (_) {
      return [];
    }
  }

  /// (Re)builds the chapter stream and whole-Bible index for the active
  /// version, then buffers the chapter currently selected. Called on startup,
  /// version switch, and after installer changes.
  Future<void> _loadChapter({bool repair = false, bool forceOnline = false, bool allowMissingChapterStream = false}) async {
    if (_state.selectedVersion == null) return;
    final epoch = ++_loadEpoch;
    final version = _state.selectedVersion!;
    final id = version.shortname;
    final meta = BibleDownloadManager.getMeta(id);
    _stream = null;
    _downloadFailed = false;
    _retryRepair = repair;
    var mayStream = forceOnline;
    _update((s) => s.copyWith(
      isLoading: true,
      chapterEmpty: false,
      clearIndex: true,
      loadedChapters: const {},
    ));
    try {
      final online = forceOnline || await _downloadManager.prefersOnline(id);
      mayStream = online;
      if (_disposed || _loadEpoch != epoch) return;
      if (BibleDownloadManager.canDownload(meta) &&
          (repair || (!online && !_downloadManager.isInstalled(id)))) {
        final installed = await _downloadManager.downloadVersion(meta, repair: repair);
        if (_disposed || _loadEpoch != epoch) return;
        if (!installed) {
          _downloadFailed = true;
          if (repair) {
            _update((s) => s.copyWith(isLoading: false, chapterEmpty: true));
            return;
          }
          // Until an offline copy is ready, show the requested chapter if
          // the same translation can be streamed without downloading it.
          mayStream = true;
        }
      }
    } catch (e) {
      if (_disposed || _loadEpoch != epoch) return;
      _downloadFailed = true;
      _update((s) => s.copyWith(isLoading: false, chapterEmpty: true));
      return;
    }
    _stream = BibleChapterStream(
      version.shortname,
      allowMissingChapterStream: mayStream || allowMissingChapterStream,
      onChapterLoaded: (bookNumber, chapter, rows) {
        if (_disposed || _loadEpoch != epoch) return;
        _fillChapterRows(rows, bookNumber, chapter);
      },
    );
    // Reading online should not wait for a whole-Bible index from the network.
    final counts = _downloadManager.isInstalled(id)
        ? await _countsService.loadForVersion(id)
        : const BibleVerseCounts([]);
    if (epoch != _loadEpoch || _disposed) return;
    final index = counts.isLoaded ? BibleVerseIndex(counts) : null;
    if (initialBook == null && _currentBook == 'Genesis' && _currentChapter == 1 &&
        index != null && index.totalVerses > 0 &&
        counts.verseRowsInChapter(bookNumber: 1, chapter: 1) == 0) {
      final first = index.rowToReference(0);
      _currentBook = BookNameService.englishNameFor(first.bookNumber);
      _currentChapter = first.chapter;
    }
    _update((s) => s.copyWith(
          counts: counts,
          index: index,
          currentBook: _currentBook,
          currentChapter: _currentChapter,
          loadedChapters: const {},
          chapterEmpty: false,
        ));
    if (epoch != _loadEpoch || _disposed) return;
    await _ensureChapterLoaded(_currentBook, _currentChapter, epoch: epoch);
  }

  /// Buffers [book]/[chapter] into the stream and applies the resulting state.
  /// Marks the reader not-loading and detects empty chapters.
  Future<void> _ensureChapterLoaded(
    String book,
    int chapter, {
    required int epoch,
  }) async {
    final stream = _stream;
    final version = _state.selectedVersion;
    if (version == null || stream == null || !bibleBooks.containsKey(book)) {
      if (epoch == _loadEpoch && !_disposed) {
        _update((s) => s.copyWith(isLoading: false));
      }
      return;
    }
    final bn = bookNumber(book);
    List<BibleVerse> rows = const [];
    try {
      rows = stream.isChapterEmpty(bn, chapter)
          ? await stream.retryChapter(bn, chapter)
          : await stream.ensureChapter(bn, chapter);
    } catch (e) {
      debugPrint('BibleController _ensureChapterLoaded error: $e');
    }
    if (epoch != _loadEpoch || _disposed) return;
    _fillChapterRows(rows, bn, chapter);
    if (book != _currentBook || chapter != _currentChapter) return;
    if (rows.isNotEmpty) _downloadFailed = false;
    final indexEmpty = _state.index != null && _state.index!.chapterRowCount(
          bookNumber: bn,
          chapter: chapter,
        ) == 0;
    _update((s) => s.copyWith(
          isLoading: false,
          chapterEmpty: rows.isEmpty,
          clearIndex: rows.isNotEmpty && indexEmpty,
          clearHighlighted: true,
        ));
    if (_state.index != null) stream.preloadAround(bn, chapter, radius: 2);
    _loadCrossReferencesForChapter(bn, chapter);
    _loadBackgroundsForChapter(bn, chapter);
    _loadHighlightsForChapter(book, chapter);
    _loadNotesForChapter(book, chapter);
    if (rows.isNotEmpty && saveProgress) {
      _settingsService.saveReadingProgress(version.shortname, book, chapter);
    }
  }

  /// Adds [rows] for `(bookNumber, chapter)` to the buffer without touching
  /// loading/empty state — used for background stream fills while scrolling.
  void _fillChapterRows(List<BibleVerse> rows, int bookNumber, int chapter) {
    final id = bibleChapterId(bookNumber, chapter);
    if (_state.loadedChapters[id] == rows) return;
    _update((s) {
      final loaded = Map<int, List<BibleVerse>>.from(s.loadedChapters);
      loaded[id] = rows;
      return s.copyWith(loadedChapters: loaded);
    });
  }

  final _queuedVisibleChapters = <int>{};

  /// Buffers rows discovered by the scrolling list's item builder.
  void ensureChapterVisible(int bookNumber, int chapter) {
    final stream = _stream;
    if (stream == null || _disposed) return;
    final id = bibleChapterId(bookNumber, chapter);
    if (!_queuedVisibleChapters.add(id)) return;

    // Cross-reference loading may notify synchronously. Queue one request
    // per chapter so a placeholder never rebuilds ancestors during layout.
    scheduleMicrotask(() {
      _queuedVisibleChapters.remove(id);
      if (_disposed || !identical(_stream, stream)) return;
      if (!_state.loadedChapters.containsKey(id)) {
        _fillChapterInBackground(bookNumber, chapter);
      }
      if (!_state.loadedCrossRefs.containsKey(id)) {
        _loadCrossReferencesForChapter(bookNumber, chapter);
      }
      if (!_state.loadedBackgrounds.containsKey(id)) {
        _loadBackgroundsForChapter(bookNumber, chapter);
      }
    });
  }

  /// Live tracking of the chapter the user is currently scrolled into. Updates
  /// the current book/chapter (title, nav bounds, saved progress), fills the
  /// visible chapter if needed, and warms the surrounding chapters.
  ///
  /// Called by the screen from the scroll item-positions listener.
  void updateVisibleChapter(int bookNumber, int chapter, {int? verse}) {
    final stream = _stream;
    final version = _state.selectedVersion;
    if (version == null || stream == null) return;
    if (bookNumber < 1 ||
        bookNumber > BookNameService.englishBookNames.length) {
      return;
    }
    final book = BookNameService.englishBookNames[bookNumber - 1];
    if (verse != null && verse >= 1) _currentVerse = verse;
    if (book == _currentBook && chapter == _currentChapter) return;

    _currentBook = book;
    _currentChapter = chapter;
    _update((s) => s.copyWith(
          currentBook: book,
          currentChapter: chapter,
        ));
    _fillChapterInBackground(bookNumber, chapter);
    stream.preloadAround(bookNumber, chapter, radius: 2);
    _loadCrossReferencesForChapter(bookNumber, chapter);
    _loadBackgroundsForChapter(bookNumber, chapter);
    _loadHighlightsForChapter(book, chapter);
    _loadNotesForChapter(book, chapter);
    if (saveProgress) {
      _settingsService.saveReadingProgress(version.shortname, book, chapter);
    }
  }

  Future<void> _fillChapterInBackground(int bookNumber, int chapter) async {
    final stream = _stream;
    if (stream == null || _disposed) return;
    final id = bibleChapterId(bookNumber, chapter);
    if (_state.loadedChapters.containsKey(id)) return;
    final rows = await stream.ensureChapter(bookNumber, chapter);
    if (_disposed || !identical(_stream, stream)) return;
    _fillChapterRows(rows, bookNumber, chapter);
  }

  Future<void> _loadBackgroundsForChapter(int bookNumber, int chapter) async {
    final cid = bibleChapterId(bookNumber, chapter);
    if (_state.loadedBackgrounds.containsKey(cid)) return;
    final epoch = _loadEpoch;
    try {
      var map = await _backgroundService.getBackgroundsForChapter(bookNumber, chapter);
      if (map.isEmpty) {
        map = await _backgroundService.fetchChapterOnline(bookNumber, chapter);
      }
      if (epoch != _loadEpoch) return; // stale
      final mergedBackgrounds = Map<int, Map<int, List<BibleBackgroundNote>>>.from(_state.loadedBackgrounds);
      mergedBackgrounds[cid] = map;
      _update((s) => s.copyWith(
            loadedBackgrounds: mergedBackgrounds,
            chapterBackgrounds: map,
          ));
    } catch (e) {
      debugPrint('BibleController _loadBackgroundsForChapter error: $e');
    }
  }

  /// Loads persisted highlights for [book]/[chapter] into the state map. The
  /// chapter's previous entries are discarded first so externally-removed
  /// highlights (e.g. sync or another device) never linger in memory; other
  /// chapters keep their existing entries.
  Future<void> _loadHighlightsForChapter(String book, int chapter) async {
    final epoch = _loadEpoch;
    try {
      final found = await _highlightService.getForChapter(book, chapter);
      if (epoch != _loadEpoch || _disposed) return; // stale
      final prefix = BibleControllerState.verseHighlightKey(book, chapter, 1)
          .substring(0, BibleControllerState.verseHighlightKey(book, chapter, 1).length - 1);
      final merged = Map<String, int>.from(_state.verseHighlights)
        ..removeWhere((key, _) => key.startsWith(prefix));
      for (final h in found) {
        for (final v in h.verses) {
          merged[BibleControllerState.verseHighlightKey(book, chapter, v)] =
              h.colorIndex;
        }
      }
      _update((s) => _withSelection(s.copyWith(verseHighlights: merged), s.selection));
    } catch (e) {
      debugPrint('BibleController _loadHighlightsForChapter error: $e');
    }
  }

  /// Loads persisted notes for [book]/[chapter] into the state's note-key set.
  /// Merged with notes already loaded for other chapters.
  Future<void> _loadNotesForChapter(String book, int chapter) async {
    final epoch = _loadEpoch;
    try {
      final notes = await _noteService.getNotesForFeature(_bibleFeatureName);
      if (epoch != _loadEpoch || _disposed) return; // stale
      final prefix = '$book:$chapter:';
      final merged = Set<String>.from(_state.verseNotes)
        ..removeWhere((key) => key.startsWith(prefix));
      for (final n in notes) {
        if (n.targetId.startsWith(prefix)) {
          final versePart = n.targetId.substring(prefix.length);
          final verse = int.tryParse(versePart);
          if (verse != null && verse >= 1) {
            merged.add(
                BibleControllerState.verseHighlightKey(book, chapter, verse));
          }
        }
      }
      _update((s) => s.copyWith(verseNotes: merged));
    } catch (e) {
      debugPrint('BibleController _loadNotesForChapter error: $e');
    }
  }

  static const String _bibleFeatureName = 'bible';

  /// The canonical `book:chapter:verse` note key for a verse.
  static String verseNoteKey(String book, int chapter, int verse) =>
      BibleControllerState.verseHighlightKey(book, chapter, verse);

  /// The stored note's `targetId` (`Book Chapter:verse`) for [book]/[chapter]/
  /// [verse].
  static String verseNoteTargetId(String book, int chapter, int verse) =>
      Note.bibleTargetId(book, chapter, verse);

  // ── Public methods ─────────────────────────────────────────────────────

  Future<void> fetchData() => _fetchData();

  Future<void> selectVersionById(String id) async {
    final normalized = id.trim().toUpperCase();
    final version = _state.versions.where((v) => v.shortname == normalized).firstOrNull;
    if (version != null) await selectVersion(version);
  }

  Future<void> selectVersion(BibleVersion version) async {
    final request = ++_versionSelectionRequest;
    _preparingVersion = null;
    _versionSwitchError = null;
    if (_state.selectedVersion?.shortname == version.shortname &&
        _stream != null && !_state.chapterEmpty) {
      _update((s) => s.copyWith(selectedVersion: version));
      _syncAppearanceLanguage();
      return;
    }

    final book = _currentBook;
    final chapter = _currentChapter;
    final chapters = <BibleSelectionChapter, Future<List<BibleVerse>>>{};
    Future<List<BibleVerse>> loadSelectionChapter(String book, int chapter) =>
        chapters.putIfAbsent((book: book, chapter: chapter), () async {
          final rows = await _localBibleService.getChapter(
            version.shortname, book, chapter, allowMissingChapterStream: true,
          );
          return chapterVersesFromRows(rows, version.shortname);
        });

    var streamUntilInstalled = false;
    if (_state.verses.isNotEmpty && !_state.chapterEmpty) {
      // A switch should not clear a chapter the reader can already read.
      _preparingVersion = version;
      notifyListeners();
      try {
        final id = version.shortname;
        final meta = BibleDownloadManager.getMeta(id);
        final online = await _downloadManager.prefersOnline(id);
        if (_disposed || request != _versionSelectionRequest) return;
        if (BibleDownloadManager.canDownload(meta) &&
            !online && !_downloadManager.isInstalled(id)) {
          await _downloadManager.downloadVersion(meta);
        }
        if (_disposed || request != _versionSelectionRequest) return;
        streamUntilInstalled = !_downloadManager.isInstalled(id);
        final rows = await loadSelectionChapter(book, chapter);
        if (_disposed || request != _versionSelectionRequest) return;
        if (book != _currentBook || chapter != _currentChapter) {
          _preparingVersion = null;
          notifyListeners();
          return;
        }
        if (rows.isEmpty) {
          _preparingVersion = null;
          _versionSwitchError = 'Could not open this chapter in ${version.name}.';
          notifyListeners();
          return;
        }
      } catch (e) {
        if (_disposed || request != _versionSelectionRequest) return;
        _preparingVersion = null;
        _versionSwitchError = 'Could not open ${version.name}. Try again.';
        notifyListeners();
        return;
      }
    }

    // Keep the old selection usable while loading. If it changes, resolve the
    // latest selection before committing the switch.
    Map<SelectedBibleVerse, BibleVerse?> selection;
    while (true) {
      final previous = _state.selection;
      if (previous.isEmpty) {
        selection = const {};
        break;
      }
      selection = await resolveBibleSelection(previous, loadSelectionChapter);
      if (_disposed || request != _versionSelectionRequest) return;
      if (book != _currentBook || chapter != _currentChapter) {
        _preparingVersion = null;
        notifyListeners();
        return;
      }
      if (identical(previous, _state.selection)) break;
    }
    _preparingVersion = null;

    _scrollTarget = BibleScrollTarget(
      book: _currentBook,
      chapter: _currentChapter,
      verse: currentVerse,
      highlight: false,
    );
    _update((s) => _withSelection(s.copyWith(
          selectedVersion: version,
          isLoading: true,
        ), selection));
    _syncAppearanceLanguage();
    await _loadChapter(forceOnline: streamUntilInstalled, allowMissingChapterStream: true);
    if (_disposed || request != _versionSelectionRequest ||
        _state.selectedVersion?.shortname != version.shortname ||
        _state.isLoading || _state.chapterEmpty || _state.verses.isEmpty) {
      return;
    }
    await BibleRecentVersionsService().recordRecentVersion(version.shortname);
    if (!_disposed && request == _versionSelectionRequest && saveProgress) {
      await _saveReaderSelection(version.shortname);
    }
  }

  Future<void> _saveReaderSelection(String id) async {
    final key = _readerSelectionKey;
    try {
      await (await SharedPreferences.getInstance()).setString(key, id);
    } catch (e) {
      debugPrint('Could not save Bible selection: $e');
    }
  }

  Future<void> fetchNextChapter() async {
    if (!_state.canFetchNext) return;

    int maxChapters = bibleBooks[_currentBook] ?? 1;
    String nextBook = _currentBook;
    int nextChapter = _currentChapter + 1;

    if (nextChapter > maxChapters) {
      final books = bibleBooks.keys.toList();
      final currentIndex = books.indexOf(_currentBook);
      if (currentIndex < books.length - 1) {
        nextBook = books[currentIndex + 1];
        nextChapter = 1;
      } else {
        return;
      }
    }

    await _navigateTo(nextBook, nextChapter, verse: null);
  }

  Future<void> fetchPrevChapter() async {
    if (!_state.canFetchPrev) return;

    String prevBook = _currentBook;
    int prevChapter = _currentChapter - 1;

    if (prevChapter < 1) {
      final books = bibleBooks.keys.toList();
      final currentIndex = books.indexOf(_currentBook);
      if (currentIndex > 0) {
        prevBook = books[currentIndex - 1];
        prevChapter = bibleBooks[prevBook] ?? 1;
      } else {
        return;
      }
    }

    await _navigateTo(prevBook, prevChapter, verse: null);
  }

  Future<void> goToBookAndChapter(String book, int chapter, {int? verse}) =>
      _navigateTo(book, chapter, verse: verse);

  /// Moves the reader to a chapter. A scroll target is armed so the screen
  /// lands on [verse] (falling back to verse 1 when navigating to a different
  /// chapter without an explicit verse). Navigating within an already-buffered
  /// chapter only refreshes the current selection.
  Future<void> _navigateTo(String book, int chapter, {int? verse}) async {
    if (!bibleBooks.containsKey(book)) return;
    if (book != _currentBook) clearSelection();
    final sameChapter = book == _currentBook && chapter == _currentChapter;
    final armVerse = verse ?? (sameChapter ? null : 1);
    if (armVerse != null) _currentVerse = armVerse < 1 ? 1 : armVerse;
    final shouldHighlight = verse != null;
    _scrollTarget = armVerse == null
        ? null
        : BibleScrollTarget(
            book: book,
            chapter: chapter,
            verse: armVerse,
            highlight: shouldHighlight,
          );

    if (sameChapter && !_state.isLoading && _stream != null && _stream!.contains(bookNumber(book), chapter)) {
      _update((s) => s.copyWith(currentBook: book, currentChapter: chapter));
      return;
    }

    _currentBook = book;
    _currentChapter = chapter;
    _update((s) => s.copyWith(
          isLoading: true,
          currentBook: book,
          currentChapter: chapter,
        ));
    if (_stream == null) {
      await _loadChapter();
      return;
    }
    final epoch = _loadEpoch;
    try {
      await _ensureChapterLoaded(book, chapter, epoch: epoch);
    } finally {
      if (epoch == _loadEpoch && !_disposed && book == _currentBook && chapter == _currentChapter) {
        _update((s) => s.copyWith(isLoading: false));
      }
    }
  }

  /// Fetches the verse list for a chapter without changing the current reader
  /// selection. Used by the book/chapter/verse selector to display verse
  /// numbers while the sheet is still open.
  Future<List<BibleVerse>> previewChapterVerses(String book, int chapter) async {
    final version = _state.selectedVersion;
    if (version == null) return const [];
    final chapterMap = await _fetchVersesForChapter(version, book, chapter);
    return chapterVersesFromRows(chapterMap, version.shortname);
  }

  void toggleVerseSelection(int verseNumber, {String? book, int? chapter}) {
    if (verseNumber <= 0) return;
    final targetBook = book ?? _currentBook;
    final targetChapter = chapter ?? _currentChapter;
    final chapterId = bibleChapterId(bookNumber(targetBook), targetChapter);
    final row = _state.loadedChapters[chapterId]?.where((verse) =>
        verse.number <= verseNumber &&
        verseNumber <= (verse.endNumber ?? verse.number)).firstOrNull;
    final target = (
      book: targetBook,
      chapter: targetChapter,
      number: row?.number ?? verseNumber,
    );
    final selected = Map<SelectedBibleVerse, BibleVerse?>.from(_state.selection);
    if (selected.containsKey(target)) {
      selected.remove(target);
    } else {
      selected[target] = row;
    }
    _update((s) => _withSelection(s, selected));
  }

  BibleControllerState _withSelection(
    BibleControllerState state,
    Map<SelectedBibleVerse, BibleVerse?> selection,
  ) {
    final colors = selection.keys.map((verse) =>
        state.verseHighlights[verseHighlightLookup(verse)]).toSet();
    return state.copyWith(
      selection: Map.unmodifiable(selection),
      highlightColorForSelection: colors.length == 1 ? colors.first : null,
      selectionHasHighlight: colors.any((color) => color != null),
      clearHighlightColorForSelection: colors.length != 1 || colors.first == null,
    );
  }

  static String verseHighlightLookup(SelectedBibleVerse target) =>
      BibleControllerState.verseHighlightKey(target.book, target.chapter, target.number);

  void clearSelection() {
    if (_state.selection.isEmpty) return;
    _update((s) => s.copyWith(
          selection: const {},
          clearHighlightColorForSelection: true,
          selectionHasHighlight: false,
        ));
  }

  Future<void> applyHighlight(int colorIndex) async {
    if (colorIndex < 0 || colorIndex >= HighlightPalette.count) return;
    await _changeHighlights(colorIndex);
  }

  Future<void> removeHighlight() => _changeHighlights(null);

  Future<void> _changeHighlights(int? colorIndex) async {
    final snapshot = _state;
    final versionId = snapshot.selectedVersion?.shortname;
    if (snapshot.selection.isEmpty || versionId == null) return;
    final merged = Map<String, int>.from(snapshot.verseHighlights);
    for (final target in snapshot.selection.keys) {
      final key = verseHighlightLookup(target);
      if (colorIndex == null) {
        merged.remove(key);
      } else {
        merged[key] = colorIndex;
      }
    }
    _update((s) => s.copyWith(
          verseHighlights: merged,
          selection: const {},
          clearHighlightColorForSelection: true,
          selectionHasHighlight: false,
        ));

    for (final entry in snapshot.selectionByChapter.entries) {
      final group = entry.key;
      final numbers = entry.value.map((target) => target.number).toList();
      try {
        if (colorIndex == null) {
          await _highlightService.remove(
            book: group.book, chapter: group.chapter, verses: numbers,
          );
        } else {
          await _highlightService.apply(
            versionId: versionId,
            book: group.book,
            chapter: group.chapter,
            verses: numbers,
            colorIndex: colorIndex,
            text: entry.value.map((target) => snapshot.selection[target]?.text)
                .whereType<String>().join('\n'),
          );
        }
      } catch (error) {
        debugPrint('BibleController changeHighlights error: $error');
        if (_disposed || _state.selectedVersion?.shortname != versionId) continue;
        _update((s) {
          final restored = Map<String, int>.from(s.verseHighlights);
          for (final target in entry.value) {
            final key = verseHighlightLookup(target);
            if (restored[key] != colorIndex) continue;
            final previous = snapshot.verseHighlights[key];
            if (previous == null) {
              restored.remove(key);
            } else {
              restored[key] = previous;
            }
          }
          return s.copyWith(verseHighlights: restored);
        });
      }
    }
  }

  void updateSettings(BibleSettings newSettings) {
    _update((s) => s.copyWith(settings: newSettings));
    _settingsService.saveSettings(newSettings);
  }

  void setHighlight(int? verseNumber) {
    if (verseNumber != null && verseNumber >= 1) {
      _currentVerse = verseNumber;
    }
    _update((s) => verseNumber == null
        ? s.copyWith(clearHighlighted: true)
        : s.copyWith(highlightedVerse: verseNumber));
  }

  Future<void> toggleBookmarkSelected() async {
    final snapshot = _state;
    final id = snapshot.selectedVersion?.shortname;
    if (snapshot.selection.isEmpty || id == null) return;
    clearSelection();
    var added = 0;
    var removed = 0;
    try {
      for (final target in snapshot.orderedSelection) {
        final key = BibleControllerState.bookmarkKey(
            id, target.book, target.chapter, target.number);
        final isNowBookmarked = await _bookmarkService.toggle(
          versionId: id,
          book: target.book,
          chapter: target.chapter,
          verse: target.number,
          text: snapshot.selection[target]?.text ?? '',
        );
        if (isNowBookmarked) {
          added++;
        } else {
          removed++;
        }
        _update((s) {
          final updated = Set<String>.from(s.bookmarkedVerses);
          isNowBookmarked ? updated.add(key) : updated.remove(key);
          return s.copyWith(bookmarkedVerses: updated);
        });
      }
      _lastBookmarkMessage = added > removed
          ? '$added verse${added == 1 ? '' : 's'} bookmarked'
          : removed > added
              ? '$removed verse${removed == 1 ? '' : 's'} removed from bookmarks'
              : 'Bookmarks updated';
    } catch (e) {
      debugPrint('BibleController toggleBookmarkSelected error: $e');
      _lastBookmarkMessage = 'Failed to update bookmarks';
    }
  }

  Future<void> _loadBookmarks() async {
    try {
      final bookmarks = await _bookmarkService.loadBookmarks();
      if (_disposed) return;
      final set = <String>{};
      for (final b in bookmarks) {
        set.add(BibleControllerState.bookmarkKey(
            b.versionId, b.book, b.chapter, b.verse));
      }
      _update((s) => s.copyWith(bookmarkedVerses: set));
    } catch (e) {
      debugPrint('BibleController _loadBookmarks error: $e');
    }
  }

  /// After [toggleBookmarkSelected], read the message and clear it.
  String? consumeBookmarkMessage() {
    final m = _lastBookmarkMessage;
    _lastBookmarkMessage = null;
    return m;
  }

  String? _lastBookmarkMessage;

  /// The saved note for [verseNumber] in the current book/chapter (or optional
  /// [book]/[chapter]), or null when none exists.
  Future<Note?> getNoteForVerse(int verseNumber, {String? book, int? chapter}) {
    final b = book ?? _currentBook;
    final c = chapter ?? _currentChapter;
    return _noteService.getNoteForTarget(
      _bibleFeatureName,
      verseNoteTargetId(b, c, verseNumber),
    );
  }

  /// Resolves the verse text for [verseNumber] (used as read-only context in
  /// the note editor).
  String verseTextFor(int verseNumber, {String? book, int? chapter}) {
    final b = book ?? _currentBook;
    final c = chapter ?? _currentChapter;
    final bn = bookNumber(b);
    final rows = _state.loadedChapters[bibleChapterId(bn, c)];
    if (rows != null) {
      final v = rows.where((v) =>
          v.number == verseNumber ||
          (verseNumber >= v.number && verseNumber <= (v.endNumber ?? v.number))).firstOrNull;
      if (v != null) return v.text;
    }
    return _state.selection[(book: b, chapter: c, number: verseNumber)]
            ?.text ??
        '';
  }

  /// Saves the user note [text] for [verseNumber] in [book]/[chapter]
  /// and refreshes the state's note-key set.
  Future<void> saveNoteForVerse(int verseNumber, String text,
      {String? book, int? chapter}) async {
    final trimmed = text.trim();
    if (trimmed.isEmpty) return;
    final b = book ?? _currentBook;
    final c = chapter ?? _currentChapter;
    final targetId = verseNoteTargetId(b, c, verseNumber);
    final verseText = verseTextFor(verseNumber, book: b, chapter: c);
    final existing = await _noteService.getNoteForTarget(
      _bibleFeatureName,
      targetId,
    );
    final note = Note(
      id: (existing?.id != null && existing!.id.isNotEmpty)
          ? existing.id
          : const Uuid().v4(),
      feature: _bibleFeatureName,
      targetId: targetId,
      text: trimmed,
      contextText: verseText,
      createdAt: existing?.createdAt ?? DateTime.now(),
      updatedAt: DateTime.now(),
    );
    await _noteService.saveNote(note);
    final key = verseNoteKey(b, c, verseNumber);
    _update((s) => s.copyWith(verseNotes: {...s.verseNotes, key}));
  }

  /// Deletes the note for [verseNumber] in [book]/[chapter], if any,
  /// and refreshes the state's note-key set.
  Future<void> deleteNoteForVerse(int verseNumber,
      {String? book, int? chapter}) async {
    final b = book ?? _currentBook;
    final c = chapter ?? _currentChapter;
    final targetId = verseNoteTargetId(b, c, verseNumber);
    await _noteService.deleteNote(_bibleFeatureName, targetId);
    final key = verseNoteKey(b, c, verseNumber);
    _update((s) {
      final updated = Set<String>.from(s.verseNotes)..remove(key);
      return s.copyWith(verseNotes: updated);
    });
  }

  /// Retries loading the currently selected chapter (used when an online or
  /// streamed chapter failed to load).
  Future<void> retryCurrentChapter() async {
    if (_disposed) return;
    if (_stream == null || _downloadFailed) {
      await _loadChapter(repair: _retryRepair);
      return;
    }
    _update((s) => s.copyWith(isLoading: true, chapterEmpty: false));
    final bn = bookNumber(_currentBook);
    if (bn > 0) {
      _stream?.invalidateChapter(bn, _currentChapter);
    }
    await _ensureChapterLoaded(_currentBook, _currentChapter, epoch: _loadEpoch);
  }

  Future<void> readSelectedVersionOnline() async {
    final id = _state.selectedVersion?.shortname;
    if (id == null) return;
    if (!_disposed && _state.selectedVersion?.shortname == id) {
      await _loadChapter(forceOnline: true);
    }
  }

  Future<void> redownloadDefault() => _loadChapter(repair: true);
}
