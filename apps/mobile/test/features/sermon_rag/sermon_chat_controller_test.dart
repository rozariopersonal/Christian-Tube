import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/sermon_rag/controllers/sermon_chat_controller.dart';
import 'package:mobile/features/sermon_rag/models/sermon_rag_models.dart';
import 'package:mobile/features/sermon_rag/services/sermon_rag_service.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

class _FakeRagService extends SermonRagService {
  _FakeRagService(
      {this.searchError,
      this.answerError,
      this.deltas = const ['Grounded [S1].']})
      : super();

  Object? searchError;
  Object? answerError;
  final List<String> deltas;
  int cancelCalls = 0;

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
  Future<List<SermonMoment>> searchMoments(String query) async {
    if (searchError != null) throw searchError!;
    return [moment];
  }

  @override
  Stream<String> answer(String question, List<SermonMoment> sources,
      List<SermonChatMessage> history) async* {
    if (answerError != null) throw answerError!;
    yield* Stream<String>.fromIterable(deltas);
  }

  @override
  void cancelResponse() => cancelCalls++;
}

void main() {
  late Directory tempDirectory;

  setUpAll(() async {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
    tempDirectory = await Directory.systemTemp.createTemp('sermon_chat_test_');
    await databaseFactory.setDatabasesPath(tempDirectory.path);
  });

  test('search, chat, persist, restore, and delete stay in one derived state',
      () async {
    final service = _FakeRagService();
    final controller = SermonChatController(service: service);
    await controller.initialize(restoreLatestConversation: false);

    await controller.searchMoments('prayer');
    expect(controller.state.mode, SermonRagMode.moments);
    expect(controller.state.moments.single.videoId, 'video-1');
    expect(controller.state.isSearching, isFalse);

    controller.setMode(SermonRagMode.chat);
    await controller.send('How does prayer build hope?');
    expect(controller.state.isStreaming, isFalse);
    expect(controller.state.messages.last.text, 'Grounded [S1].');
    expect(controller.state.messages.last.sources.single.videoId, 'video-1');
    expect(controller.state.history, hasLength(1));

    final conversationId = controller.state.activeConversationId;
    final restored = SermonChatController(service: service);
    await restored.initialize();
    expect(restored.state.activeConversationId, conversationId);
    expect(restored.state.messages.last.text, 'Grounded [S1].');
    await restored.deleteConversation(conversationId);
    expect(restored.state.history, isEmpty);

    restored.dispose();
    controller.dispose();
  });

  test('new conversation persists the prior thread and clears active messages',
      () async {
    final controller = SermonChatController(service: _FakeRagService());
    await controller.initialize(restoreLatestConversation: false);
    await controller.send('What is prayer?');
    final oldId = controller.state.activeConversationId;

    await controller.newConversation();

    expect(controller.state.activeConversationId, isNot(oldId));
    expect(controller.state.messages, isEmpty);
    expect(controller.state.history, hasLength(1));
    controller.dispose();
  });

  test('search and answer failures produce user-friendly error state',
      () async {
    final controller = SermonChatController(
      service: _FakeRagService(searchError: Exception('401 unauthorized')),
    );
    await controller.initialize(restoreLatestConversation: false);
    await controller.searchMoments('prayer');
    expect(
        controller.state.error, 'Please sign in again to use sermon search.');
    expect(controller.state.isSearching, isFalse);
    controller.dispose();

    final answerController = SermonChatController(
      service: _FakeRagService(answerError: Exception('connection reset')),
    );
    await answerController.initialize(restoreLatestConversation: false);
    await answerController.send('How does prayer help?');
    expect(answerController.state.error,
        'Connection failed. Check your internet and try again.');
    expect(answerController.state.isStreaming, isFalse);
    answerController.dispose();
  });

  test('empty answers are rejected and disposal cancels the active request',
      () async {
    final service = _FakeRagService(deltas: const []);
    final controller = SermonChatController(service: service);
    await controller.initialize(restoreLatestConversation: false);
    await controller.send('Explain prayer.');

    expect(controller.state.error,
        'Could not complete the request. Please try again.');
    controller.dispose();
    expect(service.cancelCalls, 1);
  });
}
