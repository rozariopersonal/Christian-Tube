import 'package:flutter/material.dart';
import 'article_actions.dart';

class ArticleReaderActions extends StatelessWidget {
  const ArticleReaderActions({
    super.key,
    required this.articleKey,
    required this.onAsk,
  });

  final String articleKey;
  final VoidCallback onAsk;

  @override
  Widget build(BuildContext context) =>
      ArticleActions(articleKey: articleKey, onAsk: onAsk);
}
