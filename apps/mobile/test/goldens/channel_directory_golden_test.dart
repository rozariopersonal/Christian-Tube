import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/channel.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/shared/ui/channel_admin_actions.dart';
import 'package:mobile/shared/ui/channel_directory_filters.dart';

// Match the existing shared UI goldens' cross-platform tolerance.
class _TolerantGoldenComparator extends LocalFileComparator {
  _TolerantGoldenComparator(super.testFile);

  @override
  Future<bool> compare(Uint8List imageBytes, Uri golden) async {
    final result = await GoldenFileComparator.compareLists(
      imageBytes,
      await getGoldenBytes(golden),
    );
    if (result.passed || result.diffPercent <= 0.02) return true;
    final error = await generateFailureOutput(result, golden, basedir);
    throw FlutterError(error);
  }
}

void main() {
  setUpAll(() {
    goldenFileComparator = _TolerantGoldenComparator(
      Uri.parse('test/goldens/channel_directory_golden_test.dart'),
    );
  });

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
