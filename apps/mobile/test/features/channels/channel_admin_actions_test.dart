
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/channel.dart';
import 'package:mobile/core/models/user.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/channels/channel_service.dart';
import 'package:mobile/features/channels/channels_screen.dart';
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
    const Channel(id: 'one', title: 'Grace Community', avatarUrl: ''),
    const Channel(id: 'two', title: 'Faith Community', avatarUrl: ''),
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

void main() {
  testWidgets('suspend and restore show one row loader, badge, and outcomes', (tester) async {
    final service = await _mount(tester, textScale: 2);
    final suspend = _action('one', 'Suspend channel');
    final remove = _action('one', 'Remove channel');
    expect(find.text('Suspended'), findsNothing);
    await tester.ensureVisible(suspend);
    await tester.pump();
    expect(suspend.hitTestable(), findsOneWidget);
    await tester.tap(suspend.hitTestable());
    await tester.pump();
    expect(service.toggleCalls, ['one']);
    final rowSpinner = _inRow('one', find.byType(CircularProgressIndicator));
    expect(rowSpinner, findsOneWidget);
    expect(tester.widget<CircularProgressIndicator>(rowSpinner).semanticsLabel,
        'Suspending channel');
    expect(find.text('Channel suspended'), findsNothing);
    expect(find.text('Suspended'), findsNothing);
    expect(tester.widget<TextButton>(find.descendant(of: remove, matching: find.byType(TextButton))).onPressed, isNull);

    final otherSuspend = _action('two', 'Suspend channel');
    await tester.ensureVisible(otherSuspend);
    expect(tester.widget<TextButton>(find.descendant(of: otherSuspend, matching: find.byType(TextButton))).onPressed, isNotNull);
    service.toggleRequests['one']!.complete(true);
    await tester.pumpAndSettle();
    expect(rowSpinner, findsNothing);
    expect(_inRow('one', find.text('Suspended')), findsOneWidget);
    expect(find.text('Channel suspended'), findsOneWidget);

    final restore = _action('one', 'Restore channel');
    await tester.ensureVisible(restore);
    await tester.pump();
    expect(restore.hitTestable(), findsOneWidget);
    await tester.tap(restore.hitTestable());
    await tester.pump();
    expect(tester.widget<CircularProgressIndicator>(rowSpinner).semanticsLabel,
        'Restoring channel');
    service.toggleRequests['one']!.complete(false);
    await tester.pump();
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(rowSpinner, findsNothing);
    expect(_inRow('one', find.text('Suspended')), findsOneWidget);
    expect(find.text('Could not restore the channel. Try again.'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('remove waits for confirmation and success; failure leaves the row', (tester) async {
    final service = await _mount(tester);
    final remove = _action('one', 'Remove channel');
    final row = find.byKey(const ValueKey('one'));
    final spinner = _inRow('one', find.byType(CircularProgressIndicator));

    await tester.tap(remove);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(service.removalCalls, isEmpty);

    Future<void> removeConfirmed() async {
      await tester.tap(remove);
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(ElevatedButton, 'Remove'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      expect(spinner, findsOneWidget);
      expect(tester.widget<CircularProgressIndicator>(spinner).semanticsLabel,
          'Removing channel');
      expect(row, findsOneWidget);
      expect(find.text('Channel removed'), findsNothing);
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
