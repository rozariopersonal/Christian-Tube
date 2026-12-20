import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/core/theme/highlight_palette.dart';
import 'package:mobile/core/theme/theme_service.dart';
import 'package:mobile/features/profile/widgets/profile_watch_history_carousel.dart';
import 'package:mobile/features/profile/widgets/settings_appearance_tab.dart';
import 'package:mobile/shared/ui/channel_selection_indicator.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('YouTube Black persists and keeps contrast in light and dark',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    final service = ThemeService();
    await tester.pumpWidget(MaterialApp(
        home: Scaffold(
      body: SettingsAppearanceTab(themeService: service),
    )));
    await tester.pumpAndSettle();
    final row = find.widgetWithText(ListTile, 'YouTube Black');
    await tester.ensureVisible(row);
    await tester.pumpAndSettle();
    await tester.tap(row);
    await tester.pumpAndSettle();
    expect(service.colorTheme, AppColorTheme.youtubeBlack);
    final indicator = find.descendant(of: row, matching: find.byType(ChannelSelectionIndicator));
    expect(tester.widget<ChannelSelectionIndicator>(indicator).selected, isTrue);
    final light = service.lightTheme.colorScheme;
    final dark = service.darkTheme.colorScheme;
    expect(light.primary.computeLuminance(), lessThan(0.1));
    expect(light.onPrimary.computeLuminance(), greaterThan(0.9));
    expect(dark.primary.computeLuminance(), greaterThan(0.9));
    expect(dark.onPrimary.computeLuminance(), lessThan(0.1));
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('theme_color_preference'), 'youtubeBlack');
    final restored = ThemeService();
    await tester.pumpAndSettle();
    expect(restored.colorTheme, AppColorTheme.youtubeBlack);
    expect(HighlightPalette.count, 28);
    expect(HighlightPalette.nameFor(0), 'Sapphire Blue Light');
    expect(HighlightPalette.nameFor(27), 'Cyan Teal Deep');
    await tester.pumpWidget(const SizedBox());
    service.dispose();
    restored.dispose();
  });

  testWidgets('Watch History accommodates two-line titles at large text sizes',
      (tester) async {
    final video = Video(
      id: 'test',
      title: 'A long watch history title that occupies two lines',
      thumbnailUrl: '',
      channelId: 'channel',
      channelTitle: 'A channel name',
      publishedAt: DateTime(2024),
    );
    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      tester.view.physicalSize = Size(width, 800);
      tester.view.devicePixelRatio = 1;
      await tester.pumpWidget(MaterialApp(
          home: MediaQuery(
        data: MediaQueryData(
            size: Size(width, 800), textScaler: const TextScaler.linear(2)),
        child: Scaffold(
            body: ProfileWatchHistoryCarousel(
          videos: [video],
          onOpen: (_) {},
        )),
      )));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(tester.getSize(find.byType(ProfileWatchHistoryCarousel)).height,
          greaterThan(150));
      expect(find.text(video.channelTitle), findsOneWidget);
    }
    tester.view.reset();
  });
}
