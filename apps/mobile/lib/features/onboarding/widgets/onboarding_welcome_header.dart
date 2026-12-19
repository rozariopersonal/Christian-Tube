import 'package:flutter/material.dart';

import '../../../core/config/app_config.dart';
import '../../../core/dimens.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/widgets/rounded_action_button.dart';

class OnboardingBrandSurface extends StatelessWidget {
  const OnboardingBrandSurface({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens.copyWith(
      onSurface: PromoPosterPalette.cream,
      onSurfaceMuted: PromoPosterPalette.roseLight,
      surface: PromoPosterPalette.bannerTop,
      surfaceVariant: PromoPosterPalette.bannerTop,
      surfaceBorder: PromoPosterPalette.roseMuted,
    );
    return Theme(
      data: theme.copyWith(
        colorScheme: theme.colorScheme.copyWith(
          primary: PromoPosterPalette.cream,
          onPrimary: PromoPosterPalette.bannerTop,
          surface: PromoPosterPalette.bannerTop,
          onSurface: PromoPosterPalette.cream,
          onSurfaceVariant: PromoPosterPalette.roseLight,
        ),
        extensions: [
          ...theme.extensions.values.where((e) => e is! AppTokens),
          tokens,
        ],
      ),
      child: DecoratedBox(
        decoration: const BoxDecoration(
          gradient: RadialGradient(
            center: Alignment(0, -0.64),
            radius: 1.5,
            colors: [
              PromoPosterPalette.bannerBottom,
              PromoPosterPalette.bannerTop,
            ],
          ),
        ),
        child: SafeArea(child: child),
      ),
    );
  }
}

class OnboardingWelcomeHeader extends StatelessWidget {
  const OnboardingWelcomeHeader({super.key, required this.onContinue});
  final VoidCallback onContinue;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    const ink = PromoPosterPalette.cream;
    final features = [
      (
        Icons.video_collection_outlined,
        'CFC Videos, Audio & Shorts',
        'Ad-free videos from all CFC channels, plus audio and Shorts.',
        true,
      ),
      (
        Icons.auto_stories_outlined,
        'CFC Books & Articles',
        'Read books and articles for study and devotion.',
        true,
      ),
      (
        Icons.menu_book_rounded,
        'The Bible',
        'Read translations, study verses and save highlights.',
        true,
      ),
      (
        Icons.auto_awesome_outlined,
        'Words',
        'Explore daily scripture cards and topics.',
        false,
      ),
    ];
    Widget featureCard((IconData, String, String, bool) feature) {
      return Padding(
        padding: const EdgeInsets.only(bottom: AppDimens.sm),
        child: Container(
          width: double.infinity,
          padding: const EdgeInsets.all(AppDimens.sm),
          decoration: BoxDecoration(
            color:
                ink.withValues(alpha: feature == features.first ? 0.10 : 0.05),
            borderRadius: BorderRadius.circular(AppDimens.radiusLg),
            border: Border.all(color: ink.withValues(alpha: 0.18)),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                padding: const EdgeInsets.all(AppDimens.sm),
                decoration: BoxDecoration(
                  color: ink.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(AppDimens.radiusMd),
                ),
                child: Icon(feature.$1, color: ink),
              ),
              const SizedBox(width: AppDimens.md),
              Expanded(
                  child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(feature.$2,
                      style: text.titleMedium
                          ?.copyWith(color: ink, fontWeight: FontWeight.bold)),
                  Text(feature.$3,
                      style: text.bodyMedium?.copyWith(color: ink)),
                  if (feature.$4)
                    Container(
                      margin: const EdgeInsets.only(top: AppDimens.xs),
                      padding: const EdgeInsets.symmetric(
                          horizontal: AppDimens.sm, vertical: AppDimens.xs),
                      decoration: BoxDecoration(
                        color: ink.withValues(alpha: 0.12),
                        borderRadius:
                            BorderRadius.circular(AppDimens.radiusPill),
                      ),
                      child: Text('AI Assistance',
                          style: text.labelMedium?.copyWith(color: ink)),
                    ),
                ],
              )),
            ],
          ),
        ),
      );
    }

    return OnboardingBrandSurface(
      child: LayoutBuilder(
        builder: (context, constraints) {
          final width = (constraints.maxWidth - AppDimens.lg * 2).clamp(
            1.0,
            640.0,
          );
          final tight = constraints.maxHeight < 570;
          return Padding(
            padding: const EdgeInsets.all(AppDimens.lg),
            child: Column(
              children: [
                Expanded(
                  child: Center(
                    child: TweenAnimationBuilder<double>(
                      tween: Tween(begin: 0, end: 1),
                      duration: MediaQuery.disableAnimationsOf(context)
                          ? Duration.zero
                          : const Duration(milliseconds: 850),
                      curve: Curves.easeOutCubic,
                      builder: (context, progress, child) => Opacity(
                        opacity: progress,
                        child: Transform.translate(
                          offset: Offset(0, (1 - progress) * 8),
                          child: child,
                        ),
                      ),
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: SizedBox(
                          width: width,
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Container(
                                width: tight ? 72 : 104,
                                height: tight ? 72 : 104,
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  border: Border.all(
                                    color: ink.withValues(alpha: 0.24),
                                  ),
                                  gradient: RadialGradient(
                                    colors: [
                                      PromoPosterPalette.roseLight.withValues(
                                        alpha: 0.25,
                                      ),
                                      PromoPosterPalette.roseLight.withValues(
                                        alpha: 0,
                                      ),
                                    ],
                                  ),
                                ),
                                child: Center(
                                  child: Image.asset(
                                    'assets/logo.png',
                                    height: tight ? 48 : 64,
                                    width: tight ? 48 : 64,
                                  ),
                                ),
                              ),
                              Text(
                                'Welcome to',
                                style: text.bodyMedium?.copyWith(color: ink),
                              ),
                              Text(
                                AppConfig.appName,
                                style: text.headlineSmall?.copyWith(
                                  color: ink,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                              const SizedBox(height: AppDimens.md),
                              if (ScreenClass.of(context) ==
                                  ScreenClass.compact)
                                for (final feature in features)
                                  featureCard(feature)
                              else ...[
                                featureCard(features.first),
                                Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Expanded(child: featureCard(features[1])),
                                    const SizedBox(width: AppDimens.sm),
                                    Expanded(child: featureCard(features[2])),
                                  ],
                                ),
                                featureCard(features[3]),
                              ],
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
                ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 640),
                  child: SizedBox(
                    width: double.infinity,
                    child: RoundedActionButton(
                      variant: RoundedActionVariant.primary,
                      onPressed: onContinue,
                      child: const Text('Continue'),
                    ),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
