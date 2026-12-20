import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mobile/core/models/channel.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/onboarding/widgets/onboarding_channels_card.dart';
import 'package:mobile/shared/ui/channel_selection_row.dart';

void main() {
  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    for (final tokens in [
      AppTokens.light,
      AppTokens.dark,
      AppTokens.dark.copyWith(
        background: AppTokens.dark.scrim,
        surface: AppTokens.dark.scrim,
      ),
    ]) {
      testWidgets(
        'onboarding cards at $width dark=${tokens.isDark} surface=${tokens.surface}',
        (tester) async {
          SharedPreferences.setMockInitialValues({});
          tester.view.devicePixelRatio = 1;
          tester.view.physicalSize = Size(width, 900);
          addTearDown(tester.view.resetDevicePixelRatio);
          addTearDown(tester.view.resetPhysicalSize);
          final selected = <String>{};
          await tester.pumpWidget(
            MaterialApp(
              theme: ThemeData(extensions: [tokens]),
              home: MediaQuery(
                data: MediaQueryData(
                  size: Size(width, 900),
                  textScaler: const TextScaler.linear(2),
                ),
                child: Scaffold(
                  body: SingleChildScrollView(
                    child: StatefulBuilder(
                      builder: (context, update) => OnboardingChannelsCard(
                        channels: const [
                          Channel(
                            id: 'a',
                            title: 'A very long channel name that wraps across multiple lines',
                            avatarUrl: '',
                            videoCount: 1,
                            language: 'ta',
                          ),
                        ],
                        selectedChannelIds: selected,
                        languageNames: 'Tamil',
                        isLoading: false,
                        preferredLanguages: const ['ta'],
                        onToggleChannel: (id) => update(() {
                          if (!selected.add(id)) selected.remove(id);
                        }),
                        onToggleAll: () {},
                      ),
                    ),
                  ),
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
          expect(find.byType(ChannelSelectionRow), findsOneWidget);
          expect(find.text('1 video'), findsOneWidget);
          expect(find.byType(PopupMenuButton), findsNothing);
          await tester.ensureVisible(find.byTooltip('Follow'));
          await tester.tap(find.byTooltip('Follow'));
          await tester.pumpAndSettle();
          expect(selected, {'a'});
          expect(find.text('Following'), findsOneWidget);
          expect(tester.takeException(), isNull);
        },
      );
    }
  }
}
