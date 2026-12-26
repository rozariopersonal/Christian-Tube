import 'package:flutter/material.dart';

import '../../core/config/app_config.dart';
import '../../core/dimens.dart';
import '../../core/layout/adaptivity.dart';
import '../../core/theme/app_tokens.dart';
import 'tutorial_prompt_controller.dart';
import 'tutorial_sheet.dart';

/// Contextual floating pill that introduces a screen's animated tutorial,
/// auto-collapsing into a compact `?` button after a brief dwell window.
class PopUpHelpFab extends StatelessWidget {
  const PopUpHelpFab({
    super.key,
    required this.controller,
    this.onOpen,
  });

  final TutorialPromptController controller;
  final VoidCallback? onOpen;

  void _handleOpen(BuildContext context) {
    if (onOpen != null) {
      onOpen!();
      return;
    }
    controller.markOpened();
    showTutorialSheet(context, clip: controller.clip);
  }

  @override
  Widget build(BuildContext context) {
    if (!AppConfig.tutorialHelpEnabled) {
      return const SizedBox.shrink();
    }

    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final mode = controller.mode;
        if (mode == TutorialPromptMode.hidden ||
            mode == TutorialPromptMode.dismissed) {
          return const SizedBox.shrink();
        }

        final tokens = context.tokens;
        final scheme = Theme.of(context).colorScheme;
        final screenClass = ScreenClass.of(context);
        final pillMaxWidth = screenClass.isCompact ? 268.0 : 340.0;

        if (mode == TutorialPromptMode.mini) {
          return Material(
            key: const Key('pop_up_help_fab_mini'),
            color: scheme.primaryContainer,
            elevation: 4,
            shadowColor: tokens.scrim.withValues(alpha: 0.28),
            shape: CircleBorder(
              side: BorderSide(color: tokens.accent, width: 1.2),
            ),
            child: InkWell(
              customBorder: const CircleBorder(),
              onTap: () => _handleOpen(context),
              child: Tooltip(
                message: controller.clip.fabLabel,
                child: SizedBox(
                  width: 44,
                  height: 44,
                  child: Icon(
                    Icons.help_outline_rounded,
                    size: 20,
                    color: scheme.onPrimaryContainer,
                  ),
                ),
              ),
            ),
          );
        }

        return ConstrainedBox(
          constraints: BoxConstraints(maxWidth: pillMaxWidth),
          child: Material(
            key: const Key('pop_up_help_fab_pill'),
            color: scheme.primaryContainer,
            elevation: 6,
            shadowColor: tokens.scrim.withValues(alpha: 0.30),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(AppDimens.radiusPill + 4),
              side: BorderSide(color: tokens.accent, width: 1.2),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Flexible(
                  child: InkWell(
                    borderRadius: const BorderRadius.horizontal(
                      left: Radius.circular(AppDimens.radiusPill + 4),
                    ),
                    onTap: () => _handleOpen(context),
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(12, 9, 6, 9),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.auto_awesome_rounded,
                            size: 16,
                            color: tokens.accentText,
                          ),
                          const SizedBox(width: 6),
                          Flexible(
                            child: Text(
                              controller.clip.fabLabel,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                color: scheme.onPrimaryContainer,
                                fontSize: 12.5,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                InkWell(
                  key: const Key('pop_up_help_fab_dismiss'),
                  customBorder: const CircleBorder(),
                  onTap: controller.dismiss,
                  child: Tooltip(
                    message: 'Dismiss tutorial hint',
                    child: Padding(
                      padding: const EdgeInsets.all(8),
                      child: Icon(
                        Icons.close_rounded,
                        size: 16,
                        color: scheme.onPrimaryContainer.withValues(alpha: 0.8),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}
