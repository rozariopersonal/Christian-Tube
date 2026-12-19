import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../whats_new/services/whats_new_preferences.dart';

import '../../../core/models/channel.dart';
import '../../../core/models/user_preference.dart';
import '../../../core/services/user_preference_service.dart';
import '../../../core/theme/theme_service.dart';
import '../../../shared/services/reader_appearance.dart';
import '../../../shared/services/reader_fonts_service.dart';
import '../../../shared/ui/channel_directory.dart';
import '../../../shared/ui/language_meta.dart';
import '../../auth/auth_service.dart';
import '../../channels/channel_ranking.dart';
import '../../channels/channel_service.dart';
import '../../engines/scripture/models/bible_version_meta.dart';
import '../../engines/scripture/models/scripture_theme_state.dart';
import '../../help/controllers/help_tour_controller.dart';
import '../services/onboarding_bible_version_resolver.dart';
import '../../engines/scripture/services/bible_download_manager.dart';

/// Immutable UI and behavioral state for the 6-step onboarding flow.
@immutable
class OnboardingState {
  static const Object _unset = Object();
  static const int totalSteps = 6;

  final int currentStep;
  final bool showWelcome;
  final Set<String> selectedLanguages;
  final Set<String> selectedChannelIds;
  final String primaryBibleVersionId;
  final Map<String, String> readerFontsByLanguage;
  final double readerFontSize;
  final double readerLineHeight;
  final double readerLetterSpacing;
  final int fontPage;
  final String fontLoadStatus;
  final String themeMode;
  final AppColorTheme accentColor;
  final String defaultPage;
  final bool isLoadingChannels;
  final bool channelsLoaded;
  final int popularChannelsCount;
  final bool isSigningIn;
  final bool isCheckingReturningUser;
  final bool isSaving;
  final bool isReturningUser;
  final String? errorMessage;
  final String? pendingNavigationRoute;

  const OnboardingState({
    this.currentStep = 1,
    this.showWelcome = false,
    this.selectedLanguages = const {'en'},
    this.selectedChannelIds = const {},
    this.primaryBibleVersionId = 'NLT',
    this.readerFontsByLanguage = const {'en': 'Lora'},
    this.readerFontSize = 17.0,
    this.readerLineHeight = 1.65,
    this.readerLetterSpacing = 0,
    this.fontPage = -1,
    this.fontLoadStatus = "idle",
    this.themeMode = 'light',
    this.accentColor = AppColorTheme.blue,
    this.defaultPage = 'feed',
    this.isLoadingChannels = false,
    this.channelsLoaded = false,
    this.popularChannelsCount = 0,
    this.isSigningIn = false,
    this.isCheckingReturningUser = false,
    this.isSaving = false,
    this.isReturningUser = false,
    this.errorMessage,
    this.pendingNavigationRoute,
  });

  bool get isBusy => isSigningIn || isCheckingReturningUser || isSaving;

