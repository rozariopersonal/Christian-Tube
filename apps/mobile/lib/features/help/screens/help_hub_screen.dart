import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/dimens.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/services/user_preference_service.dart';
import '../../../core/theme/app_tokens.dart';
import '../../feedback/widgets/voice_feedback_sheet.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../whats_new/screens/whats_new_screen.dart';
import '../../whats_new/services/whats_new_service.dart';
import '../controllers/help_hub_controller.dart';
import '../controllers/help_tour_controller.dart';
import '../l10n/help_strings.dart';
import '../l10n/help_strings_resolver.dart';
import '../models/tour_models.dart';

/// Layer 3 Help & Quick Guides Hub screen offering language switching, live
/// guide search, interactive tour launchers, expandable feature guides, and
/// feedback entry.
class HelpHubScreen extends StatefulWidget {
  final HelpTourController? tourController;
  final HelpHubController? hubController;
  final void Function(BuildContext context)? onOpenFeedback;
  final void Function(String route, {required bool usePush})? onNavigate;

  const HelpHubScreen({
    super.key,
    this.tourController,
    this.hubController,
    this.onOpenFeedback,
    this.onNavigate,
  });

  @override
  State<HelpHubScreen> createState() => _HelpHubScreenState();
}

class _HelpHubScreenState extends State<HelpHubScreen> {
  late HelpTourController _tourController;
  late HelpHubController _hubController;
  late bool _ownsHubController;
  late final TextEditingController _searchController;

  @override
  void initState() {
    super.initState();
    _tourController = widget.tourController ?? HelpTourController.instance;
    if (widget.hubController != null) {
      _hubController = widget.hubController!;
      _ownsHubController = false;
    } else {
      _hubController = HelpHubController();
      _ownsHubController = true;
    }
    _searchController = TextEditingController(
      text: _hubController.state.searchQuery,
    );
  }

