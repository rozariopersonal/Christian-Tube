import 'package:flutter/material.dart';
import 'package:flutter_inappwebview/flutter_inappwebview.dart';

import '../../core/layout/adaptive_sheet_frame.dart';
import '../../core/layout/content_width.dart';
import '../../core/theme/app_tokens.dart';
import '../ui/app_feedback_state.dart';
import 'tutorial_clip.dart';

/// Builder hook allowing tests to inject a fake WebView surface without a native plugin host.
typedef TutorialWebViewBuilder = Widget Function(
  BuildContext context,
  String html,
  VoidCallback onClose,
);

/// Opens an adaptive bottom sheet hosting the offline animated [clip].
Future<void> showTutorialSheet(
  BuildContext context, {
  required TutorialClip clip,
  AssetBundle? bundle,
  TutorialWebViewBuilder? webViewBuilder,
}) {
  final tokens = context.tokens;
  final themeKey = TutorialAssetLoader.resolveThemeKey(tokens);

  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: tokens.background.withValues(alpha: 0),
    barrierColor: tokens.scrim.withValues(alpha: 0.62),
    builder: (sheetContext) {
      return AdaptiveSheetFrame(
        maxHeightFactor: 0.88,
        maxWidth: kSheetMaxWidth,
        backgroundColor: tokens.background,
        child: TutorialSheetBody(
          clip: clip,
          themeKey: themeKey,
          bundle: bundle,
          webViewBuilder: webViewBuilder,
          onClose: () => Navigator.of(sheetContext).pop(),
        ),
      );
    },
  );
}

/// Content area inside [AdaptiveSheetFrame] that loads and renders a bundled tutorial HTML clip.
class TutorialSheetBody extends StatefulWidget {
  const TutorialSheetBody({
    super.key,
    required this.clip,
    required this.themeKey,
    required this.onClose,
    this.bundle,
    this.webViewBuilder,
  });

  final TutorialClip clip;
  final String themeKey;
  final VoidCallback onClose;
  final AssetBundle? bundle;
  final TutorialWebViewBuilder? webViewBuilder;

  @override
  State<TutorialSheetBody> createState() => _TutorialSheetBodyState();
}

class _TutorialSheetBodyState extends State<TutorialSheetBody> {
  late final Future<String> _htmlFuture;

  @override
  void initState() {
    super.initState();
    _htmlFuture = TutorialAssetLoader.loadEmbedHtml(
      clip: widget.clip,
      themeKey: widget.themeKey,
      bundle: widget.bundle,
    );
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final bodyHeight =
        (MediaQuery.sizeOf(context).height * 0.78).clamp(320.0, 680.0);

    return SizedBox(
      height: bodyHeight,
      child: FutureBuilder<String>(
        future: _htmlFuture,
        builder: (context, snapshot) {
          if (snapshot.connectionState != ConnectionState.done) {
            return Center(
              child: CircularProgressIndicator(color: tokens.accent),
            );
          }

          if (snapshot.hasError || !snapshot.hasData) {
            return AppFeedbackState(
              kind: AppFeedbackKind.error,
              title: 'Could not load tutorial.',
              description: 'Try rebuilding or updating app assets.',
              action: TextButton(
                onPressed: widget.onClose,
                child: const Text('Close'),
              ),
            );
          }

          final html = snapshot.data!;
          if (widget.webViewBuilder != null) {
            return widget.webViewBuilder!(context, html, widget.onClose);
          }

          return InAppWebView(
            initialData: InAppWebViewInitialData(
              data: html,
              mimeType: 'text/html',
              encoding: 'utf-8',
            ),
            initialSettings: InAppWebViewSettings(
              javaScriptEnabled: true,
              mediaPlaybackRequiresUserGesture: false,
              transparentBackground: true,
              useShouldOverrideUrlLoading: false,
            ),
            onWebViewCreated: (controller) {
              controller.addJavaScriptHandler(
                handlerName: 'closeTutorial',
                callback: (_) {
                  if (mounted) widget.onClose();
                },
              );
            },
          );
        },
      ),
    );
  }
}
