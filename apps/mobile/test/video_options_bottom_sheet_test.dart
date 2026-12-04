import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/watch_plans/widgets/add_to_watch_plan_bottom_sheet.dart';
import 'package:mobile/shared/ui/video_options_bottom_sheet.dart';
import 'package:shared_preferences/shared_preferences.dart';

Video _sampleVideo() => Video(
      id: 'vid_1',
      title: 'Grace and Truth',
      description: 'Teaching',
      thumbnailUrl: '',
      channelId: 'UC1',
      channelTitle: 'Grace Church',
      publishedAt: DateTime(2026, 1, 1),
      duration: '35:00',
      viewCount: 1200,
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  testWidgets(
    'tapping Add to Daily Watch Plan opens AddToWatchPlanBottomSheet by default',
    (tester) async {
      final video = _sampleVideo();

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.light().copyWith(extensions: const [AppTokens.light]),
          home: Scaffold(
            body: Builder(
              builder: (context) => ElevatedButton(
                onPressed: () {
                  VideoOptionsBottomSheet.show(context, video: video);
                },
                child: const Text('Open Options'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Open Options'));
      await tester.pumpAndSettle();

      expect(find.text('Add to Daily Watch Plan'), findsOneWidget);

      await tester.tap(find.text('Add to Daily Watch Plan'));
      await tester.pumpAndSettle();

      expect(find.byType(AddToWatchPlanBottomSheet), findsOneWidget);
      expect(
        find.text('Add to Daily Devotion / Watch Plan'),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    },
  );
}