  OnboardingState copyWith({
    int? currentStep,
    bool? showWelcome,
    Set<String>? selectedLanguages,
    Set<String>? selectedChannelIds,
    String? primaryBibleVersionId,
    Map<String, String>? readerFontsByLanguage,
    double? readerFontSize,
    double? readerLineHeight,
    double? readerLetterSpacing,
    int? fontPage,
    String? fontLoadStatus,
    String? themeMode,
    AppColorTheme? accentColor,
    String? defaultPage,
    bool? isLoadingChannels,
    bool? channelsLoaded,
    int? popularChannelsCount,
    bool? isSigningIn,
    bool? isCheckingReturningUser,
    bool? isSaving,
    bool? isReturningUser,
    Object? errorMessage = _unset,
    Object? pendingNavigationRoute = _unset,
  }) {
    return OnboardingState(
      currentStep: currentStep ?? this.currentStep,
      showWelcome: showWelcome ?? this.showWelcome,
      selectedLanguages: selectedLanguages != null
          ? Set<String>.unmodifiable(selectedLanguages)
          : this.selectedLanguages,
      selectedChannelIds: selectedChannelIds != null
          ? Set<String>.unmodifiable(selectedChannelIds)
          : this.selectedChannelIds,
      primaryBibleVersionId:
          primaryBibleVersionId ?? this.primaryBibleVersionId,
      readerFontsByLanguage: readerFontsByLanguage != null
          ? Map<String, String>.unmodifiable(readerFontsByLanguage)
          : this.readerFontsByLanguage,
      readerFontSize: readerFontSize ?? this.readerFontSize,
      readerLineHeight: readerLineHeight ?? this.readerLineHeight,
      readerLetterSpacing: readerLetterSpacing ?? this.readerLetterSpacing,
      fontPage: fontPage ?? this.fontPage,
      fontLoadStatus: fontLoadStatus ?? this.fontLoadStatus,
      themeMode: themeMode ?? this.themeMode,
      accentColor: accentColor ?? this.accentColor,
      defaultPage: defaultPage ?? this.defaultPage,
      isLoadingChannels: isLoadingChannels ?? this.isLoadingChannels,
      channelsLoaded: channelsLoaded ?? this.channelsLoaded,
      popularChannelsCount: popularChannelsCount ?? this.popularChannelsCount,
      isSigningIn: isSigningIn ?? this.isSigningIn,
      isCheckingReturningUser:
          isCheckingReturningUser ?? this.isCheckingReturningUser,
      isSaving: isSaving ?? this.isSaving,
      isReturningUser: isReturningUser ?? this.isReturningUser,
      errorMessage: identical(errorMessage, _unset)
          ? this.errorMessage
          : errorMessage as String?,
      pendingNavigationRoute: identical(pendingNavigationRoute, _unset)
          ? this.pendingNavigationRoute
          : pendingNavigationRoute as String?,
    );
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        other is OnboardingState &&
            runtimeType == other.runtimeType &&
            currentStep == other.currentStep &&
            showWelcome == other.showWelcome &&
            setEquals(selectedLanguages, other.selectedLanguages) &&
            setEquals(selectedChannelIds, other.selectedChannelIds) &&
            primaryBibleVersionId == other.primaryBibleVersionId &&
            mapEquals(readerFontsByLanguage, other.readerFontsByLanguage) &&
            readerFontSize == other.readerFontSize &&
            readerLineHeight == other.readerLineHeight &&
            readerLetterSpacing == other.readerLetterSpacing &&
            fontPage == other.fontPage &&
            fontLoadStatus == other.fontLoadStatus &&
            themeMode == other.themeMode &&
            accentColor == other.accentColor &&
            defaultPage == other.defaultPage &&
            isLoadingChannels == other.isLoadingChannels &&
            channelsLoaded == other.channelsLoaded &&
            popularChannelsCount == other.popularChannelsCount &&
            isSigningIn == other.isSigningIn &&
            isCheckingReturningUser == other.isCheckingReturningUser &&
            isSaving == other.isSaving &&
            isReturningUser == other.isReturningUser &&
            errorMessage == other.errorMessage &&
            pendingNavigationRoute == other.pendingNavigationRoute;
  }

  @override
  int get hashCode => Object.hashAll([
        currentStep,
        showWelcome,
        Object.hashAll(selectedLanguages),
        Object.hashAll(selectedChannelIds),
        primaryBibleVersionId,
        Object.hashAll(
            readerFontsByLanguage.entries.map((e) => '${e.key}:${e.value}')),
        readerFontSize,
        readerLineHeight,
        readerLetterSpacing,
        fontPage,
        fontLoadStatus,
        themeMode,
        accentColor,
        defaultPage,
        isLoadingChannels,
        channelsLoaded,
        popularChannelsCount,
        isSigningIn,
        isCheckingReturningUser,
        isSaving,
        isReturningUser,
        errorMessage,
        pendingNavigationRoute,
      ]);
}

/// Coordinates 6-step onboarding state:
/// 1. Login -> 2. Languages -> 3. Channels -> 4. Bible Version ->
/// 5. Reader Fonts (per language) -> 6. Theme & Home.
class OnboardingController extends ChangeNotifier {
  static const int _maxAutoFollowPerLanguage = 2;
  static const int _maxAutoFollowTotal = 4;

  final AuthService _authService;
  final ChannelService _channelService;
  final UserPreferenceService _preferenceService;
  final ThemeService? _themeService;
  final ReaderFontsService _fontsService;
  final Future<bool> Function(BibleVersionMeta) _prepareBible;
  BibleVersionMeta? _preparingBible;
  BibleVersionMeta? get preparingBible => _preparingBible;
  final bool _wasSignedOutOnEntry;

