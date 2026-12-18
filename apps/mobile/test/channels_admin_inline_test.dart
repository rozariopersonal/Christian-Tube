import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/channel.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/channels/channel_service.dart';
import 'package:mobile/features/channels/channels_screen.dart';
import 'package:mobile/shared/ui/channel_avatar.dart';
import 'package:mobile/shared/ui/channel_directory.dart';
import 'package:shared_preferences/shared_preferences.dart';

const capture = bool.fromEnvironment('CHANNEL_ADMIN_SCREENSHOTS');
const boundaryKey = ValueKey('channel-admin-preview');
const normalView = Size(390, 844);

class _Auth extends AuthService {
  @override
  final bool isAdmin;
  _Auth(this.isAdmin) : super(registerAsShared: false, skipInitialLoad: true);
}

class _Channels extends ChangeNotifier implements ChannelService {
  @override
  final channels = <Channel>[
    const Channel(
      id: 'active', title: 'Grace Fellowship',
      avatarUrl: '', videoCount: 48, languages: ['en'],
    ),
    const Channel(
      id: 'paused', title: 'Morning Light Church',
      avatarUrl: '', videoCount: 23, languages: ['en'], isActive: false,
    ),
    const Channel(
      id: 'long', title: 'New Covenant Community and Bible Teaching',
      avatarUrl: '', videoCount: 12, languages: ['en'],
    ),
  ];
  final changes = <String>[];

  @override
  List<Map<String, dynamic>> get channelRequests => [];
  @override
  bool get isLoading => false;
  @override
  bool get isLoadingRequests => false;
  @override
  Future<void> fetchAdminChannels() async {}
  @override
  Future<void> fetchChannels() async {}
  @override
  Future<void> fetchRequests() async {}
  @override
  Future<void> loadSubscriptions() async {}

  @override
  Future<bool> toggleChannelActive(Channel channel) async {
    changes.add(channel.isActive ? 'suspend:${channel.id}' : 'restore:${channel.id}');
    final index = channels.indexWhere((item) => item.id == channel.id);
    channels[index] = channel.copyWith(isActive: !channel.isActive);
    notifyListeners();
    return true;
  }

  @override
  Future<bool> removeChannel(String channelId) async {
    changes.add('remove:$channelId');
    channels.removeWhere((channel) => channel.id == channelId);
    notifyListeners();
    return true;
  }

