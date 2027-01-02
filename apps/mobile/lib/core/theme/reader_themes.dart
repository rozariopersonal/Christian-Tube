import 'package:flutter/material.dart';

/// Canonical reader paper themes mirroring `packages/design-tokens/tokens.json`
/// `colors.readerThemes` and Web `reader-themes.css`.
enum ReaderPaperTheme { auto, paper, sepia, night }

@immutable
class ReaderPaperPalette {
  final Color bg;
  final Color fg;
  final Color muted;
  final Color border;

  const ReaderPaperPalette({
    required this.bg,
    required this.fg,
    required this.muted,
    required this.border,
  });

  static const ReaderPaperPalette paper = ReaderPaperPalette(
    bg: Color(0xFFFAF8F5),
    fg: Color(0xFF1F2937),
    muted: Color(0xFF6B7280),
    border: Color(0x1F1F2937),
  );

  static const ReaderPaperPalette sepia = ReaderPaperPalette(
    bg: Color(0xFFF4ECD8),
    fg: Color(0xFF433422),
    muted: Color(0xFF78644C),
    border: Color(0x24433422),
  );

  static const ReaderPaperPalette night = ReaderPaperPalette(
    bg: Color(0xFF121620),
    fg: Color(0xFFE2E8F0),
    muted: Color(0xFF94A3B8),
    border: Color(0x1FE2E8F0),
  );

  static ReaderPaperPalette? forTheme(ReaderPaperTheme theme) => switch (theme) {
        ReaderPaperTheme.paper => paper,
        ReaderPaperTheme.sepia => sepia,
        ReaderPaperTheme.night => night,
        ReaderPaperTheme.auto => null,
      };
}
