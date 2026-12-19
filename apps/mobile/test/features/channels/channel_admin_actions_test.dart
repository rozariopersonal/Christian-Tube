
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/channel.dart';
import 'package:mobile/core/models/user.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/channels/channel_service.dart';
import 'package:mobile/features/channels/channels_screen.dart';
import 'package:mobile/shared/ui/app_choice_chip.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Admin extends ChangeNotifier implements AuthService {
  @override
  bool get isAdmin => true;

  @override
  User? get currentUser => null;

  @override
  dynamic noSuchMethod(Invocation invocation) =>
      super.noSuchMethod(invocation);
}

class _Channels extends ChangeNotifier implements ChannelService {
  @override
  final channels = <Channel>[
    const Channel(id: 'one', title: 'Grace Community', avatarUrl: '', isSubscribed: true),
    const Channel(id: 'two', title: 'Faith Community', avatarUrl: '', isSubscribed: true),
  ];

  final toggleRequests = <String, Completer<bool>>{};
  final removalRequests = <String, Completer<bool>>{};
  final toggleCalls = <String>[];
  final removalCalls = <String>[];

  @override
  List<Map<String, dynamic>> get channelRequests => const [];
  @override
  bool get isLoading => false;
  @override
  bool get isLoadingRequests => false;
  @override
  Future<void> fetchAdminChannels() async {}
  @override
  Future<void> fetchRequests() async {}
  @override
  Future<void> loadSubscriptions() async {}

  @override
  Future<bool> toggleChannelActive(Channel channel) async {
    toggleCalls.add(channel.id);
    final ok = await (toggleRequests[channel.id] = Completer<bool>()).future;
    if (ok) {
      final index = channels.indexWhere((row) => row.id == channel.id);
      channels[index] = channel.copyWith(isActive: !channel.isActive);
      notifyListeners();
    }
    return ok;
  }

  @override
  Future<bool> removeChannel(String id) async {
    removalCalls.add(id);
    final ok = await (removalRequests[id] = Completer<bool>()).future;
    if (ok) {
      channels.removeWhere((row) => row.id == id);
      notifyListeners();
    }
    return ok;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) =>
      super.noSuchMethod(invocation);
}

Finder _inRow(String id, Finder matching) => find.descendant(
      of: find.byKey(ValueKey(id)),
      matching: matching,
    );

Finder _action(String id, String name) => _inRow(id, find.byTooltip(name));

Future<_Channels> _mount(WidgetTester tester, {double textScale = 1.0}) async {
  SharedPreferences.setMockInitialValues({});
  tester.view.physicalSize = Size(textScale > 1 ? 320 : 400, textScale > 1 ? 1080 : 860);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final service = _Channels();
  final auth = _Admin();
  addTearDown(service.dispose);
  addTearDown(auth.dispose);

  await tester.pumpWidget(MaterialApp(
    builder: (context, child) => MediaQuery(
      data: MediaQuery.of(context).copyWith(
        textScaler: TextScaler.linear(textScale),
      ),
      child: child!,
    ),
    home: ChannelsScreen(
      authService: auth,
      channelService: service,
      refreshPendingRequests: () async {},
    ),
  ));
  await tester.pumpAndSettle();
  return service;
}

Future<void> _selectAction(WidgetTester tester, String id, String action) async {
  final menu = _action(id, 'Channel options');
  await Scrollable.ensureVisible(tester.element(menu), alignment: 0.5);
  await tester.pumpAndSettle();
  await tester.tap(menu);
  await tester.pumpAndSettle();
  await tester.tap(find.text(action));
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 350));
}

void main() {
  testWidgets('administration defaults to Following and switches filters', (tester) async {
    final service = await _mount(tester);
    service.channels[1] = service.channels[1].copyWith(isSubscribed: false);
    service.notifyListeners();
    await tester.pumpAndSettle();
    expect(find.text('Grace Community'), findsOneWidget);
    expect(find.text('Faith Community'), findsNothing);
    expect(find.text('All'), findsNothing);
    final following = find.widgetWithText(AppChoiceChip, 'Following');
    expect(tester.widget<AppChoiceChip>(following).selected, isTrue);
    await tester.tap(following);
    await tester.pumpAndSettle();
    expect(find.text('Faith Community'), findsOneWidget);
    expect(tester.widget<AppChoiceChip>(following).selected, isFalse);
  });

  testWidgets('suspend and restore show row progress and outcomes', (tester) async {
    final service = await _mount(tester, textScale: 2);
    final spinner = _inRow('one', find.byType(CircularProgressIndicator));
    expect(_inRow('one', find.text('Suspended')), findsNothing);
    await _selectAction(tester, 'one', 'Suspend');
    expect(service.toggleCalls, ['one']);
    expect(spinner, findsOneWidget);
    expect(tester.widget<CircularProgressIndicator>(spinner).semanticsLabel, 'Suspending channel');
    expect(_inRow('one', find.text('Suspended')), findsNothing);
    expect(_action('two', 'Channel options'), findsOneWidget);
    service.toggleRequests['one']!.complete(true);
    await tester.pumpAndSettle();
    expect(spinner, findsNothing);
    expect(_inRow('one', find.text('Suspended')), findsOneWidget);
    expect(find.text('Channel suspended'), findsOneWidget);
    await _selectAction(tester, 'one', 'Restore');
    expect(tester.widget<CircularProgressIndicator>(spinner).semanticsLabel, 'Restoring channel');
    service.toggleRequests['one']!.complete(false);
    await tester.pump();
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(spinner, findsNothing);
    expect(_inRow('one', find.text('Suspended')), findsOneWidget);
    expect(find.text('Could not restore the channel. Try again.'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('remove waits for confirmation and success; failure leaves the row', (tester) async {
    final service = await _mount(tester);
    final row = find.byKey(const ValueKey('one'));
    final spinner = _inRow('one', find.byType(CircularProgressIndicator));
    await _selectAction(tester, 'one', 'Remove');
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(service.removalCalls, isEmpty);

    Future<void> removeConfirmed() async {
      await _selectAction(tester, 'one', 'Remove');
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(ElevatedButton, 'Remove'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      expect(spinner, findsOneWidget);
      expect(tester.widget<CircularProgressIndicator>(spinner).semanticsLabel, 'Removing channel');
      expect(row, findsOneWidget);
    }

    await removeConfirmed();
    service.removalRequests['one']!.complete(false);
    await tester.pumpAndSettle();
    expect(row, findsOneWidget);
    expect(spinner, findsNothing);
    expect(find.text('Could not remove the channel. Try again.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    await removeConfirmed();
    service.removalRequests['one']!.complete(true);
    await tester.pumpAndSettle();
    expect(row, findsNothing);
    expect(find.text('Channel removed'), findsOneWidget);
    expect(service.removalCalls, ['one', 'one']);
  });
}
