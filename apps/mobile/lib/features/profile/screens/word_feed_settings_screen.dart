import 'package:flutter/material.dart';

import '../../../core/layout/content_width.dart';
import '../controllers/word_feed_settings_controller.dart';
import '../widgets/word_feed_settings_card.dart';

class WordFeedSettingsScreen extends StatelessWidget {
  final WordFeedSettingsController? controller;
  const WordFeedSettingsScreen({super.key, this.controller});

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: const Text('Word Feed settings'),
          automaticallyImplyLeading: false,
        ),
        body: WordFeedSettingsContent(controller: controller),
      );
}

class WordFeedSettingsContent extends StatefulWidget {
  final WordFeedSettingsController? controller;
  final bool embedded;
  const WordFeedSettingsContent({
    super.key,
    this.controller,
    this.embedded = false,
  });

  @override
  State<WordFeedSettingsContent> createState() =>
      _WordFeedSettingsContentState();
}

class _WordFeedSettingsContentState extends State<WordFeedSettingsContent>
    with WidgetsBindingObserver {
  late final WordFeedSettingsController controller =
      widget.controller ?? WordFeedSettingsController();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) controller.resumed();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    if (widget.controller == null) controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MaxWidthBox(
        maxWidth: 720,
        child: ListenableBuilder(
          listenable: controller,
          builder: (context, _) => ListView(
            shrinkWrap: widget.embedded,
            primary: false,
            physics:
                widget.embedded ? const NeverScrollableScrollPhysics() : null,
            padding: EdgeInsets.fromLTRB(
              16,
              16,
              16,
              24 + MediaQuery.paddingOf(context).bottom,
            ),
            children: [WordFeedSettingsCard(controller: controller)],
          ),
        ),
      );
}
