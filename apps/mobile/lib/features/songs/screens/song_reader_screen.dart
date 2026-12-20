import 'package:flutter/material.dart';
import 'package:share_plus/share_plus.dart';

import '../../../core/config/app_config.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/link/deep_link_service.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../features/engines/scripture/models/scripture_theme_state.dart';
import '../../../shared/services/reader_appearance.dart';
import '../../../shared/services/reader_fonts_service.dart';
import '../../../shared/ui/app_staggered_entrance.dart';
import '../../../shared/ui/language_meta.dart';
import '../models/song.dart';
import '../services/songs_catalog_service.dart';
import '../services/song_transliteration_controller.dart';

/// Card-free editorial lyrics reader that automatically adapts to the app's
/// active Light, Dark Slate, or AMOLED theme tokens.
class SongReaderScreen extends StatefulWidget {
  final String? songId;
  final Song? initialSong;

  const SongReaderScreen({super.key, this.songId, this.initialSong});

  @override
  State<SongReaderScreen> createState() => _SongReaderScreenState();
}

class _SongReaderScreenState extends State<SongReaderScreen> {
  late final SongTransliterationController _translit;
  final ReaderAppearance _appearance = ReaderAppearance();
  final ScrollController _scrollController = ScrollController();
  Song? _song;
  bool _loading = false;

  String get _effectiveId => widget.songId ?? widget.initialSong?.id ?? '';

  @override
  void initState() {
    super.initState();
    _appearance.addListener(_onAppearanceChanged);
    ReaderFontsService.instance.addListener(_onAppearanceChanged);
    _appearance.loadFromPrefs();
    _translit = SongTransliterationController()..addListener(_onChanged);
    _translit.load();
    _song = widget.initialSong;
    if (_song != null && _song!.language.isNotEmpty) {
      _appearance.languageCode = _song!.language;
    }
    if ((_song == null || _song!.verses.isEmpty) && _effectiveId.isNotEmpty) {
      _loadSong();
    }
  }

