import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/engines/scripture/models/scripture_theme_state.dart';
import 'package:mobile/shared/controllers/reader_font_picker_controller.dart';
import 'package:mobile/shared/services/reader_appearance.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  const outfit = ScriptureFontOption(
      id: 'Outfit', name: 'Outfit', subtitle: 'Modern Clean');
  const lora =
      ScriptureFontOption(id: 'Lora', name: 'Lora', subtitle: 'Warm Editorial');

  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('Selection is pending until registration and persists after closing',
      () async {
    final appearance = ReaderAppearance();
    final request = Completer<bool>();
    final controller = ReaderFontPickerController(
      appearance: appearance,
      selectedLanguages: const ['en', 'ta'],
      isReady: (_) => false,
      ensureFont: (id, language) => request.future,
    );
    final result = controller.selectFont(outfit);
    expect(controller.state.selectedFont, 'Outfit');
    expect(controller.state.pendingFont, 'Outfit');
    expect(appearance.fontFamily, 'Lora');
    controller.dispose();
    request.complete(true);
    await result;
    expect(appearance.fontFamily, 'Outfit');
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString(ReaderAppearance.fontPrefKey('en')), 'Outfit');
    appearance.dispose();
  });

  test('A failed newer selection restores the committed font', () async {
    final appearance = ReaderAppearance();
    final requests = <String, Completer<bool>>{};
    final controller = ReaderFontPickerController(
      appearance: appearance,
      selectedLanguages: const ['en'],
      isReady: (_) => false,
      ensureFont: (id, language) => (requests[id] = Completer<bool>()).future,
    );
    final first = controller.selectFont(outfit);
    final second = controller.selectFont(lora);
    requests['Outfit']!.complete(true);
    requests['Lora']!.complete(false);
    await Future.wait([first, second]);
    expect(controller.state.selectedFont, 'Lora');
    expect(controller.state.failedFont, 'Lora');
    expect(controller.state.pendingFont, isNull);
    expect(appearance.fontFamily, 'Lora');
    controller.dispose();
    appearance.dispose();
  });

  test('Language names are normalized and style filtering is local', () {
    final appearance = ReaderAppearance();
    final controller = ReaderFontPickerController(
      appearance: appearance,
      selectedLanguages: const ['English', 'ta', 'tam', 'All'],
      isReady: (_) => true,
    );
    expect(controller.languages, ['en', 'ta']);
    controller.selectCategory('sans');
    expect(
        controller.fonts.every(
            (font) => ReaderFontPickerController.categoryFor(font) == 'sans'),
        isTrue);
    controller.selectLanguage('ta');
    expect(controller.state.language, 'ta');
    expect(controller.state.category, 'all');
    controller.dispose();
    appearance.dispose();
  });
}
