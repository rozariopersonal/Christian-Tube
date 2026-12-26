import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/shared/tutorials/tutorial_clip.dart';

class _FakeBundle extends CachingAssetBundle {
  _FakeBundle(this._entries);

  final Map<String, String> _entries;

  @override
  Future<ByteData> load(String key) =>
      Future.error(UnsupportedError('Unexpected binary load: $key'));

  @override
  Future<String> loadString(String key, {bool cache = true}) async {
    final val = _entries[key];
    if (val == null) throw StateError('Missing asset: $key');
    return val;
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('resolveThemeKey maps light, dark, and AMOLED tokens accurately', () {
    expect(TutorialAssetLoader.resolveThemeKey(AppTokens.light), 'light');
    expect(TutorialAssetLoader.resolveThemeKey(AppTokens.dark), 'dark');
    expect(
      TutorialAssetLoader.resolveThemeKey(
        AppTokens.dark.copyWith(background: const Color(0xFF000000)),
      ),
      'amoled',
    );
  });

  test('loadEmbedHtml inlines CSS, engine, and clip scripts without external CDNs',
      () async {
    final bundle = _FakeBundle({
      'assets/tutorials/tutorials.min.css': 'body{margin:0}',
      'assets/tutorials/tutorial_engine.min.js': 'window.ChristianTutorialEngine={mount:()=>{}};',
      TutorialClip.bibleReader.clipAssetPath: '/*clip*/',
    });

    final html = await TutorialAssetLoader.loadEmbedHtml(
      clip: TutorialClip.bibleReader,
      themeKey: 'amoled',
      bundle: bundle,
    );

    expect(html, contains('<style>body{margin:0}</style>'));
    expect(
      html,
      contains('window.__TUTORIAL_CONFIG__={embed:true,theme:"amoled",clipId:"bible_reader"};'),
    );
    expect(
      html,
      contains('window.ChristianTutorialEngine.mount({clipIds:["bible_reader"],embed:true,theme:"amoled"});'),
    );
    expect(html, isNot(contains('https://')));
  });

  test('loadEmbedHtml reads all 4 real bundled tutorial clips from rootBundle',
      () async {
    for (final clip in TutorialClip.values) {
      final html = await TutorialAssetLoader.loadEmbedHtml(
        clip: clip,
        themeKey: 'dark',
      );
      expect(html, contains(clip.id));
      expect(html, contains('window.ChristianTutorialEngine.mount'));
      expect(html, isNot(contains('https://')));
    }
  });
}
