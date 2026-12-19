import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/channel.dart';
import 'package:mobile/shared/ui/app_choice_chip.dart';
import 'package:mobile/shared/ui/channel_directory_filters.dart';
import 'package:mobile/shared/ui/language_meta.dart';

void main() {
  const channels = [
    Channel(
        id: 'a',
        title: 'Alpha',
        avatarUrl: '',
        languages: ['English'],
        isSubscribed: true),
    Channel(
        id: 'b',
        title: 'Beta',
        avatarUrl: '',
        languages: ['ta-IN', 'en'],
        isSubscribed: true),
    Channel(
        id: 'c',
        title: 'Gamma',
        avatarUrl: '',
        languages: ['ta'],
        isActive: false),
  ];

  test('status and language filters combine without changing order', () {
    List<Channel> filtered(ChannelDirectoryStatus? status, String? language) =>
        filterChannelDirectory(channels,
            status: status, language: language, favourites: {'c', 'a'});
    expect(filtered(null, null), channels);
    expect(filtered(ChannelDirectoryStatus.favourites, null),
        [channels[0], channels[2]]);
    expect(filtered(ChannelDirectoryStatus.following, 'ta'), [channels[1]]);
    expect(filtered(ChannelDirectoryStatus.suspended, 'ta'), [channels[2]]);
    expect(filtered(null, 'en'), [channels[0], channels[1]]);
  });

  testWidgets('filters expose global languages and toggle independently',
      (tester) async {
    ChannelDirectoryStatus? status;
    String? language;
    await tester.pumpWidget(MaterialApp(
        home: Scaffold(
      body: StatefulBuilder(
          builder: (context, update) => ChannelDirectoryFilters(
                status: status,
                language: language,
                isAdmin: false,
                onStatusChanged: (value) => update(() => status = value),
                onLanguageChanged: (value) => update(() => language = value),
              )),
    )));
    expect(find.text('Suspended'), findsNothing);
    expect(find.text(LanguageMeta.fromCode('en').shortLabel), findsOneWidget);
    await tester.tap(find.widgetWithText(AppChoiceChip, 'Following'));
    await tester.tap(find.widgetWithText(AppChoiceChip, 'Tamil'));
    await tester.pumpAndSettle();
    expect(status, ChannelDirectoryStatus.following);
    expect(language, 'ta');
    await tester.tap(find.widgetWithText(AppChoiceChip, 'Following'));
    await tester.pumpAndSettle();
    expect(status, isNull);
    expect(language, 'ta');
  });
}
