// ignore_for_file: avoid_web_libraries_in_flutter, deprecated_member_use
import 'dart:async';
import 'dart:convert';
import 'dart:html' as html;
import 'dart:ui_web' as ui_web;
import 'package:flutter/material.dart';
import '../../../core/models/short.dart';
import '../../../core/theme/app_tokens.dart';

final Map<int, html.IFrameElement> _activeWebSlots = {};
final Set<String> _registeredSlotViews = {};

void stopAllPlatformShorts() {
  try {
    for (final iframe in _activeWebSlots.values) {
      iframe.contentWindow?.postMessage(
        '{"event":"command","func":"pauseVideo","args":""}',
        '*',
      );
      iframe.contentWindow?.postMessage(
        '{"event":"command","func":"stopVideo","args":""}',
        '*',
      );
    }
  } catch (_) {}
}

void pausePlatformShorts() {
  try {
    for (final iframe in _activeWebSlots.values) {
      iframe.contentWindow?.postMessage(
        '{"event":"command","func":"pauseVideo","args":""}',
        '*',
      );
    }
  } catch (_) {}
}

void resumePlatformShorts() {
  // Resumed per active slot in didUpdateWidget
}

void seekPlatformShort(int slotIndex, double seconds) {
  try {
    final iframe = _activeWebSlots[slotIndex];
    iframe?.contentWindow?.postMessage(
      jsonEncode({
        'event': 'command',
        'func': 'seekTo',
        'args': [seconds, true],
      }),
      '*',
    );
  } catch (_) {}
}

Widget buildPlatformShortsPlayer({
  required BuildContext context,
  required Short short,
  required bool isPlaying,
  int slotIndex = 0,
  ValueChanged<int>? onStateChange,
  void Function(double current, double total)? onProgress,
}) {
  return _WebShortsPlayerWidget(
    key: ValueKey('shorts_web_slot_${slotIndex}_${short.id}'),
    short: short,
    isPlaying: isPlaying,
    slotIndex: slotIndex,
    onStateChange: onStateChange,
    onProgress: onProgress,
  );
}

class _WebShortsPlayerWidget extends StatefulWidget {
  final Short short;
  final bool isPlaying;
  final int slotIndex;
  final ValueChanged<int>? onStateChange;
  final void Function(double current, double total)? onProgress;

  const _WebShortsPlayerWidget({
    super.key,
    required this.short,
    required this.isPlaying,
    this.slotIndex = 0,
    this.onStateChange,
    this.onProgress,
  });

  @override
  State<_WebShortsPlayerWidget> createState() => _WebShortsPlayerWidgetState();
}

class _WebShortsPlayerWidgetState extends State<_WebShortsPlayerWidget> {
  static final Map<String, html.IFrameElement> _iframesByViewId = {};

  late String _viewId;
  html.IFrameElement? _iframeElement;
  StreamSubscription? _msgSub;
  Timer? _autoplayTimer;

  @override
  void initState() {
    super.initState();
    _setupView();
    _listenToMessages();
    _scheduleAutoplay();
  }

  void _setupView() {
    final videoId = widget.short.playableVideoId;
    final startSec = widget.short.playableStartSeconds;
    final endSec = widget.short.playableEndSeconds;
    final startParam = startSec > 0 ? '&start=$startSec' : '';
    final endParam = endSec != null ? '&end=$endSec' : '';

    _viewId = 'shorts-slot-${widget.slotIndex}-$videoId';

    if (!_registeredSlotViews.contains(_viewId)) {
      _registeredSlotViews.add(_viewId);
      final initialAutoplay = widget.isPlaying ? 1 : 0;
      ui_web.platformViewRegistry.registerViewFactory(
        _viewId,
        (int viewId) {
          final isClipped = widget.short.isClippedSermon;
          final cropOffset = widget.short.cropOffsetX.clamp(-1.0, 1.0);
          final offsetPercent = cropOffset * 50;

          final origin = html.window.location.origin;
          final isLocal = origin.contains('localhost') ||
              origin.contains('127.0.0.1') ||
              origin.isEmpty ||
              origin == 'null' ||
              !origin.startsWith('https://');
          final originParam = isLocal ? '' : '&origin=$origin';

          final iframe = html.IFrameElement()
            ..id = _viewId
            ..src =
                'https://www.youtube-nocookie.com/embed/$videoId?autoplay=$initialAutoplay&mute=0&loop=1&playlist=$videoId&playsinline=1&controls=0&rel=0&modestbranding=1&enablejsapi=1$startParam$endParam$originParam'
            ..style.border = 'none'
            ..style.position = isClipped ? 'absolute' : 'relative'
            ..style.top = '0'
            ..style.left = isClipped ? '50%' : '0'
            ..style.width = isClipped ? 'calc(100vh * (16 / 9))' : '100%'
            ..style.height = '100%'
            ..style.maxWidth = 'none'
            ..style.transform = isClipped
                ? 'translateX(calc(-50% - $offsetPercent%))'
                : 'none'
            ..style.pointerEvents = 'none'
            ..allow =
                'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'
            ..referrerPolicy = 'strict-origin-when-cross-origin'
            ..allowFullscreen = false;

          _iframeElement = iframe;
          _iframesByViewId[_viewId] = iframe;
          _activeWebSlots[widget.slotIndex] = iframe;
          return iframe;
        },
      );
    } else {
      _iframeElement = _iframesByViewId[_viewId];
      if (_iframeElement != null) {
        _activeWebSlots[widget.slotIndex] = _iframeElement!;
      }
    }
  }