  final ReaderAppearance draftAppearance = ReaderAppearance(persist: false);
  late OnboardingState _state;
  bool _disposed = false;
  int _fontRequest = 0;
  bool _userEditedLanguages = false;
  bool _userEditedChannels = false;
  bool _isHandlingSignIn = false;
  String? _checkedUserId;
  Future<void>? _inFlightReturningCheck;
  Future<void>? _inFlightChannelsLoad;

  OnboardingController({
    required AuthService authService,
    ChannelService? channelService,
    UserPreferenceService? preferenceService,
    ThemeService? themeService,
    ReaderFontsService? fontsService,
    String? deviceLanguageCode,
    bool showWelcome = false,
    Future<bool> Function(BibleVersionMeta)? prepareBible,
  })  : _authService = authService,
        _channelService = channelService ?? ChannelService(),
        _preferenceService = preferenceService ?? UserPreferenceService(),
        _themeService = themeService,
        _fontsService = fontsService ?? ReaderFontsService.instance,
        _prepareBible = prepareBible ?? BibleDownloadManager().downloadVersion,
        _wasSignedOutOnEntry = !authService.isAuthenticated {
    final localeLanguage =
        (deviceLanguageCode ?? PlatformDispatcher.instance.locale.languageCode)
            .trim()
            .toLowerCase()
            .split(RegExp(r'[-_]'))
            .first;
    final initialLanguage =
        LanguageMeta.supportedLanguages.containsKey(localeLanguage)
            ? localeLanguage
            : 'en';
    final initialLanguages = <String>{initialLanguage};
    final defaultFont = ScriptureThemeCatalog.getDefaultFontForLanguage(
      initialLanguage,
    );
    _state = OnboardingState(
      showWelcome: showWelcome,
      selectedLanguages: initialLanguages,
      primaryBibleVersionId: OnboardingBibleVersionResolver.resolve(
        initialLanguages,
      ),
      readerFontsByLanguage: {initialLanguage: defaultFont},
      themeMode: _resolveThemeModeString(themeService),
      accentColor: themeService?.colorTheme ?? AppColorTheme.blue,
    );
    _authService.addListener(_onAuthChanged);
  }

  static String _resolveThemeModeString(ThemeService? service) {
    if (service == null) return 'light';
    if (service.isAmoled) return 'amoled';
    if (service.themeMode == ThemeMode.dark) return 'dark';
    return 'light';
  }

  OnboardingState get state => _state;

  /// All user-selectable content languages (excluding `'all'`).
  List<LanguageMeta> get availableLanguages =>
      LanguageMeta.supportedLanguages.values
          .where((l) => l.code.toLowerCase() != 'all')
          .toList(growable: false);

  List<Channel> get allChannels => _channelService.channels;

  /// Channels matching the currently selected languages.
  List<Channel> get filteredChannels => ChannelRanking.current(
        preferredLanguages: _state.selectedLanguages,
      ).channels(_matchingChannels);

  List<Channel> get _matchingChannels {
    final selected = _state.selectedLanguages
        .map((c) => LanguageMeta.canonicalCode(c))
        .toSet();
    return _channelService.channels.where((channel) {
      final keys = channelLanguageKeys(channel.languageCodes);
      return keys.isEmpty && channel.languages == null
          ? selected.contains('en')
          : keys.any(selected.contains);
    }).toList(growable: false);
  }

  /// Full catalog for the shared picker, which retains the current version.
  List<BibleVersionMeta> get bibleCatalog =>
      BibleDownloadManager.availableVersions().toList(growable: false);

  /// All Bible translations matching the currently selected languages.
  List<BibleVersionMeta> get availableBibles =>
      OnboardingBibleVersionResolver.availableForLanguages(
        _state.selectedLanguages,
        includeEnglishFallback: false,
      );

