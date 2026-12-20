import 'dart:async';

import 'package:flutter/material.dart';

import '../../../shared/ui/widgets/rounded_action_button.dart';
import '../../../shared/services/reader_fonts_service.dart';

import 'package:go_router/go_router.dart';

import '../../../core/config/app_config.dart';
import '../../../core/dimens.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/services/user_preference_service.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/theme/theme_service.dart';
import '../../../shared/ui/language_meta.dart';
import '../../auth/auth_service.dart';
import '../../channels/channel_service.dart';
import '../controllers/onboarding_controller.dart';
import '../../engines/scripture/models/bible_version_meta.dart';
import '../../engines/scripture/services/bible_download_manager.dart';
import '../widgets/onboarding_bible_version_step.dart';
import '../widgets/onboarding_channels_card.dart';
import '../widgets/onboarding_expanded_rail.dart';
import '../widgets/onboarding_google_signin_card.dart';
import '../widgets/onboarding_language_selector.dart';
import '../widgets/onboarding_primary_cta.dart';
import '../widgets/onboarding_reader_fonts_step.dart';
import '../widgets/onboarding_stepper_header.dart';
import '../widgets/onboarding_theme_step.dart';
import '../widgets/onboarding_welcome_header.dart';

/// 6-step responsive onboarding flow:
/// 1. Login -> 2. Languages -> 3. Channels -> 4. Bible Version ->
/// 5. Reader Fonts -> 6. Theme & Home.
class OnboardingScreen extends StatefulWidget {
  final AuthService authService;
  final ReaderFontsService? fontsService;
  final ThemeService themeService;
  final ChannelService? channelService;
  final UserPreferenceService? preferenceService;
  final Future<bool> Function(BibleVersionMeta)? prepareBible;

  const OnboardingScreen({
    super.key,
    required this.authService,
    this.fontsService,
    required this.themeService,
    this.channelService,
    this.preferenceService,
    this.prepareBible,
  });

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  late final OnboardingController _controller;

  @override
  void initState() {
    super.initState();
    _controller = OnboardingController(
      authService: widget.authService,
      showWelcome: true,
      fontsService: widget.fontsService,
      channelService: widget.channelService,
      preferenceService: widget.preferenceService,
      prepareBible: widget.prepareBible,
      themeService: widget.themeService,
    );
    _controller.addListener(_onControllerChanged);
    unawaited(_controller.initialize());
  }

  @override
  void dispose() {
    _controller.removeListener(_onControllerChanged);
    _controller.dispose();
    super.dispose();
  }

