import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/goal_selection_screen.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/widgets/onboarding_grid_card.dart';

void main() {
  testWidgets(
    'Goals match step four and complete with exactly one chosen goal',
    (tester) async {
      tester.view.physicalSize = const Size(393, 852);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      OnboardingGoal? completed;
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light(),
          home: GoalSelectionScreen(onComplete: (goal) => completed = goal),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Bước 4/5'), findsOneWidget);
      expect(find.text('Hoàn tất'), findsOneWidget);
      expect(find.text('Tiếp tục'), findsNothing);
      expect(find.byType(OnboardingGridCard), findsNWidgets(4));
      expect(
        tester
            .widgetList<OnboardingGridCard>(find.byType(OnboardingGridCard))
            .where((card) => card.selected),
        isEmpty,
      );
      await tester.tap(find.text('Hoàn tất'));
      await tester.pump();
      expect(completed, isNull, reason: 'nothing chosen yet');
      for (final goal in OnboardingGoal.values) {
        await tester.ensureVisible(find.text(goal.label));
        await tester.tap(find.text(goal.label));
        await tester.pumpAndSettle();
        expect(
          tester
              .widgetList<OnboardingGridCard>(find.byType(OnboardingGridCard))
              .where((card) => card.selected)
              .single
              .label,
          goal.label,
        );
        await tester.tap(find.text('Hoàn tất'));
        await tester.pump();
        expect(completed, goal);
      }
      expect(tester.takeException(), isNull);
    },
  );

  for (final size in [
    const Size(320, 568),
    const Size(393, 780),
    const Size(852, 393),
  ]) {
    testWidgets('Goals stay usable at $size with 200% text', (tester) async {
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
            child: GoalSelectionScreen(onComplete: (_) {}),
          ),
        ),
      );
      await tester.pumpAndSettle();
      for (final goal in OnboardingGoal.values) {
        await tester.ensureVisible(find.text(goal.label));
        await tester.tap(find.text(goal.label));
        await tester.pumpAndSettle();
      }
      expect(find.text('Hoàn tất').hitTestable(), findsOneWidget);
      expect(
        tester.getRect(find.byKey(const Key('onboarding-continue'))).bottom,
        lessThanOrEqualTo(size.height - 34),
      );
      expect(tester.takeException(), isNull);
    });
  }
}
