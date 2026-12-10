import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/sermon_rag/controllers/sermon_chat_controller.dart';
import 'package:mobile/features/sermon_rag/models/sermon_rag_models.dart';
import 'package:mobile/features/sermon_rag/screens/sermon_chat_screen.dart';
import 'package:mobile/features/sermon_rag/services/sermon_rag_service.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

class _ScreenRagService extends SermonRagService {
  _ScreenRagService() : super();

  static const moment = SermonMoment(
    chunkId: 'video-1_chunk-1',
    videoId: 'video-1',
    title: 'Prayer and Hope',
    channelName: 'CFC India',
    quote: 'Prayer anchors us in hope.',
    startSeconds: 30,
    endSeconds: 60,
    score: 0.9,
  );

  @override
  Future<List<SermonMoment>> searchMoments(String query) async => [moment];

  @override
  Stream<String> answer(String question, List<SermonMoment> sources,
      List<SermonChatMessage> history) async* {
    yield 'A grounded answer [S1].';
  }

  @override
  void cancelResponse() {}
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late Directory databaseDirectory;

  setUpAll(() async {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
    databaseDirectory =
        await Directory.systemTemp.createTemp('sermon_screen_test_');
    await databaseFactory.setDatabasesPath(databaseDirectory.path);
  });

  Future<SermonChatController> mount(WidgetTester tester) async {
    final controller = SermonChatController(service: _ScreenRagService());
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData.light().copyWith(extensions: const [AppTokens.light]),
      home: SermonChatScreen(controller: controller),
    ));
    await tester.pumpAndSettle();
    return controller;
  }

  testWidgets('history restores a thread and new chat clears it',
      (tester) async {
    final controller = await mount(tester);

    await tester.tap(find.text('Find sermons on prayer'));
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('A grounded answer [S1].'), findsOneWidget);
    await tester.runAsync(() async {
      final deadline = DateTime.now().add(const Duration(seconds: 5));
      while (controller.state.history.isEmpty &&
          DateTime.now().isBefore(deadline)) {
        await Future<void>.delayed(const Duration(milliseconds: 10));
      }
    });
    expect(controller.state.history, hasLength(1));
    await tester.pump();

    await tester.tap(find.byTooltip('Chat history'));
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('Find sermons on prayer'), findsWidgets);

    await tester.tap(find.byType(ListTile).first);
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('A grounded answer [S1].'), findsOneWidget);

    await tester.tap(find.byTooltip('Chat history'));
    await tester.pump(const Duration(seconds: 1));
    await tester.tap(find.text('New chat'));
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('Ask about the sermons'), findsOneWidget);
    expect(find.byType(TextField), findsOneWidget);
  });

  testWidgets('empty history and moments mode show transcript results',
      (tester) async {
    await mount(tester);

    await tester.tap(find.byTooltip('Chat history'));
    await tester.pumpAndSettle();
    expect(find.text('Your saved chats will appear here.'), findsOneWidget);
    await tester.tapAt(const Offset(20, 40));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Moments'));
    await tester.pumpAndSettle();
    expect(find.text('Search sermon transcripts across all channels.'),
        findsOneWidget);

    await tester.enterText(find.byType(TextField), 'prayer');
    await tester.tap(find.byTooltip('Search moments'));
    await tester.pumpAndSettle();

    expect(find.text('Prayer and Hope'), findsOneWidget);
    expect(find.text('“Prayer anchors us in hope.”'), findsOneWidget);
    expect(find.text('CFC India'), findsOneWidget);
    expect(find.text('0:30'), findsOneWidget);
  });
}
