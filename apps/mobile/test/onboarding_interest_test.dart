import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/interest_selection_screen.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/widgets/onboarding_grid_card.dart';

void main() {
  testWidgets('Interests match reference and submit the selected interest',
      (tester) async {
    tester.view.physicalSize = const Size(393, 852);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    OnboardingInterest? submitted;
    await tester.pumpWidget(MaterialApp(
        theme: AppTheme.light(),
        home: InterestSelectionScreen(
            onContinue: (interest) => submitted = interest)));
    await tester.pumpAndSettle();
    expect(find.text('Bước 3/5'), findsOneWidget);
    expect(find.byType(OnboardingGridCard), findsNWidgets(8));
    expect(
        tester
            .widget<OnboardingGridCard>(find.byType(OnboardingGridCard).first)
            .selected,
        isTrue);
    expect(
        tester.getTopLeft(find.text(OnboardingInterest.sourceCode.label)).dx,
        lessThan(
            tester.getTopLeft(find.text(OnboardingInterest.music.label)).dx));
    for (final interest in OnboardingInterest.values) {
      await tester.ensureVisible(find.text(interest.label));
      await tester.tap(find.text(interest.label));
      await tester.pumpAndSettle();
      expect(
          tester
              .widgetList<OnboardingGridCard>(find.byType(OnboardingGridCard))
              .where((card) => card.selected)
              .single
              .label,
          interest.label);
      await tester.tap(find.text('Tiếp tục'));
      await tester.pump();
      expect(submitted, interest);
    }
    expect(tester.takeException(), isNull);
  });

  for (final size in [
    const Size(320, 568),
    const Size(393, 852),
    const Size(852, 393)
  ]) {
    testWidgets('Interests remain usable at $size with 200% text',
        (tester) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(MaterialApp(
          theme: AppTheme.light(),
          home: MediaQuery(
              data: MediaQueryData(
                  size: size,
                  textScaler: const TextScaler.linear(2),
                  padding: const EdgeInsets.only(top: 44, bottom: 34)),
              child: InterestSelectionScreen(onContinue: (_) {}))));
      await tester.pumpAndSettle();
      for (final interest in OnboardingInterest.values) {
        await tester.ensureVisible(find.text(interest.label));
        await tester.tap(find.text(interest.label));
        await tester.pumpAndSettle();
      }
      expect(find.text('Tiếp tục').hitTestable(), findsOneWidget);
      expect(
          tester.getRect(find.byKey(const Key('onboarding-continue'))).bottom,
          lessThanOrEqualTo(size.height - 34));
      expect(tester.takeException(), isNull);
    });
  }
}