  @override
  void didUpdateWidget(covariant HelpHubScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.tourController != widget.tourController) {
      _tourController = widget.tourController ?? HelpTourController.instance;
    }
    if (oldWidget.hubController != widget.hubController) {
      if (_ownsHubController) {
        _hubController.dispose();
      }
      if (widget.hubController != null) {
        _hubController = widget.hubController!;
        _ownsHubController = false;
      } else {
        _hubController = HelpHubController();
        _ownsHubController = true;
      }
      _searchController.text = _hubController.state.searchQuery;
    }
  }

  @override
  void dispose() {
    _searchController.dispose();
    if (_ownsHubController) {
      _hubController.dispose();
    }
    super.dispose();
  }

  void _navigate(BuildContext context, String route, {required bool usePush}) {
    final customNavigate = widget.onNavigate;
    if (customNavigate != null) {
      customNavigate(route, usePush: usePush);
      return;
    }
    if (usePush) {
      context.push(route);
    } else {
      context.go(route);
    }
  }

  void _launchTour(BuildContext context, TourId tourId) {
    _navigate(context, tourId.targetRoute, usePush: false);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _tourController.startTour(tourId);
    });
  }

  List<String>? _safePreferredLanguages() {
    try {
      return UserPreferenceService.instance.preferences.languages;
    } catch (_) {
      return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final screenClass = ScreenClass.of(context);

    return ListenableBuilder(
      listenable: Listenable.merge(<Listenable>[
        _tourController,
        _hubController,
      ]),
      builder: (context, _) {
        final activeLangCode = HelpStringsResolver.resolveLanguageCode(
          overrideLangCode: _tourController.state.langOverride,
          deviceLocale: Localizations.maybeLocaleOf(context),
          preferredContentLanguages: _safePreferredLanguages(),
        );
        final strings = HelpStringsResolver.forCode(activeLangCode);
        final hubState = _hubController.state;
        final guides = _hubController.filteredGuides(strings);

        return Scaffold(
          backgroundColor: tokens.background,
          appBar: AppBar(
            automaticallyImplyLeading: false,
            backgroundColor: tokens.background,
            surfaceTintColor: tokens.background,
            titleSpacing: AppDimens.lg,
            title: Text(strings.helpTitle),
          ),
          body: MaxWidthBox(
            maxWidth: 1080,
            child: ListView(
              padding: EdgeInsets.fromLTRB(
                AppDimens.lg,
                AppDimens.md,
                AppDimens.lg,
                AppDimens.md + MediaQuery.paddingOf(context).bottom + 16,
              ),
              children: <Widget>[
                _LanguagePillBar(
                  activeCode: activeLangCode,
                  onSelected: (code) => _tourController.setLangOverride(code),
                ),
                const SizedBox(height: AppDimens.md),
                _SearchField(
                  controller: _searchController,
                  hintText: strings.searchPlaceholder,
                  hasQuery: hubState.searchQuery.isNotEmpty,
                  onChanged: _hubController.setSearchQuery,
                  onClear: () {
                    _searchController.clear();
                    _hubController.setSearchQuery('');
                  },
                ),
                const SizedBox(height: AppDimens.xl),
                _SectionHeading(text: strings.toursHeading),
                const SizedBox(height: AppDimens.sm),
                _GuidedToursSection(
                  strings: strings,
                  onLaunchTour: (tourId) => _launchTour(context, tourId),
                ),
                const SizedBox(height: AppDimens.xl),
                _SectionHeading(text: strings.guidesHeading),
                const SizedBox(height: AppDimens.sm),
                if (guides.isEmpty)
                  _EmptySearchCard(message: strings.noSearchResults)
                else
                  ...guides.map((spec) {
                    final copy = _hubController.copyForGuide(strings, spec.id);
                    final isExpanded = hubState.expandedGuideId == spec.id;
                    return Padding(
                      padding: const EdgeInsets.only(bottom: AppDimens.md),
                      child: _GuideAccordionCard(
                        copy: copy,
                        isExpanded: isExpanded,
                        onToggle: () => _hubController.toggleGuide(spec.id),
                        onTryIt: () {
                          _hubController.trackGuideTryIt(spec.id);
                          _navigate(
                            context,
                            spec.deepLinkRoute,
                            usePush: spec.usePush,
                          );
                        },
                      ),
                    );
                  }),
                SizedBox(
                  height: screenClass.isCompact ? AppDimens.sm : AppDimens.md,
                ),
                _WhatsNewEntryCard(
                  onTap: () async {
                    final prefs = await SharedPreferences.getInstance();
                    final release = await WhatsNewService(prefs).fetchRelease();
                    if (!context.mounted || release == null) return;
                    await Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) => WhatsNewScreen(
                          release: release,
                          onContinue: () => Navigator.of(context).pop(),
                          onAction: (action) {
                            Navigator.of(context).pop();
                            _navigate(context, action.route, usePush: false);
                          },
                        ),
                      ),
                    );
                  },
                ),
                SizedBox(
                  height: screenClass.isCompact ? AppDimens.sm : AppDimens.md,
                ),
                _FeedbackFooterCard(
                  title: strings.stillNeedHelpTitle,
                  subtitle: strings.stillNeedHelpSubtitle,
                  buttonLabel: strings.feedbackButtonLabel,
                  onPressed: () {
                    final handler =
                        widget.onOpenFeedback ?? VoiceFeedbackSheet.show;
                    handler(context);
                  },
                ),
                SizedBox(
                  height: theme.visualDensity == VisualDensity.compact
                      ? AppDimens.lg
                      : AppDimens.xl,
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _SectionHeading extends StatelessWidget {
  final String text;

  const _SectionHeading({required this.text});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Text(
      text,
      style: theme.textTheme.labelMedium?.copyWith(
        color: context.accent,
        fontWeight: FontWeight.w700,
        letterSpacing: 0.4,
      ),
    );
  }
}

class _LanguagePillBar extends StatelessWidget {
  final String activeCode;
  final ValueChanged<String> onSelected;

  const _LanguagePillBar({
    required this.activeCode,
    required this.onSelected,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final accent = context.accent;

    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        children: <Widget>[
          for (int i = 0; i < kHelpSupportedLanguages.length; i++) ...[
            if (i > 0) const SizedBox(width: AppDimens.sm),
            ChoiceChip(
              label: Text(kHelpSupportedLanguages[i].nativeLabel),
              selected: kHelpSupportedLanguages[i].code == activeCode,
              showCheckmark: false,
              selectedColor: accent,
              backgroundColor: tokens.surface,
              side: BorderSide(
                color: kHelpSupportedLanguages[i].code == activeCode
                    ? accent
                    : tokens.surfaceBorder,
              ),
              labelStyle: Theme.of(context).textTheme.labelMedium?.copyWith(
                    color: kHelpSupportedLanguages[i].code == activeCode
                        ? colorScheme.onPrimary
                        : tokens.onSurface,
                    fontWeight: FontWeight.w600,
                  ),
              onSelected: (_) => onSelected(kHelpSupportedLanguages[i].code),
            ),
          ],
        ],
      ),
    );
  }
}

class _SearchField extends StatelessWidget {
  final TextEditingController controller;
  final String hintText;
  final bool hasQuery;
  final ValueChanged<String> onChanged;
  final VoidCallback onClear;

  const _SearchField({
    required this.controller,
    required this.hintText,
    required this.hasQuery,
    required this.onChanged,
    required this.onClear,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);

    final border = OutlineInputBorder(
      borderRadius: BorderRadius.circular(AppDimens.radiusMd),
      borderSide: BorderSide(color: tokens.surfaceBorder),
    );

    return TextField(
      controller: controller,
      onChanged: onChanged,
      style: theme.textTheme.bodyMedium?.copyWith(color: tokens.onSurface),
      decoration: InputDecoration(
        filled: true,
        fillColor: tokens.surface,
        hintText: hintText,
        hintStyle: theme.textTheme.bodyMedium?.copyWith(
          color: tokens.onSurfaceMuted,
        ),
        prefixIcon: Icon(
          Icons.search_rounded,
          color: tokens.onSurfaceMuted,
        ),
        suffixIcon: hasQuery
            ? IconButton(
                icon: Icon(
                  Icons.close_rounded,
                  color: tokens.onSurfaceMuted,
                ),
                onPressed: onClear,
              )
            : null,
        border: border,
        enabledBorder: border,
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppDimens.radiusMd),
          borderSide: BorderSide(color: context.accent),
        ),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: AppDimens.md,
          vertical: AppDimens.md,
        ),
      ),
    );
  }
}

class _GuidedToursSection extends StatelessWidget {
  final HelpStrings strings;
  final ValueChanged<TourId> onLaunchTour;

  const _GuidedToursSection({
    required this.strings,
    required this.onLaunchTour,
  });

  @override
  Widget build(BuildContext context) {
    final textScale = MediaQuery.textScalerOf(context).scale(14.0) / 14.0;

    return LayoutBuilder(
      builder: (context, constraints) {
        final sideBySide = constraints.maxWidth >= 300 && textScale <= 1.35;

        final overviewCard = _TourLaunchCard(
          icon: Icons.play_arrow_rounded,
          title: strings.overviewTourName,
          meta: strings.overviewTourMeta,
          onTap: () => onLaunchTour(TourId.appOverview),
        );
        final bibleCard = _TourLaunchCard(
          icon: Icons.menu_book_rounded,
          title: strings.bibleTourName,
          meta: strings.bibleTourMeta,
          onTap: () => onLaunchTour(TourId.bibleStudy),
        );

        if (sideBySide) {
          return Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Expanded(child: overviewCard),
              const SizedBox(width: AppDimens.md),
              Expanded(child: bibleCard),
            ],
          );
        }

        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            overviewCard,
            const SizedBox(height: AppDimens.md),
            bibleCard,
          ],
        );
      },
    );
  }
}

