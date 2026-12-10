import 'package:flutter/material.dart';

import '../../../core/layout/adaptivity.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../controllers/sermon_chat_controller.dart';
import '../models/sermon_rag_models.dart';
import '../widgets/sermon_moment_player.dart';

class SermonChatScreen extends StatefulWidget {
  final SermonRagMode initialMode;
  final SermonChatController? controller;

  const SermonChatScreen({
    super.key,
    this.initialMode = SermonRagMode.chat,
    this.controller,
  });

  @override
  State<SermonChatScreen> createState() => _SermonChatScreenState();
}

class _SermonChatScreenState extends State<SermonChatScreen> {
  late final SermonChatController _controller =
      widget.controller ?? SermonChatController();
  final TextEditingController _input = TextEditingController();
  final ScrollController _scroll = ScrollController();
  SermonMoment? _activeMoment;
  String? _activeSourceMessageId;

  @override
  void initState() {
    super.initState();
    _controller.setMode(widget.initialMode);
    _controller.addListener(_refresh);
    _controller.initialize(
        restoreLatestConversation: widget.initialMode == SermonRagMode.chat);
  }

  @override
  void dispose() {
    _controller.removeListener(_refresh);
    _controller.dispose();
    _input.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _refresh() {
    if (mounted) setState(() {});
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients)
        _scroll.animateTo(
          _scroll.position.maxScrollExtent,
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOut,
        );
    });
  }

  void _submit() {
    final text = _input.text;
    if (text.trim().isEmpty) return;
    _input.clear();
    if (_controller.state.mode == SermonRagMode.moments) {
      _controller.searchMoments(text);
    } else {
      _controller.send(text);
    }
  }

  Future<void> _showHistory() async {
    await showAdaptiveBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (sheetContext) => SafeArea(
        child: ConstrainedBox(
          constraints: BoxConstraints(
              maxHeight: MediaQuery.sizeOf(sheetContext).height * .78),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 12),
                child: Row(children: [
                  Expanded(
                      child: Text('Chat history',
                          style: Theme.of(context).textTheme.titleLarge)),
                  TextButton.icon(
                    onPressed: () async {
                      Navigator.of(sheetContext).pop();
                      await _controller.newConversation();
                    },
                    icon: const Icon(Icons.add_rounded),
                    label: const Text('New chat'),
                  ),
                ]),
              ),
              Flexible(
                child: _controller.state.history.isEmpty
                    ? Center(
                        child: Padding(
                        padding: const EdgeInsets.all(32),
                        child: Text('Your saved chats will appear here.',
                            style: Theme.of(context).textTheme.bodyMedium),
                      ))
                    : ListView.builder(
                        shrinkWrap: true,
                        itemCount: _controller.state.history.length,
                        itemBuilder: (context, index) {
                          final item = _controller.state.history[index];
                          return ListTile(
                            leading: const Icon(Icons.forum_outlined),
                            title: Text(
                                (item['title'] ?? 'Sermon chat').toString(),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis),
                            subtitle:
                                Text(_dateLabel(item['updatedAt']?.toString())),
                            onTap: () {
                              _controller
                                  .openConversation(item['id'] as String);
                              Navigator.of(sheetContext).pop();
                            },
                            trailing: IconButton(
                              tooltip: 'Delete chat',
                              icon: const Icon(Icons.delete_outline_rounded),
                              onPressed: () => _controller
                                  .deleteConversation(item['id'] as String),
                            ),
                          );
                        },
                      ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  String _dateLabel(String? raw) {
    final date = DateTime.tryParse(raw ?? '');
    if (date == null) return '';
    final local = date.toLocal();
    return '${local.day}/${local.month}/${local.year}';
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final state = _controller.state;
    final isChat = state.mode == SermonRagMode.chat;
    return Scaffold(
      backgroundColor: tokens.background,
      appBar: AppBar(
        automaticallyImplyLeading: false,
        titleSpacing: 16,
        title: Row(children: [
          Icon(Icons.auto_awesome_rounded, color: context.accent),
          const SizedBox(width: 10),
          const Flexible(
              child: Text('Sermon AI',
                  maxLines: 1, overflow: TextOverflow.ellipsis)),
        ]),
        actions: [
          IconButton(
              tooltip: 'Chat history',
              onPressed: _showHistory,
              icon: const Icon(Icons.history_rounded)),
          IconButton(
              tooltip: 'New chat',
              onPressed: _controller.newConversation,
              icon: const Icon(Icons.add_comment_outlined)),
          const SizedBox(width: 4),
        ],
      ),
      body: SafeArea(
        top: false,
        child: Column(children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
            child: SegmentedButton<SermonRagMode>(
              segments: const [
                ButtonSegment(
                    value: SermonRagMode.chat,
                    label: Text('Chat'),
                    icon: Icon(Icons.forum_outlined)),
                ButtonSegment(
                    value: SermonRagMode.moments,
                    label: Text('Moments'),
                    icon: Icon(Icons.graphic_eq_rounded)),
              ],
              selected: {state.mode},
              onSelectionChanged: (selection) =>
                  _controller.setMode(selection.first),
            ),
          ),
          Expanded(child: isChat ? _buildChat(state) : _buildMoments(state)),
          _buildComposer(state),
        ]),
      ),
    );
  }

  Widget _buildChat(SermonChatState state) {
    if (state.messages.isEmpty) {
      return Center(
        child: MaxWidthBox(
          padding: const EdgeInsets.symmetric(horizontal: 24),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Container(
              width: 64,
              height: 64,
              decoration: BoxDecoration(
                  color: context.tokens.surfaceVariant, shape: BoxShape.circle),
              child: Icon(Icons.auto_awesome_rounded,
                  color: context.accent, size: 30),
            ),
            const SizedBox(height: 18),
            Text('Ask about the sermons',
                style: Theme.of(context).textTheme.headlineSmall,
                textAlign: TextAlign.center),
            const SizedBox(height: 8),
            Text(
                'Find a teaching, explore a Bible passage, or jump to a moment across all channels.',
                style: Theme.of(context)
                    .textTheme
                    .bodyMedium
                    ?.copyWith(color: context.tokens.onSurfaceMuted),
                textAlign: TextAlign.center),
            const SizedBox(height: 20),
            Wrap(
                alignment: WrapAlignment.center,
                spacing: 8,
                runSpacing: 8,
                children: [
                  _suggestion('What does grace mean?'),
                  _suggestion('Find sermons on prayer'),
                  _suggestion('Explain Romans 8:28'),
                ]),
          ]),
        ),
      );
    }
    return ListView.builder(
      controller: _scroll,
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 20),
      itemCount: state.messages.length,
      itemBuilder: (context, index) => _message(state.messages[index]),
    );
  }

  Widget _suggestion(String text) => ActionChip(
        label: Text(text),
        onPressed: () {
          _input.text = text;
          _submit();
        },
      );

  Widget _message(SermonChatMessage message) {
    final isUser = message.role == 'user';
    final tokens = context.tokens;
    return Align(
      alignment: isUser ? Alignment.centerRight : Alignment.centerLeft,
      child: ConstrainedBox(
        constraints: BoxConstraints(
            maxWidth: ScreenClass.of(context).isCompact ? 340 : 720),
        child: Container(
          margin: const EdgeInsets.symmetric(vertical: 7),
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color:
                isUser ? context.accent.withValues(alpha: .15) : tokens.surface,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(
                color: isUser
                    ? context.accent.withValues(alpha: .25)
                    : tokens.surfaceBorder),
          ),
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            SelectableText(
                message.text.isEmpty ? 'Searching sermons…' : message.text,
                style: Theme.of(context)
                    .textTheme
                    .bodyLarge
                    ?.copyWith(color: tokens.onSurface, height: 1.42)),
            if (!isUser && message.sources.isNotEmpty) ...[
              const SizedBox(height: 12),
              Divider(height: 1, color: tokens.surfaceBorder),
              const SizedBox(height: 8),
              Wrap(spacing: 8, runSpacing: 8, children: [
                for (var i = 0; i < message.sources.length && i < 8; i++)
                  ActionChip(
                    avatar: Icon(Icons.play_circle_outline_rounded,
                        size: 18, color: context.primary),
                    label: Text('[S${i + 1}] ${message.sources[i].timestamp}',
                        style: Theme.of(context).textTheme.labelMedium),
                    onPressed: () => setState(() {
                      _activeMoment = message.sources[i];
                      _activeSourceMessageId = message.id;
                    }),
                  ),
              ]),
              if (_activeMoment != null && _activeSourceMessageId == message.id)
                SermonMomentPlayer(moment: _activeMoment!),
            ],
          ]),
        ),
      ),
    );
  }

  Widget _buildMoments(SermonChatState state) {
    if (state.isSearching)
      return const Center(child: CircularProgressIndicator());
    if (state.moments.isEmpty) {
      return Center(
          child: Text('Search sermon transcripts across all channels.',
              style: Theme.of(context)
                  .textTheme
                  .bodyLarge
                  ?.copyWith(color: context.tokens.onSurfaceMuted)));
    }
    return ListView.separated(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
      itemCount: state.moments.length,
      separatorBuilder: (_, __) => const SizedBox(height: 10),
      itemBuilder: (context, index) => _momentCard(state.moments[index]),
    );
  }

  Widget _momentCard(SermonMoment moment) {
    final tokens = context.tokens;
    final active = _activeMoment?.chunkId == moment.chunkId;
    return MaxWidthBox(
      child: Card(
        color: tokens.surface,
        elevation: 0,
        shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
            side: BorderSide(color: tokens.surfaceBorder)),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Icon(Icons.graphic_eq_rounded, color: context.accent, size: 20),
              const SizedBox(width: 8),
              Expanded(
                  child: Text(moment.channelName,
                      style: Theme.of(context)
                          .textTheme
                          .labelLarge
                          ?.copyWith(color: tokens.onSurfaceMuted),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis)),
              TextButton.icon(
                onPressed: () =>
                    setState(() => _activeMoment = active ? null : moment),
                icon: Icon(active
                    ? Icons.pause_circle_outline
                    : Icons.play_circle_outline),
                label: Text(moment.timestamp),
              ),
            ]),
            Text(moment.title,
                style: Theme.of(context).textTheme.titleMedium,
                maxLines: 2,
                overflow: TextOverflow.ellipsis),
            const SizedBox(height: 8),
            Text('“${moment.quote}”',
                style: Theme.of(context)
                    .textTheme
                    .bodyMedium
                    ?.copyWith(color: tokens.onSurfaceMuted),
                maxLines: 5,
                overflow: TextOverflow.ellipsis),
            if (active) SermonMomentPlayer(moment: moment),
          ]),
        ),
      ),
    );
  }

  Widget _buildComposer(SermonChatState state) {
    final tokens = context.tokens;
    return SafeArea(
      top: false,
      child: MaxWidthBox(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          if (state.error != null)
            Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Row(children: [
                  Icon(Icons.error_outline_rounded,
                      color: Theme.of(context).colorScheme.error, size: 18),
                  const SizedBox(width: 8),
                  Expanded(
                      child: Text(state.error!,
                          style: Theme.of(context)
                              .textTheme
                              .bodySmall
                              ?.copyWith(
                                  color: Theme.of(context).colorScheme.error))),
                ])),
          Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Expanded(
              child: TextField(
                controller: _input,
                minLines: 1,
                maxLines: 5,
                textInputAction: TextInputAction.send,
                onSubmitted: (_) => _submit(),
                decoration: InputDecoration(
                  hintText: state.mode == SermonRagMode.chat
                      ? 'Ask about sermon content…'
                      : 'Search moments in sermons…',
                  filled: true,
                  fillColor: tokens.surface,
                  contentPadding:
                      const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
                  border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(24),
                      borderSide: BorderSide(color: tokens.surfaceBorder)),
                  enabledBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(24),
                      borderSide: BorderSide(color: tokens.surfaceBorder)),
                ),
              ),
            ),
            const SizedBox(width: 8),
            IconButton.filled(
              tooltip: state.mode == SermonRagMode.chat
                  ? 'Send question'
                  : 'Search moments',
              onPressed:
                  state.isStreaming || state.isSearching ? null : _submit,
              icon: state.isStreaming || state.isSearching
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2))
                  : const Icon(Icons.arrow_upward_rounded),
            ),
          ]),
        ]),
      ),
    );
  }
}

