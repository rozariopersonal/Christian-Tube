import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/app_tokens.dart';
import '../models/audio_scripture_ref.dart';
import '../models/audio_track.dart';

/// In-place `SCRIPTURE` tab panel inside [FullAudioPlayerSheet].
///
/// Displays all linked scripture references for the active track and provides
/// a 1-tap "Open in Bible Reader" CTA that closes Now Playing first so the
/// slim global Mini-Player stays docked for uninterrupted read-along.
class AudioScripturePickerPanel extends StatelessWidget {
  final AudioTrack track;
  final VoidCallback onBeforeNavigate;
  final void Function(Uri bibleUri)? onNavigateToBible;

  const AudioScripturePickerPanel({
    super.key,
    required this.track,
    required this.onBeforeNavigate,
    this.onNavigateToBible,
  });

  List<AudioScriptureRef> _resolvedReferences() {
    if (track.scriptureReferences.isNotEmpty) {
      return track.scriptureReferences;
    }
    if (track.scriptureBook != null &&
        track.scriptureBook!.isNotEmpty &&
        track.scriptureChapter != null &&
        track.scriptureChapter! > 0) {
      return [
        AudioScriptureRef(
          book: track.scriptureBook!,
          chapter: track.scriptureChapter!,
          verseStart: (track.scriptureVerse != null && track.scriptureVerse! > 0)
              ? track.scriptureVerse
              : null,
        ),
      ];
    }
    return const [];
  }

  void _openBible(BuildContext context, {AudioScriptureRef? ref}) {
    final qp = <String, String>{};
    if (ref != null) {
      if (ref.book.isNotEmpty) qp['book'] = ref.book;
      if (ref.chapter > 0) qp['chapter'] = ref.chapter.toString();
      if (ref.verseStart != null && ref.verseStart! > 0) {
        qp['verse'] = ref.verseStart.toString();
      }
    }
    final uri = Uri(path: '/bible', queryParameters: qp.isNotEmpty ? qp : null);
    onBeforeNavigate();
    if (onNavigateToBible != null) {
      onNavigateToBible!(uri);
      return;
    }
    final router = GoRouter.maybeOf(context);
    if (router != null) {
      router.push(uri.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final primary = context.primary;
    final refs = _resolvedReferences();

    if (refs.isEmpty) {
      return Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                Icons.menu_book_outlined,
                size: 44,
                color: tokens.onSurfaceMuted,
              ),
              const SizedBox(height: 12),
              Text(
                'No linked scripture for this track',
                textAlign: TextAlign.center,
                style: theme.textTheme.titleMedium?.copyWith(
                  color: tokens.onSurface,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                'You can still open the Bible Reader while listening with the docked mini-player.',
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyMedium?.copyWith(
                  fontSize: 13.5,
                  color: tokens.onSurfaceMuted,
                ),
              ),
              const SizedBox(height: 16),
              FilledButton.tonalIcon(
                onPressed: () => _openBible(context),
                style: FilledButton.styleFrom(
                  minimumSize: const Size(0, 48),
                ),
                icon: const Icon(Icons.menu_book_rounded),
                label: const Text('Open in Bible Reader'),
              ),
            ],
          ),
        ),
      );
    }

    return ListView.separated(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
      itemCount: refs.length,
      separatorBuilder: (_, __) => const SizedBox(height: 12),
      itemBuilder: (context, index) {
        final ref = refs[index];
        final subtitleParts = <String>[
          if (ref.book.isNotEmpty) ref.book,
          if (ref.chapter > 0) 'Chapter ${ref.chapter}',
          if (ref.verseStart != null && ref.verseStart! > 0)
            ref.verseEnd != null && ref.verseEnd! > ref.verseStart!
                ? 'Verses ${ref.verseStart}-${ref.verseEnd}'
                : 'Verse ${ref.verseStart}',
        ];

        return Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: tokens.surface,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: tokens.surfaceBorder),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(
                      color: primary.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Icon(
                      Icons.menu_book_rounded,
                      color: primary,
                      size: 20,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          ref.displayText,
                          style: theme.textTheme.titleMedium?.copyWith(
                            color: tokens.onSurface,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        if (subtitleParts.isNotEmpty)
                          Text(
                            subtitleParts.join(' · '),
                            style: theme.textTheme.bodyMedium?.copyWith(
                              fontSize: 13,
                              color: tokens.onSurfaceMuted,
                            ),
                          ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  onPressed: () => _openBible(context, ref: ref),
                  style: FilledButton.styleFrom(
                    minimumSize: const Size(0, 48),
                  ),
                  icon: const Icon(Icons.auto_stories_outlined),
                  label: const Text('Open in Bible Reader'),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}