  void _scheduleAutoplay() {
    if (!widget.isPlaying) return;
    _autoplayTimer?.cancel();
    _autoplayTimer = Timer(const Duration(milliseconds: 300), () {
      if (mounted && widget.isPlaying) {
        if (widget.short.playableStartSeconds > 0) {
          _sendIframeCommand('seekTo', [widget.short.playableStartSeconds, true]);
        }
        _sendIframeCommand('playVideo');
      }
    });
  }

  void _listenToMessages() {
    _msgSub = html.window.onMessage.listen((event) {
      final latestIframe = _iframesByViewId[_viewId];
      if (latestIframe != null && latestIframe != _iframeElement) {
        _iframeElement = latestIframe;
        _activeWebSlots[widget.slotIndex] = latestIframe;
      }
      if (_iframeElement == null || event.source != _iframeElement!.contentWindow) {
        return;
      }
      if (event.data is String) {
        try {
          final data = jsonDecode(event.data);
          if (data is Map) {
            final eventType = data['event'];
            if (eventType == 'onReady' || eventType == 'initialDelivery') {
              if (widget.short.playableStartSeconds > 0) {
                _sendIframeCommand('seekTo', [widget.short.playableStartSeconds, true]);
              }
              if (widget.isPlaying) {
                _sendIframeCommand('playVideo');
              } else {
                _sendIframeCommand('pauseVideo');
              }
            } else if (eventType == 'infoDelivery') {
              final info = data['info'];
              if (info is Map) {
                if (info.containsKey('playerState')) {
                  final state = info['playerState'] as int;
                  widget.onStateChange?.call(state);

                  // Auto-loop when video finishes (state == 0)
                  if (state == 0 && widget.isPlaying) {
                    _sendIframeCommand('seekTo', [widget.short.playableStartSeconds, true]);
                    _sendIframeCommand('playVideo');
                  }
                }
                if (info.containsKey('currentTime')) {
                  final cur = (info['currentTime'] as num).toDouble();
                  final dur = info.containsKey('duration')
                      ? (info['duration'] as num).toDouble()
                      : 0.0;

                  final clipStart = widget.short.playableStartSeconds.toDouble();
                  final clipEnd = widget.short.playableEndSeconds?.toDouble();

                  // Auto-loop when clip end is reached
                  if (clipEnd != null && clipEnd > 0 && cur >= (clipEnd - 0.25) && widget.isPlaying) {
                    _sendIframeCommand('seekTo', [clipStart, true]);
                    _sendIframeCommand('playVideo');
                  }

                  if (clipStart > 0 || clipEnd != null) {
                    final normCur = (cur - clipStart).clamp(0.0, double.infinity);
                    final normDur = (clipEnd != null && clipEnd > clipStart)
                        ? (clipEnd - clipStart)
                        : (dur > clipStart ? dur - clipStart : dur);
                    widget.onProgress?.call(normCur, normDur);
                  } else {
                    widget.onProgress?.call(cur, dur);
                  }
                }
              }
            }
          }
        } catch (_) {}
      }
    });
  }

  void _sendIframeCommand(String func, [List<dynamic>? args]) {
    final cachedIframe = _iframesByViewId[_viewId];
    if (cachedIframe != null && cachedIframe != _iframeElement) {
      _iframeElement = cachedIframe;
    }
    html.IFrameElement? targetIframe = _iframeElement;
    if (targetIframe == null || targetIframe.contentWindow == null) {
      try {
        final elem = html.document.getElementById(_viewId) ??
            _activeWebSlots[widget.slotIndex];
        if (elem is html.IFrameElement) {
          targetIframe = elem;
          _iframeElement = elem;
          _iframesByViewId[_viewId] = elem;
        }
      } catch (_) {}
    }
    if (targetIframe == null || targetIframe.contentWindow == null) {
      return;
    }
    try {
      final msg = jsonEncode({
        'event': 'command',
        'func': func,
        'args': args ?? [],
      });
      targetIframe.contentWindow!.postMessage(msg, '*');
    } catch (_) {}
  }

  @override
  void didUpdateWidget(covariant _WebShortsPlayerWidget oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.short.playableVideoId != widget.short.playableVideoId) {
      _sendIframeCommand('loadVideoById', [
        {
          'videoId': widget.short.playableVideoId,
          'startSeconds': widget.short.playableStartSeconds,
          if (widget.short.playableEndSeconds != null)
            'endSeconds': widget.short.playableEndSeconds,
        }
      ]);
      if (widget.isPlaying) {
        _sendIframeCommand('playVideo');
      } else {
        _sendIframeCommand('pauseVideo');
      }
    } else if (oldWidget.isPlaying != widget.isPlaying) {
      if (widget.isPlaying) {
        _sendIframeCommand('playVideo');
      } else {
        _sendIframeCommand('pauseVideo');
      }
    }
  }

  @override
  void dispose() {
    _autoplayTimer?.cancel();
    _msgSub?.cancel();
    if (_activeWebSlots[widget.slotIndex] == _iframeElement) {
      _activeWebSlots.remove(widget.slotIndex);
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return ClipRect(
      child: Container(
        color: tokens.scrim,
        child: Center(
          child: HtmlElementView(
            key: ValueKey(_viewId),
            viewType: _viewId,
          ),
        ),
      ),
    );
  }
}
