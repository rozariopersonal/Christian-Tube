// ignore_for_file: avoid_web_libraries_in_flutter, deprecated_member_use
import 'dart:async';
import 'dart:convert';
import 'dart:html' as html;
import 'dart:ui_web' as ui_web;
import 'package:flutter/material.dart';
import '../../../core/theme/app_tokens.dart';

final Set<String> _registeredVideoViews = {};

html.IFrameElement? _activeMainIframe;

void _sendVideoCommand(html.IFrameElement? iframe, String command,
    [List<Object> args = const []]) {
  iframe?.contentWindow?.postMessage(
    jsonEncode({'event': 'command', 'func': command, 'args': args}),
    '*',
  );
}

void pausePlatformMainVideo() => _sendVideoCommand(_activeMainIframe, 'pauseVideo');

void resumePlatformMainVideo() => _sendVideoCommand(_activeMainIframe, 'playVideo');

void seekPlatformMainVideoTo(double seconds) {
  final sec = seconds > 0 ? seconds.toInt() : 0;
  _sendVideoCommand(_activeMainIframe, 'seekTo', [sec, true]);
}

Widget buildPlatformVideoPlayer({
  required String videoId,
  double? startSeconds,
  bool autoPlay = true,
  ValueChanged<Duration>? onPositionChanged,
  ValueChanged<Duration>? onDurationChanged,
  ValueChanged<bool>? onPlaybackStateChanged,
  VoidCallback? onEnded,
  bool isFullScreen = false,
  VoidCallback? onToggleFullScreen,
  required Widget Function(BuildContext context, Widget player) builder,
}) {
  return _WebVideoPlayerWrapper(
    videoId: videoId,
    startSeconds: startSeconds,
    autoPlay: autoPlay,
    onPositionChanged: onPositionChanged,
    onDurationChanged: onDurationChanged,
    onPlaybackStateChanged: onPlaybackStateChanged,
    onEnded: onEnded,
    isFullScreen: isFullScreen,
    onToggleFullScreen: onToggleFullScreen,
    builder: builder,
  );
}

class _WebVideoPlayerWrapper extends StatefulWidget {
  final String videoId;
  final double? startSeconds;
  final bool autoPlay;
  final ValueChanged<Duration>? onPositionChanged;
  final ValueChanged<Duration>? onDurationChanged;
  final ValueChanged<bool>? onPlaybackStateChanged;
  final VoidCallback? onEnded;
  final bool isFullScreen;
  final VoidCallback? onToggleFullScreen;
  final Widget Function(BuildContext context, Widget player) builder;

  const _WebVideoPlayerWrapper({
    required this.videoId,
    this.startSeconds,
    this.autoPlay = true,
    this.onPositionChanged,
    this.onDurationChanged,
    this.onPlaybackStateChanged,
    this.onEnded,
    this.isFullScreen = false,
    this.onToggleFullScreen,
    required this.builder,
  });

  @override
  State<_WebVideoPlayerWrapper> createState() => _WebVideoPlayerWrapperState();
}

class _WebVideoPlayerWrapperState extends State<_WebVideoPlayerWrapper> {
  late String _viewId;
  html.IFrameElement? _iframe;
  bool _routeVisible = true;
  StreamSubscription? _msgSub;
  StreamSubscription? _fullScreenSub;

  @override
  void initState() {
    super.initState();
    _initView();
    _listenToIframeEvents();
    _watchForStrayNativeFullscreen();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final visible = TickerMode.valuesOf(context).enabled;
    if (_routeVisible == visible) return;
    _routeVisible = visible;
    if (visible) {
      _activeMainIframe = _iframe;
    } else {
      widget.onPlaybackStateChanged?.call(false);
      _sendVideoCommand(_iframe, 'pauseVideo');
      if (_activeMainIframe == _iframe) _activeMainIframe = null;
    }
  }