  Future<void> _loadSong() async {
    setState(() => _loading = true);
    try {
      final loaded = await SongsCatalogService().getSong(_effectiveId);
      if (mounted) {
        setState(() {
          _song = loaded ?? widget.initialSong ?? const Song.empty();
          if (_song != null && _song!.language.isNotEmpty) {
            _appearance.languageCode = _song!.language;
          }
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() => _song = widget.initialSong ?? const Song.empty());
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  void dispose() {
    _appearance.removeListener(_onAppearanceChanged);
    ReaderFontsService.instance.removeListener(_onAppearanceChanged);
    _translit.removeListener(_onChanged);
    _translit.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  void _onAppearanceChanged() {
    if (!mounted) return;
    if (_scrollController.hasClients) {
      final maxExtent = _scrollController.position.maxScrollExtent;
      final ratio = maxExtent > 0 ? _scrollController.offset / maxExtent : 0.0;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted || !_scrollController.hasClients) return;
        final newMax = _scrollController.position.maxScrollExtent;
        if (newMax > 0) {
          _scrollController.jumpTo((ratio * newMax).clamp(0.0, newMax));
        }
      });
    }
    setState(() {});
  }

  void _onChanged() {
    if (mounted) setState(() {});
  }

  bool get _showTranslit => _translit.showTransliteration;

  void _shareSong(Song s, String title) {
    final link = DeepLinkService.song(s.id);
    final text = s.formatShareText(
      link: link,
      romanized: _showTranslit,
      fallbackAttribution: AppConfig.appName,
    );
    Share.share(text, subject: title);
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final song = _song;
    final translitAvailable = song?.hasTransliteration ?? false;

    if (_loading) {
      return Scaffold(
        backgroundColor: tokens.background,
        body: Center(child: CircularProgressIndicator(color: tokens.accent)),
      );
    }

    if (song == null || song.id.isEmpty) {
      return Scaffold(
        backgroundColor: tokens.background,
        appBar: AppBar(
          automaticallyImplyLeading: false,
          backgroundColor: tokens.background,
          elevation: 0,
        ),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24.0),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(
                  Icons.music_off_outlined,
                  size: 48,
                  color: tokens.onSurfaceMuted,
                ),
                const SizedBox(height: 16),
                Text(
                  'Song not found',
                  style: theme.textTheme.titleMedium?.copyWith(
                    color: tokens.onSurface,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  'This song could not be loaded. It may have been removed or the link is invalid.',
                  textAlign: TextAlign.center,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: tokens.onSurfaceMuted,
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    }

    final s = song;
    final title = _showTranslit && (s.titleRoman?.isNotEmpty ?? false)
        ? s.titleRoman!
        : s.title;
    final resolvedFamily = ScriptureThemeCatalog.resolveFontFamily(
      _appearance.fontFamily,
      _appearance.languageCode,
    );
    final collapseActions =
        needsCollapsedActions(MediaQuery.sizeOf(context).width);
    final langLabel =
        LanguageMeta.fromCode(s.language).englishName.toUpperCase();

    return Scaffold(
      backgroundColor: tokens.background,
      appBar: AppBar(
        automaticallyImplyLeading: false,
        titleSpacing: 16,
        backgroundColor: tokens.background,
        elevation: 0,
        title: Text(
          s.collection ?? 'Songbook',
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            color: tokens.onSurfaceMuted,
            fontWeight: FontWeight.w600,
            fontSize: 15,
          ),
        ),
        actions: collapseActions
            ? [
                PopupMenuButton<String>(
                  icon: Icon(Icons.more_vert, color: tokens.onSurfaceMuted),
                  tooltip: 'Song options',
                  onSelected: (value) {
                    if (value == 'translit') {
                      _translit.showTransliteration = !_showTranslit;
                    } else if (value == 'font_inc') {
                      _appearance.fontSize =
                          (_appearance.fontSize + 1).clamp(14.0, 26.0);
                    } else if (value == 'font_dec') {
                      _appearance.fontSize =
                          (_appearance.fontSize - 1).clamp(14.0, 26.0);
                    } else if (value == 'share') {
                      _shareSong(s, title);
                    }
                  },
                  itemBuilder: (_) => [
                    if (translitAvailable)
                      PopupMenuItem(
                        value: 'translit',
                        child: Text(_showTranslit
                            ? 'Show original script'
                            : 'Show Romanized'),
                      ),
                    const PopupMenuItem(
                        value: 'font_inc', child: Text('Increase font size')),
                    const PopupMenuItem(
                        value: 'font_dec', child: Text('Decrease font size')),
                    const PopupMenuItem(value: 'share', child: Text('Share')),
                  ],
                ),
              ]
            : [
                if (translitAvailable)
                  IconButton(
                    tooltip: _showTranslit
                        ? 'Show original script'
                        : 'Show Romanized',
                    icon: Icon(
                      Icons.translate_rounded,
                      color:
                          _showTranslit ? tokens.accent : tokens.onSurfaceMuted,
                      size: 21,
                    ),
                    onPressed: () {
                      _translit.showTransliteration = !_showTranslit;
                    },
                  ),
                IconButton(
                  tooltip: 'Decrease font size',
                  icon: Icon(Icons.text_decrease_rounded,
                      color: tokens.onSurfaceMuted, size: 20),
                  onPressed: () => _appearance.fontSize =
                      (_appearance.fontSize - 1).clamp(14.0, 26.0),
                ),
                IconButton(
                  tooltip: 'Increase font size',
                  icon: Icon(Icons.text_increase_rounded,
                      color: tokens.onSurfaceMuted, size: 20),
                  onPressed: () => _appearance.fontSize =
                      (_appearance.fontSize + 1).clamp(14.0, 26.0),
                ),
                IconButton(
                  tooltip: 'Share',
                  icon: Icon(Icons.share_outlined,
                      color: tokens.onSurfaceMuted, size: 21),
                  onPressed: () => _shareSong(s, title),
                ),
              ],
      ),
      body: Scrollbar(
        controller: _scrollController,
        child: SingleChildScrollView(
          controller: _scrollController,
          physics: const AlwaysScrollableScrollPhysics(
            parent: BouncingScrollPhysics(),
          ),
          padding: EdgeInsets.fromLTRB(
            20,
            12,
            20,
            MediaQuery.paddingOf(context).bottom + 36,
          ),
          child: MaxWidthBox(
            maxWidth: kReadingMaxWidth,
            padding: EdgeInsets.zero,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                AppContentSwitcher(
                  child: Column(
                    key: ValueKey('header_${_showTranslit}_${s.id}'),
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 3,
                            ),
                            decoration: BoxDecoration(
                              color: tokens.accent.withValues(alpha: 0.14),
                              borderRadius: BorderRadius.circular(6),
                            ),
                            child: Text(
                              langLabel,
                              style: TextStyle(
                                color: tokens.accentText,
                                fontSize: 11,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                          if (s.collection != null &&
                              s.collection!.trim().isNotEmpty) ...[
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                s.collection!,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: theme.textTheme.bodySmall?.copyWith(
                                  color: tokens.onSurfaceMuted,
                                  fontSize: 13,
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                      const SizedBox(height: 10),
                      Text(
                        title,
                        style: theme.textTheme.headlineSmall?.copyWith(
                          color: tokens.onSurface,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      if (!_showTranslit &&
                          (s.titleRoman?.isNotEmpty ?? false)) ...[
                        const SizedBox(height: 4),
                        Text(
                          s.titleRoman!,
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: tokens.onSurfaceMuted,
                          ),
                        ),
                      ],
                      if (s.author != null && s.author!.trim().isNotEmpty) ...[
                        const SizedBox(height: 4),
                        Text(
                          'By ${s.author!}',
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: tokens.onSurfaceMuted,
                            fontSize: 13,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 18),
                Divider(height: 1, thickness: 1, color: tokens.surfaceBorder),
                const SizedBox(height: 24),
                AppContentSwitcher(
                  child: AnimatedDefaultTextStyle(
                    key: ValueKey('verses_${_showTranslit}_${s.id}'),
                    duration: AppMotion.resolve(context, AppMotion.fast),
                    curve: AppMotion.decelerate,
                    style: TextStyle(
                      color: tokens.onSurface,
                      fontFamily: resolvedFamily,
                      fontSize: _appearance.fontSize,
                      height: 1.75,
                      fontWeight: _appearance.fontWeight,
                      fontStyle: _appearance.fontStyle,
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        for (var i = 0; i < s.verses.length; i++) ...[
                          AppStaggeredEntrance(
                            index: i,
                            child: _StanzaBlock(
                              number: i + 1,
                              primaryText: s.verses[i],
                              romanText: _showTranslit ? _romanAt(i) : null,
                              showRoman: _showTranslit,
                              textColor: tokens.onSurface,
                              romanColor: tokens.onSurfaceMuted,
                              accentColor: tokens.accent,
                              fontSize: _appearance.fontSize,
                              fontFamily: resolvedFamily,
                              fontWeight: _appearance.fontWeight,
                              fontStyle: _appearance.fontStyle,
                            ),
                          ),
                          if (i != s.verses.length - 1)
                            const SizedBox(height: 28),
                        ],
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  String _romanAt(int i) {
    final versesRoman = _song?.versesRoman ?? const <String>[];
    if (i < 0 || i >= versesRoman.length) return '';
    return versesRoman[i];
  }
}

/// Card-free editorial stanza: left-gutter tabular index + flowing lyric lines.
class _StanzaBlock extends StatelessWidget {
  final int number;
  final String primaryText;
  final String? romanText;
  final bool showRoman;
  final Color textColor;
  final Color romanColor;
  final Color accentColor;
  final double fontSize;
  final String? fontFamily;
  final FontWeight fontWeight;
  final FontStyle fontStyle;

  const _StanzaBlock({
    required this.number,
    required this.primaryText,
    this.romanText,
    required this.showRoman,
    required this.textColor,
    required this.romanColor,
    required this.accentColor,
    required this.fontSize,
    this.fontFamily,
    this.fontWeight = FontWeight.normal,
    this.fontStyle = FontStyle.normal,
  });

  @override
  Widget build(BuildContext context) {
    final displayText = showRoman && (romanText?.isNotEmpty ?? false)
        ? romanText!
        : primaryText;

    return Row(
      crossAxisAlignment: CrossAxisAlignment.baseline,
      textBaseline: TextBaseline.alphabetic,
      children: [
        SizedBox(
          width: 24,
          child: Text(
            '$number',
            style: TextStyle(
              color: accentColor,
              fontSize: 13,
              fontWeight: FontWeight.w700,
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Text(
            displayText,
            style: TextStyle(
              color: textColor,
              fontSize: fontSize,
              height: 1.75,
              fontFamily: fontFamily,
              fontWeight: fontWeight,
              fontStyle: fontStyle,
            ),
          ),
        ),
      ],
    );
  }
}
