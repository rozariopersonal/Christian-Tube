import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/articles/widgets/article_progress_avatar.dart';

void main() {
  testWidgets('shows reading percentage and completion check', (tester) async {
    await tester.pumpWidget(const MaterialApp(
        home: Scaffold(body: ArticleProgressAvatar(progress: .38))));
    expect(find.text('38%'), findsOneWidget);
    await tester.pumpWidget(const MaterialApp(
        home: Scaffold(body: ArticleProgressAvatar(progress: 1))));
    expect(find.byIcon(Icons.check_rounded), findsOneWidget);
  });
}