  void _onControllerChanged() {
    final route = _controller.state.pendingNavigationRoute;
    if (route == null || !mounted) return;
    _controller.consumeNavigation();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      GoRouter.maybeOf(context)?.go(route);
    });
  }

  void _handleLanguageTap(String code) {
    final changed = _controller.toggleLanguage(code);
    if (!changed && mounted) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          const SnackBar(content: Text('At least one language is required.')),
        );
    }
  }

  String _selectedLanguageNames(Set<String> codes) {
    final names = <String>[];
    for (final lang in _controller.availableLanguages) {
      if (codes.contains(lang.code.toLowerCase())) {
        names.add(lang.englishName);
      }
    }
    return names.isEmpty ? 'English' : names.join(', ');
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final screenClass = ScreenClass.of(context);
    final isExpanded = screenClass == ScreenClass.expanded;

    return AnimatedBuilder(
      animation: Listenable.merge([
        _controller,
        widget.authService,
        widget.themeService,
      ]),
      builder: (context, _) {
        final state = _controller.state;
        if (state.showWelcome) {
          return Scaffold(
            body: OnboardingWelcomeHeader(
              onContinue: _controller.dismissWelcome,
            ),
          );
        }
        if (state.currentStep == 1) {
          return PopScope(
            canPop: false,
            onPopInvokedWithResult: (didPop, _) {
              if (!didPop) _controller.previousStep();
            },
            child: Scaffold(
              body: OnboardingBrandSurface(
                child: Column(
                  children: [
                    Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: AppDimens.md,
                      ),
                      child: Row(
                        children: [
                          Image.asset('assets/logo.png', height: 32, width: 32),
                          const SizedBox(width: AppDimens.sm),
                          Expanded(
                            child: Text(
                              AppConfig.appName,
                              overflow: TextOverflow.ellipsis,
                              style: Theme.of(context).textTheme.titleMedium
                                  ?.copyWith(
                                    color: PromoPosterPalette.cream,
                                    fontWeight: FontWeight.bold,
                                  ),
                            ),
                          ),
                          Text(
                            'Step 1 of 6',
                            style: Theme.of(context).textTheme.bodySmall
                                ?.copyWith(color: PromoPosterPalette.roseLight),
                          ),
                          RoundedActionButton(
                            variant: RoundedActionVariant.text,
                            onPressed: state.isBusy
                                ? null
                                : _controller.startExploring,
                            child: const Text('Skip'),
                          ),
                        ],
                      ),
                    ),
                    LinearProgressIndicator(
                      value: 1 / 6,
                      color: PromoPosterPalette.cream,
                      backgroundColor: PromoPosterPalette.bannerTop,
                    ),
                    Expanded(
                      child: Center(
                        child: SingleChildScrollView(
                          padding: const EdgeInsets.all(AppDimens.lg),
                          child: ConstrainedBox(
                            constraints: const BoxConstraints(maxWidth: 320),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                OnboardingGoogleSignInCard(
                                  user: widget.authService.currentUser,
                                  isLoading:
                                      widget.authService.isLoading ||
                                      state.isSigningIn,
                                  isCheckingReturningUser:
                                      state.isCheckingReturningUser,
                                  onSignInPressed: _controller.signInWithGoogle,
                                  onSignOutPressed: _controller.signOut,
                                ),
                                const SizedBox(height: AppDimens.sm),
                                RoundedActionButton(
                                  variant: RoundedActionVariant.text,
                                  onPressed: state.isBusy
                                      ? null
                                      : _controller.nextStep,
                                  child: Text(
                                    widget.authService.currentUser == null
                                        ? 'Continue as guest'
                                        : 'Continue',
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                    RoundedActionButton(
                      variant: RoundedActionVariant.text,
                      onPressed: state.isBusy ? null : _controller.previousStep,
                      child: const Text('Back'),
                    ),
                  ],
                ),
              ),
            ),
          );
        }
        final preparing = _controller.preparingBible;
        if (preparing != null) return _BibleSetupPage(version: preparing);

        return PopScope(
          canPop: state.currentStep <= 1,
          onPopInvokedWithResult: (didPop, _) {
            if (!didPop && state.currentStep > 1) {
              _controller.previousStep();
            }
          },
          child: Scaffold(
            backgroundColor: tokens.background,
            appBar: isExpanded
                ? null
                : AppBar(
                    automaticallyImplyLeading: false,
                    elevation: 0,
                    backgroundColor: tokens.background,
                    titleSpacing: AppDimens.lg,
                    title: Row(
                      children: [
                        Image.asset(
                          'assets/logo.png',
                          height: 26,
                          fit: BoxFit.contain,
                          errorBuilder: (_, __, ___) => Icon(
                            Icons.menu_book_rounded,
                            color: context.primary,
                          ),
                        ),
                        const SizedBox(width: AppDimens.sm),
                        Flexible(
                          child: Text(
                            AppConfig.appName,
                            overflow: TextOverflow.ellipsis,
                            style: Theme.of(context).textTheme.titleMedium
                                ?.copyWith(
                                  fontWeight: FontWeight.bold,
                                  color: tokens.onSurface,
                                ),
                          ),
                        ),
                      ],
                    ),
                    actions: [
                      Center(
                        child: Text(
                          MediaQuery.sizeOf(context).width < 360
                              ? '${state.currentStep}/${OnboardingState.totalSteps}'
                              : 'Step ${state.currentStep} of ${OnboardingState.totalSteps}',
                          style: Theme.of(context).textTheme.bodySmall
                              ?.copyWith(color: tokens.onSurfaceMuted),
                        ),
                      ),
                      const SizedBox(width: AppDimens.xs),
                      Padding(
                        padding: const EdgeInsets.only(right: AppDimens.sm),
                        child: RoundedActionButton(
                          variant: RoundedActionVariant.text,
                          onPressed:
                              (state.isSaving || state.isCheckingReturningUser)
                              ? null
                              : _controller.startExploring,
                          child: const Text('Skip'),
                        ),
                      ),
                    ],
                  ),
            body: isExpanded
                ? _buildExpandedBody(context, state)
                : _buildCompactOrMediumBody(context, state, screenClass),
          ),
        );
      },
    );
  }

  Widget _buildCompactOrMediumBody(
    BuildContext context,
    OnboardingState state,
    ScreenClass screenClass,
  ) {
    final tokens = context.tokens;

    return Column(
      children: [
        OnboardingStepperHeader(
          currentStep: state.currentStep,
          onJumpToStep: _controller.jumpToStep,
        ),
        Expanded(
          child: MaxWidthBox(
            maxWidth: 640,
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(AppDimens.lg),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (state.errorMessage != null) ...[
                    _ErrorBanner(
                      message: state.errorMessage!,
                      onDismiss: _controller.clearError,
                    ),
                    const SizedBox(height: AppDimens.md),
                  ],
                  _buildStepContent(context, state),
                ],
              ),
            ),
          ),
        ),
        Container(
          width: double.infinity,
          padding: const EdgeInsets.symmetric(
            horizontal: AppDimens.lg,
            vertical: AppDimens.md,
          ),
          decoration: BoxDecoration(
            color: tokens.surface,
            border: Border(top: BorderSide(color: tokens.surfaceBorder)),
          ),
          child: SafeArea(
            top: false,
            child: MaxWidthBox(
              maxWidth: screenClass == ScreenClass.medium ? 600 : 640,
              child: OnboardingPrimaryCta(
                currentStep: state.currentStep,
                totalSteps: OnboardingState.totalSteps,
                isSaving: state.isSaving,
                isDisabled:
                    state.isCheckingReturningUser ||
                    (state.currentStep == 5 &&
                        state.fontPage >= 0 &&
                        state.fontLoadStatus != 'ready'),
                onBack: state.currentStep > 1 ? _controller.previousStep : null,
                onNextOrFinish: state.currentStep >= OnboardingState.totalSteps
                    ? _controller.startExploring
                    : _controller.nextStep,
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildExpandedBody(BuildContext context, OnboardingState state) {
    final tokens = context.tokens;
    final primaryLang = state.selectedLanguages.isNotEmpty
        ? LanguageMeta.canonicalCode(state.selectedLanguages.first)
        : 'en';
    final primaryFont = state.readerFontsByLanguage[primaryLang] ?? 'Default';

    return SafeArea(
      child: Row(
        children: [
          OnboardingExpandedRail(
            currentStep: state.currentStep,
            languageNames: _selectedLanguageNames(state.selectedLanguages),
            followedChannelsCount: state.selectedChannelIds.length,
            primaryBibleId: state.primaryBibleVersionId,
            activeFontLabel: '$primaryFont · ${state.readerFontSize.round()}sp',
            themeModeLabel: state.themeMode.toUpperCase(),
            onJumpToStep: _controller.jumpToStep,
          ),
          Expanded(
            child: Column(
              children: [
                Expanded(
                  child: Center(
                    child: SingleChildScrollView(
                      padding: const EdgeInsets.all(AppDimens.xl),
                      child: MaxWidthBox(
                        maxWidth: 620,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            if (state.errorMessage != null) ...[
                              _ErrorBanner(
                                message: state.errorMessage!,
                                onDismiss: _controller.clearError,
                              ),
                              const SizedBox(height: AppDimens.md),
                            ],
                            _buildStepContent(context, state),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppDimens.xl,
                    vertical: AppDimens.md,
                  ),
                  decoration: BoxDecoration(
                    color: tokens.surface,
                    border: Border(
                      top: BorderSide(color: tokens.surfaceBorder),
                    ),
                  ),
                  child: MaxWidthBox(
                    maxWidth: 620,
                    child: Row(
                      children: [
                        Flexible(
                          child: RoundedActionButton(
                            variant: RoundedActionVariant.text,
                            onPressed:
                                (state.isSaving ||
                                    state.isCheckingReturningUser)
                                ? null
                                : _controller.startExploring,
                            child: const Text('Skip with defaults'),
                          ),
                        ),
                        const SizedBox(width: AppDimens.md),
                        Expanded(
                          child: Align(
                            alignment: Alignment.centerRight,
                            child: ConstrainedBox(
                              constraints: const BoxConstraints(maxWidth: 280),
                              child: OnboardingPrimaryCta(
                                currentStep: state.currentStep,
                                totalSteps: OnboardingState.totalSteps,
                                isSaving: state.isSaving,
                                isDisabled:
                                    state.isCheckingReturningUser ||
                                    (state.currentStep == 5 &&
                                        state.fontPage >= 0 &&
                                        state.fontLoadStatus != 'ready'),
                                onBack: state.currentStep > 1
                                    ? _controller.previousStep
                                    : null,
                                onNextOrFinish:
                                    state.currentStep >=
                                        OnboardingState.totalSteps
                                    ? _controller.startExploring
                                    : _controller.nextStep,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStepContent(BuildContext context, OnboardingState state) {
    final languageNames = _selectedLanguageNames(state.selectedLanguages);
    switch (state.currentStep) {
      case 1:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const SizedBox.shrink(),
            const SizedBox(height: AppDimens.lg),
            OnboardingGoogleSignInCard(
              user: widget.authService.currentUser,
              isLoading: widget.authService.isLoading || state.isSigningIn,
              isCheckingReturningUser: state.isCheckingReturningUser,
              onSignInPressed: _controller.signInWithGoogle,
              onSignOutPressed: _controller.signOut,
            ),
          ],
        );
      case 2:
        return OnboardingLanguageSelector(
          languages: _controller.availableLanguages,
          selectedLanguages: state.selectedLanguages,
          onToggleLanguage: _handleLanguageTap,
        );
      case 3:
        return OnboardingChannelsCard(
          channels: _controller.allChannels,
          bulkChannelIds: _controller.filteredChannels.map((c) => c.id).toSet(),
          preferredLanguages: state.selectedLanguages,
          account: widget.authService.currentUser?.email,
          selectedChannelIds: state.selectedChannelIds,
          languageNames: languageNames,
          isLoading: state.isLoadingChannels,
          onToggleChannel: _controller.toggleChannel,
          onToggleAll: _controller.toggleAllFilteredChannels,
        );
      case 4:
        return OnboardingBibleVersionStep(
          bibles: _controller.bibleCatalog,
          selectedBibleId: state.primaryBibleVersionId,
          languages: state.selectedLanguages.toList(),
          onSelectBible: _controller.selectPrimaryBible,
        );
      case 5:
        return OnboardingReaderFontsStep(
          selectedLanguages: state.selectedLanguages,
          selectedFontsByLanguage: state.readerFontsByLanguage,
          appearance: _controller.draftAppearance,
          fontPage: state.fontPage,
          fontLoadStatus: state.fontLoadStatus,
          onSelectFont: _controller.selectReaderFont,
          onFontSizeChanged: _controller.setReaderFontSize,
          onLineHeightChanged: _controller.setReaderLineHeight,
          onLetterSpacingChanged: _controller.setReaderLetterSpacing,
          onRetry: _controller.retryReaderFont,
        );
      case 6:
      default:
        return OnboardingThemeStep(
          themeMode: state.themeMode,
          accentColor: state.accentColor,
          defaultPage: state.defaultPage,
          onThemeModeChanged: _controller.setThemeMode,
          onAccentChanged: _controller.setAccentColor,
          onDefaultPageChanged: _controller.setDefaultPage,
        );
    }
  }
}

class _ErrorBanner extends StatelessWidget {
  final String message;
  final VoidCallback onDismiss;

  const _ErrorBanner({required this.message, required this.onDismiss});

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(
        horizontal: AppDimens.md,
        vertical: AppDimens.sm,
      ),
      decoration: BoxDecoration(
        color: colorScheme.errorContainer,
        borderRadius: BorderRadius.circular(AppDimens.radiusMd),
      ),
      child: Row(
        children: [
          Icon(
            Icons.error_outline_rounded,
            size: 18,
            color: colorScheme.onErrorContainer,
          ),
          const SizedBox(width: AppDimens.sm),
          Expanded(
            child: Text(
              message,
              style: textTheme.bodyMedium?.copyWith(
                fontSize: 13,
                color: colorScheme.onErrorContainer,
              ),
            ),
          ),
          RoundedActionButton(
            variant: RoundedActionVariant.icon,
            tooltip: 'Dismiss error',
            onPressed: onDismiss,
            child: const Icon(Icons.close_rounded),
          ),
        ],
      ),
    );
  }
}

class _BibleSetupPage extends StatelessWidget {
  const _BibleSetupPage({required this.version});

  final BibleVersionMeta version;

  @override
  Widget build(BuildContext context) {
    final downloads = BibleDownloadManager();
    final tokens = context.tokens;
    final text = Theme.of(context).textTheme;
    return PopScope(
      canPop: false,
      child: Scaffold(
        backgroundColor: tokens.background,
        body: SafeArea(
          child: Center(
            child: MaxWidthBox(
              maxWidth: 440,
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(AppDimens.lg),
                child: ListenableBuilder(
                  listenable: downloads,
                  builder: (context, _) {
                    final id = version.id;
                    final preparing = downloads.isPreparing(id);
                    final fraction =
                        !preparing &&
                            downloads.isDownloading(id) &&
                            !downloads.isIndeterminate(id)
                        ? downloads.getProgress(id)
                        : null;
                    return Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          'Setting up your Bible',
                          textAlign: TextAlign.center,
                          style: text.titleLarge?.copyWith(
                            color: tokens.onSurface,
                          ),
                        ),
                        const SizedBox(height: AppDimens.sm),
                        Text(
                          preparing
                              ? 'Preparing ${version.name}…'
                              : 'Downloading ${version.name}…',
                          textAlign: TextAlign.center,
                          style: text.bodyMedium?.copyWith(
                            color: tokens.onSurfaceMuted,
                          ),
                        ),
                        const SizedBox(height: AppDimens.lg),
                        LinearProgressIndicator(
                          value: fraction,
                          semanticsLabel: 'Bible download progress',
                        ),
                      ],
                    );
                  },
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
