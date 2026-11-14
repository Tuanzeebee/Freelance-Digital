import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_typography.dart';
import 'package:freelance_digital_mobile/shared/widgets/app_text.dart';

void main() {
  test('sized snaps reference sizes onto the ramp and picks the family', () {
    for (final (input, expected) in [
      (8.5, 11.0),
      (9.5, 11.0),
      (12.5, 12.0),
      (13.5, 13.0),
      (18.0, 17.0),
      (23.0, 24.0),
      (36.0, 32.0),
    ]) {
      expect(AppTypography.sized(input).fontSize, expected, reason: '$input');
    }
    expect(AppTypography.sized(14).fontFamily, AppTypography.sans);
    expect(AppTypography.sized(20).fontFamily, AppTypography.display);
    expect(AppTypography.sized(20).letterSpacing, lessThan(0));
    expect(
      AppTypography.sized(12, base: AppTypography.mono).fontFamily,
      AppTypography.monoFamily,
    );
    final price = AppTypography.sized(13, base: AppTypography.price);
    expect(price.color, AppTypography.price.color);
    expect(price.fontWeight, FontWeight.w700);
  });

  test('every ramp style uses a bundled family and a ramp size', () {
    const styles = [
      AppTypography.displayLarge,
      AppTypography.headingXL,
      AppTypography.headingLG,
      AppTypography.headingMD,
      AppTypography.headingSM,
      AppTypography.bodyLG,
      AppTypography.bodyMD,
      AppTypography.bodySM,
      AppTypography.labelLG,
      AppTypography.labelMD,
      AppTypography.labelSM,
      AppTypography.price,
      AppTypography.priceSmall,
      AppTypography.mono,
      AppTypography.monoSM,
    ];
    for (final style in styles) {
      expect(AppTypography.ramp, contains(style.fontSize));
      expect([
        AppTypography.sans,
        AppTypography.display,
        AppTypography.monoFamily,
      ], contains(style.fontFamily));
    }
  });

  testWidgets('AppText applies its role, colour, weight and ellipsis', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light(),
        home: const Column(
          children: [
            AppText.headingLG('Tiêu đề', color: Colors.red),
            AppText.body(
              'Nội dung rất dài',
              maxLines: 1,
              weight: FontWeight.w600,
            ),
          ],
        ),
      ),
    );
    final heading = tester.widget<Text>(find.text('Tiêu đề'));
    expect(heading.style!.fontFamily, AppTypography.display);
    expect(heading.style!.fontSize, 20);
    expect(heading.style!.color, Colors.red);
    final body = tester.widget<Text>(find.text('Nội dung rất dài'));
    expect(body.style!.fontWeight, FontWeight.w600);
    expect(body.overflow, TextOverflow.ellipsis);
  });

  test('the theme gives Material widgets the bundled font', () {
    final theme = AppTheme.light();
    expect(theme.textTheme.labelLarge!.fontFamily, AppTypography.sans);
    expect(theme.textTheme.bodyLarge!.fontFamily, AppTypography.sans);
    expect(theme.textTheme.titleSmall, isNotNull);
  });
}