class _TourLaunchCard extends StatelessWidget {
  final IconData icon;
  final String title;
  final String meta;
  final VoidCallback onTap;

  const _TourLaunchCard({
    required this.icon,
    required this.title,
    required this.meta,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final accent = context.accent;

    return Material(
      color: tokens.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppDimens.radiusLg),
        side: BorderSide(color: tokens.surfaceBorder),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(AppDimens.lg),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Container(
                padding: const EdgeInsets.all(AppDimens.sm),
                decoration: BoxDecoration(
                  color: accent.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(AppDimens.radiusMd),
                ),
                child: Icon(icon, color: accent, size: 22),
              ),
              const SizedBox(height: AppDimens.md),
              Text(
                title,
                style: theme.textTheme.titleSmall?.copyWith(
                  color: tokens.onSurface,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: AppDimens.xs),
              Text(
                meta,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: tokens.onSurfaceMuted,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _GuideAccordionCard extends StatelessWidget {
  final GuideCopy copy;
  final bool isExpanded;
  final VoidCallback onToggle;
  final VoidCallback onTryIt;

  const _GuideAccordionCard({
    required this.copy,
    required this.isExpanded,
    required this.onToggle,
    required this.onTryIt,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final accent = context.accent;

    return Material(
      color: tokens.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppDimens.radiusLg),
        side: BorderSide(color: tokens.surfaceBorder),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          InkWell(
            onTap: onToggle,
            child: Padding(
              padding: const EdgeInsets.all(AppDimens.lg),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Wrap(
                          spacing: AppDimens.sm,
                          runSpacing: AppDimens.xs,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: <Widget>[
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: AppDimens.sm,
                                vertical: AppDimens.xs,
                              ),
                              decoration: BoxDecoration(
                                color: accent.withValues(alpha: 0.14),
                                borderRadius: BorderRadius.circular(
                                  AppDimens.radiusPill,
                                ),
                              ),
                              child: Text(
                                copy.category,
                                style: theme.textTheme.labelSmall?.copyWith(
                                  color: accent,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: AppDimens.sm),
                        Row(
                          children: <Widget>[
                            Expanded(
                              child: Text(
                                copy.title,
                                style: theme.textTheme.titleSmall?.copyWith(
                                  color: tokens.onSurface,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: AppDimens.xs),
                        Text(
                          copy.summary,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: tokens.onSurfaceMuted,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: AppDimens.sm),
                  AnimatedRotation(
                    turns: isExpanded ? 0.5 : 0.0,
                    duration: const Duration(milliseconds: 200),
                    child: Icon(
                      Icons.keyboard_arrow_down_rounded,
                      color: tokens.onSurfaceMuted,
                    ),
                  ),
                ],
              ),
            ),
          ),
          if (isExpanded) ...[
            Divider(height: 1, color: tokens.surfaceBorder),
            Padding(
              padding: const EdgeInsets.all(AppDimens.lg),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  for (int i = 0; i < copy.steps.length; i++) ...[
                    if (i > 0) const SizedBox(height: AppDimens.sm),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Padding(
                          padding: const EdgeInsets.only(top: 6),
                          child: Container(
                            width: 6,
                            height: 6,
                            decoration: BoxDecoration(
                              color: accent,
                              shape: BoxShape.circle,
                            ),
                          ),
                        ),
                        const SizedBox(width: AppDimens.sm),
                        Expanded(
                          child: Text(
                            copy.steps[i],
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: tokens.onSurface,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                  const SizedBox(height: AppDimens.md),
                  FilledButton(
                    onPressed: onTryIt,
                    child: Text('${copy.ctaLabel} →'),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _EmptySearchCard extends StatelessWidget {
  final String message;

  const _EmptySearchCard({required this.message});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(AppDimens.xl),
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(AppDimens.radiusLg),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Text(
        message,
        textAlign: TextAlign.center,
        style: theme.textTheme.bodyMedium?.copyWith(
          color: tokens.onSurfaceMuted,
        ),
      ),
    );
  }
}

class _WhatsNewEntryCard extends StatelessWidget {
  final VoidCallback onTap;

  const _WhatsNewEntryCard({required this.onTap});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return Material(
      color: tokens.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: tokens.surfaceBorder),
      ),
      child: ListTile(
        onTap: onTap,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: Text(
          'What’s New',
          style: TextStyle(
            color: tokens.onSurface,
            fontWeight: FontWeight.w600,
          ),
        ),
        subtitle: Text(
          'See what changed in the latest update',
          style: TextStyle(color: tokens.onSurfaceMuted),
        ),
        trailing: Icon(
          Icons.chevron_right_rounded,
          color: tokens.onSurfaceMuted,
        ),
      ),
    );
  }
}

class _FeedbackFooterCard extends StatelessWidget {
  final String title;
  final String subtitle;
  final String buttonLabel;
  final VoidCallback onPressed;

  const _FeedbackFooterCard({
    required this.title,
    required this.subtitle,
    required this.buttonLabel,
    required this.onPressed,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(AppDimens.lg),
      decoration: BoxDecoration(
        color: tokens.surfaceVariant,
        borderRadius: BorderRadius.circular(AppDimens.radiusLg),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final isWide = constraints.maxWidth >= 360;

          final copyColumn = Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Text(
                title,
                style: theme.textTheme.titleSmall?.copyWith(
                  color: tokens.onSurface,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: AppDimens.xs),
              Text(
                subtitle,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: tokens.onSurfaceMuted,
                ),
              ),
            ],
          );

          final button = FilledButton(
            onPressed: onPressed,
            child: Text(buttonLabel),
          );

          if (isWide) {
            return Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: <Widget>[
                Expanded(child: copyColumn),
                const SizedBox(width: AppDimens.md),
                button,
              ],
            );
          }

          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              copyColumn,
              const SizedBox(height: AppDimens.md),
              button,
            ],
          );
        },
      ),
    );
  }
}