  @override
  void didUpdateWidget(covariant _WebVideoPlayerWrapper oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.videoId != widget.videoId) {
      _initView();
    }
  }

  @override
  void dispose() {
    if (_activeMainIframe == _iframe) _activeMainIframe = null;
    _msgSub?.cancel();
    _fullScreenSub?.cancel();
    super.dispose();
  }

  /// Safety net: the native (browser) fullscreen of an iframe nested inside a
  /// Flutter `HtmlElementView` platform view breaks rendering (half black /
  /// half white) and cannot be exited, so it must never be entered. Native
  /// fullscreen is disabled on the iframe itself (`allowFullscreen=false`,
  /// `fs=0`); if anything still forces the document into fullscreen (e.g. a
  /// stray double-tap path in the player), immediately bail out of it.
  void _watchForStrayNativeFullscreen() {
    _fullScreenSub = html.document.onFullscreenChange.listen((_) {
      try {
        if (html.document.fullscreenElement != null) {
          html.document.exitFullscreen();
        }
      } catch (_) {}
    });
  }

  void _listenToIframeEvents() {
    _msgSub = html.window.onMessage.listen((event) {
      try {
        if (event.source != _iframe?.contentWindow) return;
        if (event.data is String) {
          final data = jsonDecode(event.data);
          if (!_routeVisible) {
            if (data is Map && data['event'] == 'onStateChange' && data['info'] == 1) {
              _sendVideoCommand(_iframe, 'pauseVideo');
            }
            return;
          }
          if (data is Map && data['event'] == 'infoDelivery') {
            final info = data['info'];
            if (info is Map && info['duration'] is num) {
              final dur = (info['duration'] as num).toDouble();
              if (dur > 0) {
                widget.onDurationChanged
                    ?.call(Duration(milliseconds: (dur * 1000).toInt()));
              }
            }
            if (info is Map && info['currentTime'] is num) {
              final sec = (info['currentTime'] as num).toDouble();
              final pos = Duration(milliseconds: (sec * 1000).toInt());
              widget.onPositionChanged?.call(pos);
            }
          } else if (data is Map && data['event'] == 'onStateChange') {
            final state = data['info'];
            if (state == 1) {
              widget.onPlaybackStateChanged?.call(true);
            } else if (state == 2 || state == 0 || state == 5) {
              widget.onPlaybackStateChanged?.call(false);
            }
            if (state == 0) widget.onEnded?.call();
          }
        }
      } catch (_) {}
    });
  }

  void _initView() {
    if (_activeMainIframe == _iframe) _activeMainIframe = null;
    _iframe = null;
    _viewId = 'video-player-${widget.videoId}-${DateTime.now().millisecondsSinceEpoch}';
    if (!_registeredVideoViews.contains(_viewId)) {
      _registeredVideoViews.add(_viewId);
      final startParam = (widget.startSeconds != null && widget.startSeconds! > 0)
          ? '&start=${widget.startSeconds!.toInt()}'
          : '';

      ui_web.platformViewRegistry.registerViewFactory(
        _viewId,
        (int id) {
          final origin = html.window.location.origin;
          final isLocal = origin.contains('localhost') ||
              origin.contains('127.0.0.1') ||
              origin.isEmpty ||
              origin == 'null' ||
              !origin.startsWith('https://');
          final originParam = isLocal ? '' : '&origin=$origin';

          final iframe = html.IFrameElement()
            ..src =
                'https://www.youtube-nocookie.com/embed/${widget.videoId}?autoplay=${widget.autoPlay ? 1 : 0}&mute=0&playsinline=1&controls=1&rel=0&modestbranding=1&fs=0&enablejsapi=1$originParam$startParam'
            ..style.border = 'none'
            ..style.width = '100%'
            ..style.height = '100%'
            ..allow =
                'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'
            ..referrerPolicy = 'strict-origin-when-cross-origin'
            // Native iframe fullscreen inside a Flutter HtmlElementView renders
            // a corrupt half-black/half-white screen and is impossible to exit.
            ..allowFullscreen = false;
          _iframe = iframe;
          if (_routeVisible) _activeMainIframe = iframe;
          iframe.onLoad.listen((_) {
            iframe.contentWindow?.postMessage(
              '{"event":"listening","id":1}',
              '*',
            );
            iframe.contentWindow?.postMessage(
              '{"event":"command","func":"addEventListener","args":["onStateChange"]}',
              '*',
            );
          });
          return iframe;
        },
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final container = Container(
      color: tokens.scrim,
      child: Stack(
        fit: StackFit.expand,
        children: [
          HtmlElementView(viewType: _viewId),
          // Flutter-supported fullscreen toggle. The native YouTube fullscreen
          // button is hidden (`fs=0`); this app-level toggle enlarges the
          // player to fill the window and is always exit-able in-app.
          if (widget.onToggleFullScreen != null)
            _buildFullScreenButton(context),
        ],
      ),
    );

    // The player element type and depth are kept identical in every mode so the
    // underlying platform view is never torn down on rotation / fullscreen
    // toggle (which would restart the video). The parent positions and sizes it.
    final playerWidget = SizedBox.expand(child: container);

    return widget.builder(context, playerWidget);
  }

  Widget _buildFullScreenButton(BuildContext context) {
    final tokens = context.tokens;
    return Positioned(
      right: 8,
      bottom: 8,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          key: const ValueKey('video_fullscreen_toggle'),
          onTap: () {
            widget.onToggleFullScreen?.call();
          },
          borderRadius: BorderRadius.circular(4),
          child: Container(
            width: 40,
            height: 32,
            decoration: BoxDecoration(
              color: tokens.scrim.withValues(alpha: 0.6),
              borderRadius: BorderRadius.circular(4),
            ),
            child: Icon(
              widget.isFullScreen
                  ? Icons.fullscreen_exit_rounded
                  : Icons.fullscreen_rounded,
              color: tokens.onScrim,
              size: 20,
            ),
          ),
        ),
      ),
    );
  }
}
