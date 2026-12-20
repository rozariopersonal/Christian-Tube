import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bible/models/bible_settings.dart';
import 'package:mobile/features/bible/services/bible_settings_service.dart';
import 'package:mobile/features/engines/scripture/services/bible_recent_versions_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  test('loadSettings returns defaults when empty', () async {
    final service = BibleSettingsService();
    final settings = await service.loadSettings();

    expect(settings.lastVersion, isNull);
    expect(settings.lastBook, isNull);
    expect(settings.lastChapter, 1);
    expect(settings.hasProgress, isFalse);
  });

  test('saveReadingProgress persists and loadSettings restores progress', () async {
    final service = BibleSettingsService();
    await service.saveReadingProgress('KJV', 'John', 3);

    final loaded = await service.loadSettings();
    expect(loaded.lastVersion, 'KJV');
    expect(loaded.lastBook, 'John');
    expect(loaded.lastChapter, 3);
    expect(loaded.hasProgress, isTrue);
    await service.saveReadingProgress('KJV', 'John', 4);
    expect(await BibleRecentVersionsService().getFrequencyMap(), isEmpty);
  });

  test('saveSettings persists explicit BibleSettings', () async {
    final service = BibleSettingsService();
    await service.saveSettings(
      const BibleSettings(
        lastVersion: 'NASB',
        lastBook: 'Psalms',
        lastChapter: 23,
      ),
    );

    final loaded = await service.loadSettings();
    expect(loaded.lastVersion, 'NASB');
    expect(loaded.lastBook, 'Psalms');
    expect(loaded.lastChapter, 23);
  });
}