  /// Initializes channel & font catalog preloading, pre-fills existing local
  /// preferences, and checks returning-user cloud state when signed out on entry.
  Future<void> initialize() async {
    await _preferenceService.initialize();
    await _prefillFromLocalStorage();
    _prefillFromPreferences(_preferenceService.preferences);

    final channelsFuture = _loadChannels();
    _inFlightChannelsLoad = channelsFuture;
    unawaited(channelsFuture);
    unawaited(_loadFontCatalog());

    if (_authService.isAuthenticated && _wasSignedOutOnEntry) {
      await checkReturningUser();
    }
  }

  Future<void> _loadFontCatalog() async {
    try {
      await _fontsService.loadCatalog();
    } catch (e) {
      debugPrint('Onboarding font catalog preload failed (using fallback): $e');
    }
  }

  Future<void> _prefillFromLocalStorage() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final savedSize = prefs.getDouble(ReaderAppearance.prefFontSize);
      final nextSize =
          (savedSize != null && savedSize >= 14.0 && savedSize <= 26.0)
              ? savedSize
              : _state.readerFontSize;

      final lineHeight =
          prefs.getDouble(ReaderAppearance.prefLineHeight) ?? 1.65;
      final letterSpacing =
          prefs.getDouble(ReaderAppearance.prefLetterSpacing) ?? 0;
      draftAppearance.fontSize = nextSize;
      draftAppearance.lineHeight = lineHeight;
      draftAppearance.letterSpacing = letterSpacing;
      final updatedFonts =
          Map<String, String>.from(_state.readerFontsByLanguage);
      for (final lang in _state.selectedLanguages) {
        final saved = prefs.getString(ReaderAppearance.fontPrefKey(lang));
        if (saved != null && saved.isNotEmpty) {
          updatedFonts[lang] = saved;
        }
      }
      _updateState(
        _state.copyWith(
          readerFontSize: nextSize,
          readerLineHeight: lineHeight,
          readerLetterSpacing: letterSpacing,
          readerFontsByLanguage: updatedFonts,
        ),
      );
    } catch (_) {}
  }

  void _prefillFromPreferences(UserPreference pref) {
    if (!_preferenceService.hasSavedPreferences) return;
    if (_userEditedLanguages || pref.languages.isEmpty) return;
    final restoredLanguages = pref.languages
        .map((e) => e.trim().toLowerCase())
        .where((e) => e.isNotEmpty && e != 'all')
        .toSet();
    if (restoredLanguages.isEmpty) return;
    final derivedBible = derivePrimaryBibleVersion(
      restoredLanguages,
      current: pref.primaryBibleVersionId,
    );
    final updatedFonts = _seedFontsForLanguages(
      restoredLanguages,
      _state.readerFontsByLanguage,
    );
    _updateState(
      _state.copyWith(
        selectedLanguages: restoredLanguages,
        primaryBibleVersionId: derivedBible,
        readerFontsByLanguage: updatedFonts,
        defaultPage: pref.defaultPage.isNotEmpty ? pref.defaultPage : 'feed',
      ),
    );
  }

  Map<String, String> _seedFontsForLanguages(
    Set<String> languages,
    Map<String, String> existing,
  ) {
    final next = <String, String>{};
    for (final lang in languages) {
      next[lang] = existing[lang] ??
          ScriptureThemeCatalog.getDefaultFontForLanguage(lang);
    }
    return next;
  }

  void _onAuthChanged() {
    if (_disposed || _isHandlingSignIn || !_wasSignedOutOnEntry) return;
    final userId = _authService.currentUser?.id;
    if (_authService.isAuthenticated &&
        userId != null &&
        userId != _checkedUserId &&
        _inFlightReturningCheck == null) {
      unawaited(checkReturningUser());
    }
  }

  Future<void> _loadChannels() async {
    if (_channelService.channels.isEmpty) {
      _updateState(_state.copyWith(isLoadingChannels: true));
      try {
        await _channelService.fetchChannels();
      } catch (e) {
        debugPrint(
            'Onboarding channel preload failed (continuing offline): $e');
      }
    }

    final seededIds = _seedChannelsIfNeeded(_state.selectedChannelIds);
    _updateState(
      _state.copyWith(
        isLoadingChannels: false,
        channelsLoaded: _channelService.channels.isNotEmpty,
        popularChannelsCount: math.min(
          _maxAutoFollowTotal,
          filteredChannels.length,
        ),
        selectedChannelIds: seededIds,
      ),
    );
  }

  Set<String> _seedChannelsIfNeeded(Set<String> currentSelected) {
    if (_userEditedChannels) return currentSelected;
    if (_channelService.subscribedChannelIds.isNotEmpty) {
      return Set<String>.from(_channelService.subscribedChannelIds);
    }
    final matching = _matchingChannels;
    if (matching.isEmpty) return currentSelected;
    return matching.take(_maxAutoFollowTotal).map((c) => c.id).toSet();
  }

  /// Step navigation helpers.
  void dismissWelcome() => _updateState(_state.copyWith(showWelcome: false));

  void nextStep() {
    if (_state.showWelcome) {
      dismissWelcome();
      return;
    }
    if (_state.currentStep == 5 &&
        _state.fontPage < _state.selectedLanguages.length - 1) {
      _setFontPage(_state.fontPage + 1);
      return;
    }
    if (_state.currentStep >= OnboardingState.totalSteps) return;
    _updateState(
        _state.copyWith(currentStep: _state.currentStep + 1, fontPage: -1));
  }

  void _setFontPage(int page) {
    _updateState(_state.copyWith(fontPage: page));
    if (page >= 0 && page < _state.selectedLanguages.length) {
      final code =
          LanguageMeta.canonicalCode(_state.selectedLanguages.elementAt(page));
      final id = _state.readerFontsByLanguage[code];
      if (id != null) unawaited(_prepareFont(code, id));
    }
  }

  void previousStep() {
    if (_state.currentStep == 5 && _state.fontPage >= 0) {
      _setFontPage(_state.fontPage - 1);
      return;
    }
    if (_state.currentStep <= 1) {
      _updateState(_state.copyWith(showWelcome: true));
      return;
    }
    final step = _state.currentStep - 1;
    _updateState(
        _state.copyWith(currentStep: step, fontPage: -1, showWelcome: false));
    if (step == 5 && _state.selectedLanguages.isNotEmpty) {
      _setFontPage(_state.selectedLanguages.length - 1);
    }
  }

  void jumpToStep(int step) {
    if (step < 1 || step > OnboardingState.totalSteps) return;
    _updateState(
        _state.copyWith(currentStep: step, fontPage: -1, showWelcome: false));
  }

  /// Toggles a content language chip, always preserving at least one selection,
  /// and synchronizes filtered channels, Bible translation, and reader fonts.
  bool toggleLanguage(String languageCode) {
    final normalized = languageCode.trim().toLowerCase();
    if (normalized.isEmpty || normalized == 'all') return false;

    final current = Set<String>.from(_state.selectedLanguages);
    final isAdding = !current.contains(normalized);
    if (!isAdding) {
      if (current.length <= 1) return false;
      current.remove(normalized);
    } else {
      current.add(normalized);
    }

    _userEditedLanguages = true;
    final derivedBible = derivePrimaryBibleVersion(
      current,
      current: _state.primaryBibleVersionId,
    );
    final updatedFonts = _seedFontsForLanguages(
      current,
      _state.readerFontsByLanguage,
    );

    // Sync channel selections to match the new language set.
    final canonicalSet =
        current.map((c) => LanguageMeta.canonicalCode(c)).toSet();
    final validChannels = _channelService.channels.where((channel) {
      final keys = channelLanguageKeys(channel.languageCodes);
      return keys.isEmpty && channel.languages == null
          ? canonicalSet.contains('en')
          : keys.any(canonicalSet.contains);
    }).toList(growable: false);
    final validIds = validChannels.map((c) => c.id).toSet();
    final nextChannels =
        _state.selectedChannelIds.where((id) => validIds.contains(id)).toSet();
    if (isAdding && !_userEditedChannels) {
      final addedCanonical = LanguageMeta.canonicalCode(normalized);
      final langMatches = validChannels
          .where((c) {
            final keys = channelLanguageKeys(c.languageCodes);
            return keys.isEmpty && c.languages == null
                ? addedCanonical == 'en'
                : keys.contains(addedCanonical);
          })
          .take(_maxAutoFollowPerLanguage)
          .map((c) => c.id);
      nextChannels.addAll(langMatches);
    }

    _updateState(
      _state.copyWith(
        selectedLanguages: current,
        selectedChannelIds: nextChannels,
        primaryBibleVersionId: derivedBible,
        readerFontsByLanguage: updatedFonts,
        popularChannelsCount:
            math.min(_maxAutoFollowTotal, validChannels.length),
        errorMessage: null,
      ),
    );
    return true;
  }

  /// Toggles follow state for a single channel in Step 3.
  void toggleChannel(String channelId) {
    _userEditedChannels = true;
    final next = Set<String>.from(_state.selectedChannelIds);
    if (!next.add(channelId)) {
      next.remove(channelId);
    }
    _updateState(_state.copyWith(selectedChannelIds: next));
  }

  /// Toggles all currently filtered channels (follow all / clear all).
  void toggleAllFilteredChannels() {
    _userEditedChannels = true;
    final matchingIds = filteredChannels.map((c) => c.id).toSet();
    if (matchingIds.isEmpty) return;
    final allSelected =
        matchingIds.every((id) => _state.selectedChannelIds.contains(id));
    final next = Set<String>.from(_state.selectedChannelIds);
    if (allSelected) {
      next.removeAll(matchingIds);
    } else {
      next.addAll(matchingIds);
    }
    _updateState(_state.copyWith(selectedChannelIds: next));
  }

  /// Selects a primary Bible version in Step 4.
  void selectPrimaryBible(String versionId) {
    if (_state.isSaving || versionId.trim().isEmpty) return;
    _updateState(_state.copyWith(primaryBibleVersionId: versionId));
  }

  /// Selects a reader font for [languageCode] in Step 5 and pre-resolves it.
  void selectReaderFont(String languageCode, String fontId) {
    final canonical = LanguageMeta.canonicalCode(languageCode);
    final next = Map<String, String>.from(_state.readerFontsByLanguage);
    next[canonical] = fontId;
    _updateState(_state.copyWith(readerFontsByLanguage: next));
    unawaited(_prepareFont(canonical, fontId));
  }

  Future<void> _prepareFont(String code, String id) async {
    final request = ++_fontRequest;
    _updateState(_state.copyWith(fontLoadStatus: 'loading'));
    bool ready;
    try {
      ready = await _fontsService.ensureResolved(id, code);
    } catch (_) {
      ready = false;
    }
    if (_disposed || request != _fontRequest) return;
    _updateState(_state.copyWith(fontLoadStatus: ready ? 'ready' : 'failed'));
  }

  void retryReaderFont() {
    if (_state.fontPage < 0 ||
        _state.fontPage >= _state.selectedLanguages.length) return;
    final code = LanguageMeta.canonicalCode(
        _state.selectedLanguages.elementAt(_state.fontPage));
    final id = _state.readerFontsByLanguage[code];
    if (id != null) unawaited(_prepareFont(code, id));
  }

  /// Updates the global reader text size (clamped 14..26sp).
  void setReaderFontSize(double size) {
    final clamped = size.clamp(14.0, 26.0);
    draftAppearance.fontSize = clamped;
    _updateState(_state.copyWith(readerFontSize: clamped));
  }

  void setReaderLineHeight(double value) {
    draftAppearance.lineHeight = value;
    _updateState(_state.copyWith(readerLineHeight: value));
  }

  void setReaderLetterSpacing(double value) {
    draftAppearance.letterSpacing = value;
    _updateState(_state.copyWith(readerLetterSpacing: value));
  }

  /// Stage appearance changes until setup completes.
  Future<void> setThemeMode(String mode) async {
    if (!{'light', 'dark', 'amoled'}.contains(mode)) return;
    _updateState(_state.copyWith(themeMode: mode));
  }

  Future<void> setAccentColor(AppColorTheme accent) async {
    _updateState(_state.copyWith(accentColor: accent));
  }

  Future<void> _applyTheme() async {
    final service = _themeService;
    if (service == null) return;
    await service.setAmoled(false);
    await service.setThemeMode(
      _state.themeMode == 'light' ? ThemeMode.light : ThemeMode.dark,
    );
    if (_state.themeMode == 'amoled') await service.setAmoled(true);
    await service.setColorTheme(_state.accentColor);
  }

  /// Updates the default start page (`'feed' | 'bible' | 'audio'`).
  void setDefaultPage(String page) {
    _updateState(_state.copyWith(defaultPage: page));
  }

  /// Derives the primary Bible version from [languages], retaining a current
  /// version only while its language remains selected.
  static String derivePrimaryBibleVersion(
    Set<String> languages, {
    String? current,
  }) {
    return OnboardingBibleVersionResolver.resolve(
      languages,
      currentVersionId: current,
    );
  }

  /// Triggers Google Sign-In and immediately checks whether the signed-in user
  /// already completed onboarding in the cloud.
  Future<bool> signInWithGoogle() async {
    if (_state.isBusy) return false;
    _isHandlingSignIn = true;
    _updateState(_state.copyWith(isSigningIn: true, errorMessage: null));

    try {
      final user = await _authService.signInWithGoogle();
      if (user == null) {
        _updateState(
          _state.copyWith(
            isSigningIn: false,
            errorMessage: _authService.lastError,
          ),
        );
        return false;
      }

      _checkedUserId = user.id;
      await _performReturningUserCheck();
      _updateState(_state.copyWith(isSigningIn: false));
      return true;
    } catch (e) {
      debugPrint('Onboarding Google sign-in error: $e');
      _updateState(
        _state.copyWith(
          isSigningIn: false,
          errorMessage: 'Sign-in failed. You can still start exploring.',
        ),
      );
      return false;
    } finally {
      _isHandlingSignIn = false;
    }
  }

  /// Signs out from Step 1 when already signed in.
  Future<void> signOut() async {
    if (_state.isBusy) return;
    await _authService.signOut();
  }

  /// Checks cloud preferences and subscriptions for an authenticated user and
  /// signals immediate navigation if `hasCompletedOnboarding == true`.
  Future<void> checkReturningUser() {
    if (!_authService.isAuthenticated) return Future.value();
    if (_inFlightReturningCheck != null) return _inFlightReturningCheck!;

    final future = _performReturningUserCheck();
    _inFlightReturningCheck = future;
    return future.whenComplete(() {
      if (identical(_inFlightReturningCheck, future)) {
        _inFlightReturningCheck = null;
      }
    });
  }

  Future<void> _performReturningUserCheck() async {
    _checkedUserId = _authService.currentUser?.id;
    _updateState(_state.copyWith(isCheckingReturningUser: true));

    try {
      final pref = await _preferenceService.fetchPreferences(
        auth: _authService,
      );
      await _channelService.loadSubscriptions();

      if (_wasSignedOutOnEntry && pref.hasCompletedOnboarding) {
        await _preferenceService.markOnboardingComplete(
          auth: _authService,
          syncWithBackend: false,
        );
        _updateState(
          _state.copyWith(
            isCheckingReturningUser: false,
            isReturningUser: true,
            pendingNavigationRoute: _preferenceService.defaultRoutePath,
          ),
        );
        return;
      }

      _prefillFromPreferences(pref);
    } catch (e) {
      debugPrint('Error checking returning user onboarding state: $e');
    }

    _updateState(_state.copyWith(isCheckingReturningUser: false));
  }

  /// Completes onboarding: persists channels, per-language reader fonts, theme,
  /// and [UserPreference], then emits [pendingNavigationRoute] directly to the
  /// configured start page (`/feed` Videos by default).
  Future<bool> startExploring() async {
    if (_state.isSaving) return false;
    _updateState(_state.copyWith(isSaving: true, errorMessage: null));

    try {
      final languages = _state.selectedLanguages.isEmpty
          ? const {'en'}
          : _state.selectedLanguages;
      final primaryBible = derivePrimaryBibleVersion(
        languages,
        current: _state.primaryBibleVersionId,
      );

      if (primaryBible.isNotEmpty) {
        final meta = BibleDownloadManager.getMeta(primaryBible);
        if (BibleDownloadManager.canDownload(meta)) {
          _preparingBible = meta;
          notifyListeners();
          final bool installed;
          try {
            installed = await _prepareBible(meta);
          } catch (e) {
            debugPrint('Onboarding Bible install failed: $e');
            if (!_disposed) _showBibleSetupFailure(meta);
            return false;
          }
          if (_disposed) return false;
          if (!installed) {
            _showBibleSetupFailure(meta);
            return false;
          }
        }
      }

      if (_channelService.channels.isEmpty && _inFlightChannelsLoad != null) {
        try {
          await _inFlightChannelsLoad!.timeout(
            const Duration(seconds: 2),
            onTimeout: () {},
          );
        } catch (e) {
          debugPrint('Onboarding channel preload wait failed (continuing): $e');
        }
      }

      final targetChannels = _userEditedChannels
          ? _state.selectedChannelIds
          : _seedChannelsIfNeeded(_state.selectedChannelIds);
      if (targetChannels.isNotEmpty || _userEditedChannels) {
        await _channelService.saveChannelSelections(
          {..._channelService.subscribedChannelIds},
          targetChannels,
        );
      }

      // Persist per-language reader fonts & global reader font size.
      await _persistReaderFontPreferences(languages);
      await _applyTheme();

      final prefThemeMode =
          _state.themeMode == 'amoled' ? 'dark' : _state.themeMode;
      final UserPreference finalPref = _preferenceService.preferences.copyWith(
        languages: languages.toList(growable: false),
        primaryBibleVersionId: primaryBible,
        themeMode: prefThemeMode,
        accentColor: _state.accentColor.id,
        defaultPage: _state.defaultPage,
        hasCompletedOnboarding: true,
      );

      await _preferenceService.savePreferences(
        finalPref,
        auth: _authService,
        syncAll: _authService.isAuthenticated,
      );

      await HelpTourController.instance.markFirstRunTourPending();
      try {
        final prefs = await SharedPreferences.getInstance();
        final info = await PackageInfo.fromPlatform();
        await WhatsNewPreferences(prefs).markSeen(info.version);
      } catch (_) {
        // Non-fatal in unit tests where PackageInfo platform channel is absent.
      }

      _preparingBible = null;
      _updateState(
        _state.copyWith(
          isSaving: false,
          primaryBibleVersionId: primaryBible,
          pendingNavigationRoute: _preferenceService.defaultRoutePath,
        ),
      );
      return true;
    } catch (e) {
      debugPrint('Error completing onboarding: $e');
      _preparingBible = null;
      _updateState(
        _state.copyWith(
          isSaving: false,
          errorMessage: 'Could not save setup. Please try again.',
        ),
      );
      return false;
    }
  }

  void _showBibleSetupFailure(BibleVersionMeta meta) {
    _preparingBible = null;
    _updateState(_state.copyWith(
      isSaving: false,
      errorMessage:
          'Could not download ${meta.name}. Check your connection and storage, then try again.',
    ));
  }

  Future<void> _persistReaderFontPreferences(Set<String> languages) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setDouble(
        ReaderAppearance.prefFontSize,
        _state.readerFontSize,
      );
      await prefs.setDouble(
          ReaderAppearance.prefLineHeight, _state.readerLineHeight);
      await prefs.setDouble(
          ReaderAppearance.prefLetterSpacing, _state.readerLetterSpacing);
      final primaryLang = languages.first;
      for (final lang in languages) {
        final canonical = LanguageMeta.canonicalCode(lang);
        final fontId = _state.readerFontsByLanguage[canonical] ??
            _state.readerFontsByLanguage[lang] ??
            ScriptureThemeCatalog.getDefaultFontForLanguage(canonical);
        await prefs.setString(ReaderAppearance.fontPrefKey(canonical), fontId);
        if (lang == primaryLang) {
          await prefs.setString(ReaderAppearance.prefFontFamily, fontId);
        }
        unawaited(
          _fontsService
              .ensureResolved(fontId, canonical)
              .catchError((_) => false),
        );
      }
    } catch (e) {
      debugPrint('Failed to persist reader font preferences: $e');
    }
  }

  /// Marks any pending navigation route as handled by the view.
  void consumeNavigation() {
    if (_state.pendingNavigationRoute == null) return;
    _updateState(_state.copyWith(pendingNavigationRoute: null));
  }

  /// Clears any displayed error banner.
  void clearError() {
    if (_state.errorMessage == null) return;
    _updateState(_state.copyWith(errorMessage: null));
  }

  void _updateState(OnboardingState next) {
    if (_disposed || next == _state) return;
    _state = next;
    notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    draftAppearance.dispose();
    _authService.removeListener(_onAuthChanged);
    super.dispose();
  }
}
