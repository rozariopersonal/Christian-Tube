import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/channel.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/shared/ui/channel_admin_actions.dart';
import 'package:mobile/shared/ui/channel_directory_filters.dart';

void main() {
  for (final entry in {
    'light': AppTokens.light,
    'dark': AppTokens.dark,
  }.entries) {
    testWidgets('channel controls in ${entry.key}', (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(440, 320);
      addTearDown(tester.view.reset);

      await tester.pumpWidget(MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: ThemeData(
          brightness: entry.value.isDark ? Brightness.dark : Brightness.light,
          extensions: [entry.value],
        ),
        home: Scaffold(
          backgroundColor: entry.value.background,
          body: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                ChannelDirectoryFilters(
                  status: ChannelDirectoryStatus.following,
                  language: 'ta',
                  isAdmin: true,
                  onStatusChanged: (_) {},
                  onLanguageChanged: (_) {},
                ),
                const SizedBox(height: 12),
                ChannelAdminActions(
                  channel: const Channel(
                    id: 'channel',
                    title: 'Channel',
                    avatarUrl: '',
                    isSubscribed: true,
                  ),
                  favourite: true,
                  onFavourite: () {},
                  onFollow: () {},
                  onToggleActive: () {},
                  onRemove: () {},
                  pending: null,
                ),
              ],
            ),
          ),
        ),
      ));
      await tester.pumpAndSettle();
      await expectLater(
        find.byType(Scaffold),
        matchesGoldenFile('channel_directory_${entry.key}.png'),
      );
    });
  }
}
