import 'package:flutter/foundation.dart';
import 'package:uuid/uuid.dart';

import '../../../core/analytics/analytics_service.dart';
import '../models/sermon_rag_models.dart';
import '../services/sermon_chat_store.dart';
import '../services/sermon_rag_service.dart';

enum SermonRagMode { chat, moments }

class SermonChatState {
  final SermonRagMode mode;
  final String activeConversationId;
  final List<SermonChatMessage> messages;
  final List<SermonMoment> moments;
  final bool isSearching;
  final bool isStreaming;
  final String? error;
  final List<Map<String, dynamic>> history;

  const SermonChatState({
    this.mode = SermonRagMode.chat,
    this.activeConversationId = '',
    this.messages = const [],
    this.moments = const [],
    this.isSearching = false,
    this.isStreaming = false,
    this.error,
    this.history = const [],
  });

  SermonChatState copyWith({
    SermonRagMode? mode,
    String? activeConversationId,
    List<SermonChatMessage>? messages,
    List<SermonMoment>? moments,
    bool? isSearching,
    bool? isStreaming,
    String? error,
    bool clearError = false,
    List<Map<String, dynamic>>? history,
  }) =>
      SermonChatState(
        mode: mode ?? this.mode,
        activeConversationId: activeConversationId ?? this.activeConversationId,
        messages: messages ?? this.messages,
        moments: moments ?? this.moments,
        isSearching: isSearching ?? this.isSearching,
        isStreaming: isStreaming ?? this.isStreaming,
        error: clearError ? null : error ?? this.error,
        history: history ?? this.history,
      );
}

class SermonChatController extends ChangeNotifier {
  SermonChatController({SermonRagService? service})
      : _service = service ?? SermonRagService();

  static const _uuid = Uuid();
  final SermonRagService _service;
  final SermonChatStore _store = SermonChatStore.instance;
  SermonChatState _state = const SermonChatState();
  SermonChatState get state => _state;
  bool _disposed = false;

  void _set(SermonChatState state) {
    _state = state;
    if (!_disposed) notifyListeners();
  }

  Future<void> initialize({bool restoreLatestConversation = true}) async {
    try {
      final entries = await _store.loadHistory();
      _set(_state.copyWith(history: entries));
      if (restoreLatestConversation && entries.isNotEmpty) {
        await openConversation(entries.first['id'] as String);
      }
    } catch (_) {
      _set(_state.copyWith(history: const []));
    }
  }

  void setMode(SermonRagMode mode) =>
      _set(_state.copyWith(mode: mode, clearError: true));

  Future<void> searchMoments(String query) async {
    final clean = query.trim();
    if (clean.isEmpty) return;
    AnalyticsService.instance.trackFeatureAction('sermon_rag', 'sermon_moment_play');
    _set(_state.copyWith(
        mode: SermonRagMode.moments,
        isSearching: true,
        moments: const [],
        clearError: true));
    try {
      final moments = await _service.searchMoments(clean);
      _set(_state.copyWith(moments: moments, isSearching: false));
    } catch (error) {
      _set(_state.copyWith(isSearching: false, error: _friendlyError(error)));
    }
  }

