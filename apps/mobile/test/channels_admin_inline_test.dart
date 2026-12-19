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
import 'package:mobile/shared/ui/app_choice_chip.dart';
import 'package:mobile/shared/ui/channel_directory.dart';
import 'package:mobile/shared/ui/channel_selection_row.dart';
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
  ChannelDirectoryFavourite.resetForTesting();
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
        home: ChannelsScreen(authService: auth, channelService: channels, refreshPendingRequests: () async {}),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return channels;
}

Finder filterChip(String label) => find.widgetWithText(AppChoiceChip, label);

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

  testWidgets('admin filters, independent actions and removal confirmation', (tester) async {
    final channels = await open(tester);
    await tester.ensureVisible(filterChip('Following'));
    await tester.tap(filterChip('Following'));
    await tester.pumpAndSettle();
    final row = firstRow();
    expect(find.text('Channel Administration'), findsOneWidget);
    await tester.tap(within(row, find.byTooltip('Favourite')));
    await tester.pumpAndSettle();
    await tester.ensureVisible(filterChip('Favourites'));
    await tester.tap(filterChip('Favourites'));
    await tester.pumpAndSettle();
    expect(row, findsOneWidget);
    expect(find.text('Morning Light Church'), findsNothing);
    await tester.tap(within(row, find.byTooltip('Follow')));
    await tester.pumpAndSettle();
    await tester.ensureVisible(filterChip('Following'));
    await tester.tap(filterChip('Following'));
    await tester.pumpAndSettle();
    expect(row, findsOneWidget);
    await tester.tap(find.text('Suspend'));
    await tester.pumpAndSettle();
    expect(channels.changes, ['follow:active', 'suspend:active']);
    await tester.ensureVisible(filterChip('Suspended'));
    await tester.tap(filterChip('Suspended'));
    await tester.pumpAndSettle();
    expect(row, findsOneWidget);
    await tester.tap(within(row, find.text('Restore')));
    await tester.pumpAndSettle();
    expect(channels.changes.last, 'restore:active');
    await tester.ensureVisible(filterChip('Suspended'));
    await tester.tap(filterChip('Suspended'));
    await tester.pumpAndSettle();
    await tester.tap(within(row, find.text('Delete')));
    await tester.pumpAndSettle();
    expect(find.text('Remove Channel?'), findsOneWidget);
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(channels.changes, hasLength(3));
    await tester.tap(within(row, find.text('Delete')));
    await tester.pumpAndSettle();
    await tester.tap(find.descendant(of: find.byType(AlertDialog), matching: find.text('Remove')));
    await tester.pumpAndSettle();
    expect(channels.changes.last, 'remove:active');
    expect(row, findsNothing);
  });

  testWidgets('admin actions sit below the full-width title',
      (tester) async {
    await open(tester, size: const Size(600, 900));
    await tester.ensureVisible(filterChip('Following'));
    await tester.tap(filterChip('Following'));
    await tester.pumpAndSettle();
    final row = firstRow();
    final title = within(row, find.text('Grace Fellowship'));
    final favorite = within(row, find.byTooltip('Favourite'));
    final suspend = within(row, find.text('Suspend'));
    final delete = within(row, find.text('Delete'));
    final follow = within(row, find.byTooltip('Follow'));
    expect(tester.getRect(title).bottom, lessThan(tester.getRect(suspend).top));
    expect(tester.getCenter(favorite).dy, lessThan(tester.getCenter(suspend).dy));
    expect(tester.getCenter(follow).dx, greaterThan(tester.getCenter(favorite).dx));
    expect(tester.getCenter(delete).dx, greaterThan(tester.getCenter(suspend).dx));
    expect(find.byTooltip('Channel options'), findsNothing);
  });

  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    for (final brightness in Brightness.values) {
      testWidgets('admin adapts at $width $brightness', (tester) async {
        await open(tester, size: Size(width, 900), scale: 2, brightness: brightness);
        await tester.ensureVisible(filterChip('Following'));
        await tester.tap(filterChip('Following'));
        await tester.pumpAndSettle();
        expect(find.text('Search channels'), findsOneWidget);
        await tester.enterText(find.byType(TextField), 'Morning');
        await tester.pumpAndSettle();
        expect(find.text('Morning Light Church'), findsOneWidget);
        expect(find.text('Grace Fellowship'), findsNothing);
        expect(tester.takeException(), isNull);
      });
    }
  }

  testWidgets('browsing filters preserve order when favouriting', (tester) async {
    await open(tester, isAdmin: false, size: const Size(600, 1200));
    final first = find.byKey(const ValueKey('active'));
    final last = find.byKey(const ValueKey('long'));
    expect(tester.getTopLeft(first).dy, lessThan(tester.getTopLeft(last).dy));
    await tester.tap(within(last, find.byTooltip('Favourite')));
    await tester.pumpAndSettle();
    expect(tester.getTopLeft(first).dy, lessThan(tester.getTopLeft(last).dy));
    await tester.ensureVisible(filterChip('Favourites'));
    await tester.tap(filterChip('Favourites'));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('paused')), findsNothing);
    expect(last, findsOneWidget);
    await tester.tap(filterChip('English'));
    await tester.pumpAndSettle();
    expect(last, findsOneWidget);
    await tester.ensureVisible(filterChip('Favourites'));
    await tester.tap(filterChip('Favourites'));
    await tester.pumpAndSettle();
    expect(first, findsOneWidget);
    expect(filterChip('Suspended'), findsNothing);
  });

  testWidgets('ordinary users have no moderation menu', (tester) async {
    await open(tester, isAdmin: false);
    expect(find.byTooltip('Channel options'), findsNothing);
    expect(find.byType(ChannelSelectionRow), findsWidgets);
  });
}
