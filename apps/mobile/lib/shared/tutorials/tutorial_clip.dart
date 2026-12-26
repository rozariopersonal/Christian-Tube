import 'package:flutter/services.dart';

import '../../core/theme/app_tokens.dart';

/// Bundled offline feature tutorial clips under `assets/tutorials/`.
enum TutorialClip {
  videoSearch(
    id: 'video_search',
    fabLabel: 'How Search & Moments work',
    prefKey: 'tutorial_fab_dismissed_video_search',
    clipAssetPath: 'assets/tutorials/clips/video_search.min.js',
  ),
  bibleReader(
    id: 'bible_reader',
    fabLabel: 'How Bible Switch, Note, AI & Study work',
    prefKey: 'tutorial_fab_dismissed_bible_reader',
    clipAssetPath: 'assets/tutorials/clips/bible_reader.min.js',
  ),
  books(
    id: 'books',
    fabLabel: 'Zac & Annie Poonen Books Tour',
    prefKey: 'tutorial_fab_dismissed_books',
    clipAssetPath: 'assets/tutorials/clips/books.min.js',
  ),
  articles(
    id: 'articles',
    fabLabel: 'How Articles & Ask AI work',
    prefKey: 'tutorial_fab_dismissed_articles',
    clipAssetPath: 'assets/tutorials/clips/articles.min.js',
  );

  const TutorialClip({
    required this.id,
    required this.fabLabel,
    required this.prefKey,
    required this.clipAssetPath,
  });

  final String id;
  final String fabLabel;
  final String prefKey;
  final String clipAssetPath;
}

/// Loads and assembles self-contained offline HTML for embedded WebView playback.
class TutorialAssetLoader {
  TutorialAssetLoader._();

  static const String _cssPath = 'assets/tutorials/tutorials.min.css';
  static const String _enginePath = 'assets/tutorials/tutorial_engine.min.js';

  /// Maps [AppTokens] to the tutorial engine's theme identifier.
  static String resolveThemeKey(AppTokens tokens) {
    if (!tokens.isDark) return 'light';
    return tokens.background.computeLuminance() == 0.0 ? 'amoled' : 'dark';
  }

  /// Reads the compiled CSS, engine JS, and clip JS from [bundle] (or [rootBundle])
  /// and merges them into one zero-network HTML document for `InAppWebView`.
  static Future<String> loadEmbedHtml({
    required TutorialClip clip,
    required String themeKey,
    AssetBundle? bundle,
  }) async {
    final assetBundle = bundle ?? rootBundle;
    final parts = await Future.wait<String>([
      assetBundle.loadString(_cssPath),
      assetBundle.loadString(_enginePath),
      assetBundle.loadString(clip.clipAssetPath),
    ]);
    final css = parts[0];
    final engineJs = parts[1];
    final clipJs = parts[2];

    return '<!DOCTYPE html>'
        '<html lang="en">'
        '<head>'
        '<meta charset="UTF-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1.0,maximum-scale=1.0,user-scalable=no">'
        '<style>$css</style>'
        '</head>'
        '<body class="bg-[var(--background)] text-[var(--foreground)] antialiased m-0 p-0">'
        '<div id="app-root"></div>'
        '<script>window.__TUTORIAL_CONFIG__={embed:true,theme:"$themeKey",clipId:"${clip.id}"};</script>'
        '<script>$engineJs</script>'
        '<script>$clipJs</script>'
        '<script>window.ChristianTutorialEngine.mount({clipIds:["${clip.id}"],embed:true,theme:"$themeKey"});</script>'
        '</body>'
        '</html>';
  }
}