  Future<void> send(String raw) async {
    final text = raw.trim();
    if (text.isEmpty || _state.isStreaming) return;
    AnalyticsService.instance.trackFeatureAction('sermon_rag', 'sermon_chat_query');
    final chatId = _state.activeConversationId.isEmpty
        ? _uuid.v4()
        : _state.activeConversationId;
    final userMessage = SermonChatMessage(
        id: _uuid.v4(), role: 'user', text: text, createdAt: DateTime.now());
    final working = [..._state.messages, userMessage];
    final assistantId = _uuid.v4();
    final assistant = SermonChatMessage(
        id: assistantId,
        role: 'assistant',
        text: '',
        createdAt: DateTime.now());
    _set(_state.copyWith(
        activeConversationId: chatId,
        messages: [...working, assistant],
        isStreaming: true,
        clearError: true));
    try {
      final sources = await _service.searchMoments(text);
      final active = [...working, assistant.copyWithSources(sources)];
      _set(_state.copyWith(messages: active));
      final buffer = StringBuffer();
      await for (final delta in _service.answer(text, sources, working)) {
        buffer.write(delta);
        final updated = SermonChatMessage(
            id: assistantId,
            role: 'assistant',
            text: buffer.toString(),
            sources: sources,
            createdAt: assistant.createdAt);
        _set(_state.copyWith(messages: [...working, updated]));
      }
      if (buffer.isEmpty) throw StateError('The AI returned an empty answer.');
      await _persist();
      _set(_state.copyWith(isStreaming: false));
    } catch (error) {
      final visibleMessages = _state.messages
          .where((message) => message.id != assistantId || message.text.isNotEmpty)
          .toList(growable: false);
      _set(_state.copyWith(
        messages: visibleMessages,
        isStreaming: false,
        error: _friendlyError(error),
      ));
    }
  }

  Future<void> newConversation() async {
    if (_state.isStreaming) return;
    if (_state.messages.isNotEmpty) await _persist();
    _set(_state.copyWith(
        activeConversationId: _uuid.v4(),
        messages: const [],
        clearError: true));
  }

  Future<void> openConversation(String id) async {
    Map<String, dynamic>? record;
    for (final item in _state.history) {
      if (item['id'] == id) {
        record = item;
        break;
      }
    }
    if (record == null) return;
    final messages = (record['messages'] as List? ?? const [])
        .map((item) =>
            SermonChatMessage.fromJson(Map<String, dynamic>.from(item as Map)))
        .toList(growable: false);
    _set(_state.copyWith(
        activeConversationId: id,
        messages: messages,
        mode: SermonRagMode.chat,
        clearError: true));
  }

  Future<void> deleteConversation(String id) async {
    if (_state.isStreaming) return;
    final history = _state.history
        .where((item) => item['id'] != id)
        .toList(growable: false);
    _set(_state.copyWith(
        history: history,
        activeConversationId: id == _state.activeConversationId
            ? ''
            : _state.activeConversationId,
        messages:
            id == _state.activeConversationId ? const [] : _state.messages));
    await _store.deleteConversation(id);
  }

  Future<void> _persist() async {
    if (_state.messages.isEmpty || _state.activeConversationId.isEmpty) return;
    final firstUserMessages = _state.messages.where((m) => m.role == 'user');
    final title = firstUserMessages.isEmpty
        ? 'Sermon chat'
        : firstUserMessages.first.text;
    final record = <String, dynamic>{
      'id': _state.activeConversationId,
      'title': title.length > 60 ? '${title.substring(0, 57)}…' : title,
      'updatedAt': DateTime.now().toIso8601String(),
      'messages': _state.messages
          .where((m) => m.text.isNotEmpty)
          .map((m) => m.toJson())
          .toList(),
    };
    await _store.saveConversation(record);
    final history = [
      record,
      ..._state.history.where((item) => item['id'] != record['id'])
    ].take(100).toList();
    _set(_state.copyWith(history: history));
  }

  String _friendlyError(Object error) {
    final value = error.toString();
    if (value.contains('401'))
      return 'Please sign in again to use sermon search.';
    if (value.contains('not configured'))
      return 'AI chat is not configured yet.';
    if (value.contains('SocketException') || value.contains('connection'))
      return 'Connection failed. Check your internet and try again.';
    return 'Could not complete the request. Please try again.';
  }

  @override
  void dispose() {
    _disposed = true;
    _service.cancelResponse();
    super.dispose();
  }
}

extension on SermonChatMessage {
  SermonChatMessage copyWithSources(List<SermonMoment> value) =>
      SermonChatMessage(
          id: id, role: role, text: text, sources: value, createdAt: createdAt);
}
