import 'package:flutter/material.dart';
import '../../../core/config/app_config.dart';
import '../../../core/dimens.dart';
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
      onSurfaceMuted: PromoPosterPalette.cream,
    );
    return Theme(
      data: theme.copyWith(
        colorScheme: theme.colorScheme.copyWith(
          primary: PromoPosterPalette.cream,
          onPrimary: PromoPosterPalette.bannerTop,
        ),
        extensions: [
          ...theme.extensions.values.where((e) => e is! AppTokens),
          tokens,
        ],
      ),
      child: DecoratedBox(
        decoration: const BoxDecoration(
            gradient: RadialGradient(
          center: Alignment.topCenter,
          radius: 1.5,
          colors: [
            PromoPosterPalette.bannerBottom,
            PromoPosterPalette.bannerTop
          ],
        )),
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
        true
      ),
      (
        Icons.auto_stories_outlined,
        'CFC Books & Articles',
        'Read books and articles for study and devotion.',
        true
      ),
      (
        Icons.menu_book_rounded,
        'The Bible',
        'Read translations, study verses and save highlights.',
        true
      ),
      (
        Icons.auto_awesome_outlined,
        'Words',
        'Explore daily scripture cards and topics.',
        false
      ),
    ];
    return OnboardingBrandSurface(
        child: LayoutBuilder(builder: (context, constraints) {
      return Padding(
        padding: const EdgeInsets.all(AppDimens.md),
        child: Column(children: [
          Expanded(
              child: Center(
                  child: TweenAnimationBuilder<double>(
                      tween: Tween(begin: 0, end: 1),
                      duration: MediaQuery.disableAnimationsOf(context)
                          ? Duration.zero
                          : const Duration(milliseconds: 550),
                      curve: Curves.easeOutCubic,
                      builder: (context, progress, child) => Opacity(
                          opacity: progress,
                          child: Transform.translate(
                              offset: Offset(0, (1 - progress) * 8),
                              child: child)),
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: SizedBox(
                            width:
                                (constraints.maxWidth - 32).clamp(200.0, 560.0),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(children: [
                                  Image.asset('assets/logo.png',
                                      height: 48,
                                      width: 48,
                                      fit: BoxFit.contain),
                                  const SizedBox(width: AppDimens.md),
                                  Flexible(
                                      child: Text(AppConfig.appName,
                                          style: text.headlineSmall?.copyWith(
                                              color: ink,
                                              fontWeight: FontWeight.bold))),
                                ]),
                                const SizedBox(height: AppDimens.md),
                                for (final feature in features)
                                  Padding(
                                      padding: const EdgeInsets.only(
                                          bottom: AppDimens.sm),
                                      child: Row(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Icon(feature.$1, color: ink),
                                          const SizedBox(width: AppDimens.sm),
                                          Expanded(
                                              child: Column(
                                                  crossAxisAlignment:
                                                      CrossAxisAlignment.start,
                                                  children: [
                                                Text(feature.$2,
                                                    style: text.titleMedium
                                                        ?.copyWith(
                                                            color: ink,
                                                            fontWeight:
                                                                FontWeight
                                                                    .bold)),
                                                Text(feature.$3,
                                                    style: text.bodyMedium
                                                        ?.copyWith(color: ink)),
                                                if (feature.$4)
                                                  Text('AI Assistance',
                                                      style: text.labelMedium
                                                          ?.copyWith(
                                                              color: ink)),
                                              ])),
                                        ],
                                      )),
                              ],
                            )),
                      )))),
          RoundedActionButton(
              variant: RoundedActionVariant.primary,
              onPressed: onContinue,
              child: const Text('Continue')),
        ]),
      );
    }));
  }
}
