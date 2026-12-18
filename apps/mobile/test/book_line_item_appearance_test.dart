import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_motion.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/books/models/book_line.dart';
import 'package:mobile/features/books/widgets/book_line_item.dart';
import 'package:mobile/shared/services/reader_appearance.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  for (final rtl in [false, true]) {
    testWidgets(
      'book line adapts to large text and motion settings (rtl: $rtl)',
      (tester) async {
        SharedPreferences.setMockInitialValues({});
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = const Size(320, 640);
        addTearDown(tester.view.reset);
        final appearance = ReaderAppearance()..languageCode = rtl ? 'ar' : 'ta';
        addTearDown(appearance.dispose);
        final tokens = rtl ? AppTokens.dark : AppTokens.light;
        final text = rtl
            ? 'كلمات للقراءة في الكتاب'
            : 'புத்தகத்தில் படிக்க வேண்டிய சொற்கள்';

        Future<void> pumpLine(String contentType) async {
          await tester.pumpWidget(
            MaterialApp(
              home: MediaQuery(
                data: MediaQueryData(
                  textScaler: const TextScaler.linear(2),
                  disableAnimations: rtl,
                ),
                child: Directionality(
                  textDirection: rtl ? TextDirection.rtl : TextDirection.ltr,
                  child: BookLineItem(
                    line: BookLine(
                      bookId: 'sample',
                      pageNumber: 1,
                      lineNumber: 1,
                      chapterIndex: 1,
                      contentType: contentType,
                      text: text,
                    ),
                    textColor: tokens.onSurface,
                    tokens: tokens,
                    appearance: appearance,
                    highlightCache: const [],
                    makeRecognizer: (_, __) => TapGestureRecognizer(),
                  ),
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();
        }

        await pumpLine('p');

        final animated = tester.widget<AnimatedDefaultTextStyle>(
          find.byType(AnimatedDefaultTextStyle),
        );
        expect(animated.duration, rtl ? Duration.zero : AppMotion.normal);
        expect(animated.style.color, tokens.onSurface);

        final paragraph = find.byWidgetPredicate(
          (widget) => widget is RichText && widget.text.toPlainText() == text,
        );
        expect(paragraph, findsOneWidget);
        final rendered = tester.renderObject<RenderParagraph>(paragraph);
        expect(rendered.textAlign, TextAlign.start);
        expect(
          rendered.textDirection,
          rtl ? TextDirection.rtl : TextDirection.ltr,
        );
        expect(rendered.textScaler.scale(10), 20);
        expect(tester.takeException(), isNull);

        await pumpLine('blockquote');
        expect(paragraph, findsOneWidget);
        final quote = find.byWidgetPredicate(
          (widget) =>
              widget is DecoratedBox &&
              widget.decoration is BoxDecoration &&
              (widget.decoration as BoxDecoration).border is BorderDirectional,
        );
        expect(quote, findsOneWidget);
        final decoration = tester.widget<DecoratedBox>(quote).decoration
            as BoxDecoration;
        final direction = rtl ? TextDirection.rtl : TextDirection.ltr;
        final border = decoration.border! as BorderDirectional;
        expect(border.start.color, tokens.accent);
        expect(
          border.dimensions.resolve(direction),
          rtl
              ? const EdgeInsets.only(right: 3.5)
              : const EdgeInsets.only(left: 3.5),
        );
        expect(
          decoration.borderRadius!.resolve(direction),
          rtl
              ? const BorderRadius.horizontal(left: Radius.circular(8))
              : const BorderRadius.horizontal(right: Radius.circular(8)),
        );
        expect(tester.takeException(), isNull);
      },
    );
  }
}