  @override
  void toggleFollow(String channelId) {
    changes.add('follow:$channelId');
    final index = channels.indexWhere((item) => item.id == channelId);
    final channel = channels[index];
    channels[index] = channel.copyWith(isSubscribed: !channel.isSubscribed);
    notifyListeners();
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Future<_Channels> open(
  WidgetTester tester, {
  bool isAdmin = true,
  Size size = normalView,
  double scale = 1,
  Brightness brightness = Brightness.light,
}) async {
  SharedPreferences.setMockInitialValues({});
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  final auth = _Auth(isAdmin);
  final channels = _Channels();
  addTearDown(auth.dispose);
  addTearDown(channels.dispose);
  final tokens = brightness == Brightness.light ? AppTokens.light : AppTokens.dark;
  await tester.pumpWidget(
    RepaintBoundary(
      key: boundaryKey,
      child: MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: ThemeData(
          useMaterial3: true,
          colorScheme: ColorScheme.fromSeed(
            seedColor: tokens.accent, brightness: brightness,
          ),
          fontFamily: capture ? 'PreviewSans' : null,
          extensions: [tokens],
        ),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
          child: child!,
        ),
        home: ChannelsScreen(authService: auth, channelService: channels),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return channels;
}

Finder firstRow() => find.byKey(const ValueKey('active'));
Finder within(Finder row, Finder target) => find.descendant(of: row, matching: target);

Future<void> save(WidgetTester tester, String name) async {
  if (!capture) return;
  await tester.runAsync(() async {
    final boundary = tester.renderObject<RenderRepaintBoundary>(find.byKey(boundaryKey));
    final image = await boundary.toImage();
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    final directory = Directory('channel-admin-captures');
    await directory.create(recursive: true);
    await File('${directory.path}/$name.png').writeAsBytes(bytes!.buffer.asUint8List());
    image.dispose();
  });
}

void main() {
  setUpAll(() async {
    if (!capture) return;
    final font = File('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf');
    final loader = FontLoader('PreviewSans')
      ..addFont(font.readAsBytes().then(ByteData.sublistView));
    await loader.load();
    final materialIcons = File(Platform.environment['CHANNEL_ADMIN_MATERIAL_FONT']!);
    final iconLoader = FontLoader('MaterialIcons')
      ..addFont(materialIcons.readAsBytes().then(ByteData.sublistView));
    await iconLoader.load();
  });

  testWidgets('actual admin screen exposes independent inline actions and confirms removal',
      (tester) async {
    final channels = await open(tester);
    final row = firstRow();
    expect(find.text('Channel Administration'), findsOneWidget);
    expect(find.byTooltip('Channel options'), findsNothing);
    expect(within(row, find.text('Favourite')), findsOneWidget);
    expect(within(row, find.text('Follow')), findsOneWidget);
    expect(within(row, find.byTooltip('Suspend channel')), findsOneWidget);
    expect(find.byTooltip('Restore channel'), findsOneWidget);
    final removeLabel = within(row, find.text('Remove'));
    expect(
      tester.widget<Text>(removeLabel).style?.color,
      Theme.of(tester.element(removeLabel)).colorScheme.error,
    );
    expect(tester.getRect(within(row, find.widgetWithText(TextButton, 'Favourite'))).left,
        tester.getRect(within(row, find.byType(ChannelAvatar))).left);
    for (final label in ['Favourite', 'Suspend', 'Remove']) {
      final hit = tester.getSize(within(row, find.widgetWithText(TextButton, label)));
      expect(hit.width, greaterThanOrEqualTo(48));
      expect(hit.height, greaterThanOrEqualTo(48));
    }
    final baseline = tester.getCenter(within(row, find.widgetWithText(TextButton, 'Follow'))).dy;
    final width = tester.getSize(within(row, find.widgetWithText(TextButton, 'Follow'))).width;
    for (final label in ['Favourite', 'Suspend', 'Remove']) {
      final button = within(row, find.widgetWithText(TextButton, label));
      expect(tester.getCenter(button).dy, greaterThanOrEqualTo(baseline - 2));
      expect(tester.getSize(button).width, closeTo(width, 1));
    }
    await save(tester, '01-channel-admin-390');
    await tester.tap(within(row, find.text('Follow')));
    await tester.pumpAndSettle();
    expect(within(row, find.text('Following')), findsOneWidget);
    await tester.tap(within(row, find.text('Suspend')));
    await tester.pumpAndSettle();
    expect(channels.changes, ['follow:active', 'suspend:active']);
    expect(within(row, find.text('Restore')), findsOneWidget);
    await tester.tap(within(row, find.text('Restore')));
    await tester.pumpAndSettle();
    expect(channels.changes.last, 'restore:active');
    if (capture) {
      for (var i = 0; i < 2; i++) {
        await tester.pump(const Duration(seconds: 5));
        await tester.pumpAndSettle();
      }
    }
    await tester.tap(within(row, find.text('Remove')));
    await tester.pumpAndSettle();
    expect(find.text('Remove Channel?'), findsOneWidget);
    expect(channels.changes, hasLength(3));
    await save(tester, '04-channel-remove-confirmation');
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(channels.changes, hasLength(3));
    await tester.tap(within(row, find.text('Remove')));
    await tester.pumpAndSettle();
    await tester.tap(find.descendant(of: find.byType(AlertDialog), matching: find.text('Remove')));
    await tester.pumpAndSettle();
    expect(channels.changes.last, 'remove:active');
    expect(find.text('Grace Fellowship'), findsNothing);
  });

  testWidgets('320dp and 200 percent text wrap actions without overflow', (tester) async {
    await open(tester, size: const Size(320, 900), scale: 2);
    final row = firstRow();
    for (final label in ['Favourite', 'Follow', 'Suspend', 'Remove']) {
      final action = within(row, find.text(label));
      expect(action, findsOneWidget);
      expect(tester.getRect(action).right, lessThanOrEqualTo(320));
    }
    expect(tester.takeException(), isNull);
    await save(tester, '02-channel-admin-320-large-text');
  });

  testWidgets('admin dark theme keeps both action states visible', (tester) async {
    await open(tester, brightness: Brightness.dark);
    expect(find.byTooltip('Suspend channel'), findsWidgets);
    expect(find.byTooltip('Restore channel'), findsOneWidget);
    await save(tester, '03-channel-admin-390-dark');
  });

  testWidgets('ordinary channel screen never renders moderation controls', (tester) async {
    await open(tester, isAdmin: false);
    expect(find.text('Channels'), findsWidgets);
    expect(find.byType(ChannelDirectoryRow), findsWidgets);
    expect(find.byTooltip('Suspend channel'), findsNothing);
    expect(find.byTooltip('Restore channel'), findsNothing);
    expect(find.byTooltip('Remove channel'), findsNothing);
    expect(find.text('Favourite'), findsWidgets);
    expect(find.text('Follow'), findsWidgets);
  });
}
