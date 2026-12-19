import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import '../../../shared/ui/widgets/rounded_action_button.dart';
import '../../auth/widgets/sign_in_button_mobile.dart';

import '../../../core/dimens.dart';
import '../../../core/models/user.dart';
import '../../../core/theme/app_tokens.dart';

/// Optional Google Sign-In card that restores returning users or prepares
/// cloud sync for new users, with a Sign out action when already signed in.
class OnboardingGoogleSignInCard extends StatelessWidget {
  final User? user;
  final bool isLoading;
  final bool isCheckingReturningUser;
  final VoidCallback? onSignInPressed;
  final VoidCallback? onSignOutPressed;

  const OnboardingGoogleSignInCard({
    super.key,
    required this.user,
    required this.isLoading,
    required this.isCheckingReturningUser,
    this.onSignInPressed,
    this.onSignOutPressed,
  });

  @override
  Widget build(BuildContext context) {
    if (user != null) {
      return _SignedInSummary(
        user: user!,
        isCheckingReturningUser: isCheckingReturningUser,
        onSignOutPressed: onSignOutPressed,
      );
    }
    return Padding(
      padding: const EdgeInsets.only(top: AppDimens.md),
      child: SizedBox(
        width: 240,
        child: SignInButtonMobile(
          usePrimarySurface: true,
          isLoading: isLoading || isCheckingReturningUser,
          onPressed: onSignInPressed,
        ),
      ),
    );
  }
}

class _SignedInSummary extends StatelessWidget {
  final User user;
  final bool isCheckingReturningUser;
  final VoidCallback? onSignOutPressed;

  const _SignedInSummary({
    required this.user,
    required this.isCheckingReturningUser,
    this.onSignOutPressed,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final initial =
        user.displayName.isNotEmpty ? user.displayName[0].toUpperCase() : 'U';

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        CircleAvatar(
          backgroundColor: colorScheme.primary,
          foregroundColor: colorScheme.onPrimary,
          backgroundImage: user.photoUrl != null && user.photoUrl!.isNotEmpty
              ? CachedNetworkImageProvider(user.photoUrl!)
              : null,
          child: user.photoUrl == null || user.photoUrl!.isEmpty
              ? Text(initial)
              : null,
        ),
        const SizedBox(height: AppDimens.sm),
        Text(user.displayName.isNotEmpty ? user.displayName : 'Signed In',
            textAlign: TextAlign.center,
            style: textTheme.titleMedium?.copyWith(color: tokens.onSurface)),
        if (user.email.isNotEmpty)
          Text(user.email,
              textAlign: TextAlign.center,
              style:
                  textTheme.bodyMedium?.copyWith(color: tokens.onSurfaceMuted)),
        const SizedBox(height: AppDimens.sm),
        Text('Cloud backup active — highlights & progress sync across devices.',
            textAlign: TextAlign.center,
            style:
                textTheme.bodyMedium?.copyWith(color: tokens.onSurfaceMuted)),
        if (isCheckingReturningUser)
          const Padding(
              padding: EdgeInsets.all(AppDimens.sm),
              child: CircularProgressIndicator())
        else if (onSignOutPressed != null)
          RoundedActionButton(
              variant: RoundedActionVariant.text,
              onPressed: onSignOutPressed,
              child: const Text('Sign out')),
      ],
    );
  }
}
