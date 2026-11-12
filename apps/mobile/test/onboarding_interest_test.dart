import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:freelance_digital_mobile/core/config/theme/app_colors.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/shared/widgets/primary_button.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/interest_selection_screen.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/widgets/onboarding_grid_card.dart';

void main() {
  testWidgets('Interests toggle independently and submit multiple choices', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(393, 852);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    Set<OnboardingInterest>? submitted;
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light(),
        home: InterestSelectionScreen(
          onContinue: (interest) => submitted = interest,
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Bước 3/5'), findsOneWidget);
    expect(find.byType(OnboardingGridCard), findsNWidgets(12));
    expect(
      tester
          .widget<OnboardingGridCard>(find.byType(OnboardingGridCard).first)
          .selected,
      isTrue,
    );
    expect(
      tester.getTopLeft(find.text(OnboardingInterest.sourceCode.label)).dx,
      lessThan(tester.getTopLeft(find.text(OnboardingInterest.music.label)).dx),
    );
    await tester.tap(find.text(OnboardingInterest.sourceCode.label));
    await tester.pumpAndSettle();
    expect(
      tester
          .widget<PrimaryButton>(find.byKey(const Key('onboarding-continue')))
          .onPressed,
      isNull,
    );
    await tester.tap(find.text('Tiếp tục'));
    expect(submitted, isNull);
    for (final interest in [
      OnboardingInterest.music,
      OnboardingInterest.uiUx,
    ]) {
      await tester.ensureVisible(find.text(interest.label));
      await tester.tap(find.text(interest.label));
      await tester.pumpAndSettle();
    }
    final selected = tester
        .widgetList<OnboardingGridCard>(find.byType(OnboardingGridCard))
        .where((card) => card.selected)
        .map((card) => card.label);
    expect(selected, [
      OnboardingInterest.music.label,
      OnboardingInterest.uiUx.label,
    ]);
    final musicCard = find.ancestor(
      of: find.text(OnboardingInterest.music.label),
      matching: find.byType(OnboardingGridCard),
    );
    final icon = tester.widget<Image>(
      find.descendant(of: musicCard, matching: find.byType(Image)),
    );
    expect(icon.color, AppColors.primary);
    expect(
      find.descendant(
        of: musicCard,
        matching: find.byIcon(Icons.check_rounded),
      ),
      findsOneWidget,
    );
    await tester.tap(find.text('Tiếp tục'));
    expect(submitted, {OnboardingInterest.music, OnboardingInterest.uiUx});
    expect(tester.takeException(), isNull);
  });

  for (final size in [
    const Size(320, 568),
    const Size(393, 852),
    const Size(852, 393),
  ]) {
    testWidgets('Interests remain usable at $size with 200% text', (
      tester,
    ) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light(),
          home: MediaQuery(
            data: MediaQueryData(
              size: size,
              textScaler: const TextScaler.linear(2),
              padding: const EdgeInsets.only(top: 44, bottom: 34),
            ),
            child: InterestSelectionScreen(onContinue: (_) {}),
          ),
        ),
      );
      await tester.pumpAndSettle();
      for (final interest in OnboardingInterest.values) {
        await tester.ensureVisible(find.text(interest.label));
        await tester.tap(find.text(interest.label));
        await tester.pumpAndSettle();
      }
      expect(find.text('Tiếp tục').hitTestable(), findsOneWidget);
      expect(
        tester.getRect(find.byKey(const Key('onboarding-continue'))).bottom,
        lessThanOrEqualTo(size.height - 34),
      );
      expect(tester.takeException(), isNull);
    });
  }
}
