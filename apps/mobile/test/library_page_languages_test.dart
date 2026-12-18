import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/shared/services/library_languages_controller.dart';
import 'package:mobile/shared/services/library_page_languages.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  test('local selections stay isolated and are pruned on global changes',
      () async {
    SharedPreferences.setMockInitialValues({});
    final global = LibraryLanguagesController({'en', 'ta', 'hi'});
    final page = LibraryPageLanguages(global);
    addTearDown(global.dispose);
    addTearDown(page.dispose);
    page.setCatalogue(['English', 'Tamil', 'unknown']);
    expect(page.choices, unorderedEquals(['en', 'ta']));
    expect(page.effective.selectedLanguages, {'en', 'ta', 'hi'});
    page.toggle('ta');
    expect(page.effective.selectedLanguages, {'ta'});
    expect(global.state.selectedLanguages, {'en', 'ta', 'hi'});
    expect(
        (await SharedPreferences.getInstance())
            .getStringList('library_languages'),
        isNull);
    await global.selectLanguages({'en'});
    expect(page.localSelection, isEmpty);
    expect(page.effective.selectedLanguages, {'en'});
    page.toggle('en');
    page.setCatalogue(['Tamil']);
    expect(page.localSelection, isEmpty);
  });
}
