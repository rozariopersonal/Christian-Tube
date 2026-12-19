import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:mobile/core/config/app_config.dart';
import 'package:mobile/features/profile/widgets/environment_selector.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    AppConfig.channel = 'alpha';
    AppConfig.environment = AppEnvironment.alpha;
  });

  test('alpha selection persists and resolves the backend', () async {
    await AppConfig.selectEnvironment(AppEnvironment.beta);
    expect(AppConfig.environment, AppEnvironment.beta);
    expect(AppConfig.apiBaseUrl, 'https://christianapp-beta.onrender.com');
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('ct_selected_environment'), 'beta');
    await AppConfig.selectEnvironment(AppEnvironment.prod);
    expect(AppConfig.apiBaseUrl, 'https://christianapp-zjdh.onrender.com');
  });

  test('other builds cannot switch environments', () async {
    AppConfig.channel = 'prod';
    await expectLater(
      AppConfig.selectEnvironment(AppEnvironment.alpha),
      throwsStateError,
    );
    expect(AppConfig.canSwitchEnvironment, isFalse);
  });

  testWidgets('selector marks current environment and offers the others', (
    tester,
  ) async {
    AppEnvironment? selected;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: EnvironmentSelector(onSelect: (value) => selected = value),
        ),
      ),
    );
    final chips = tester
        .widgetList<ChoiceChip>(find.byType(ChoiceChip))
        .toList();
    expect(chips.map((chip) => chip.selected), [true, false, false]);
    await tester.tap(find.text('BETA'));
    expect(selected, AppEnvironment.beta);
  });
}
