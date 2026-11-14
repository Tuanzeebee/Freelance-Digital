import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/widgets/onboarding_scaffold.dart';
import 'package:freelance_digital_mobile/shared/widgets/prova_logo.dart';

void main() {
  for (final device in <(Size, EdgeInsets)>[
    (const Size(393, 852), const EdgeInsets.only(top: 59, bottom: 34)),
    (const Size(320, 568), const EdgeInsets.only(top: 24)),
    (
      const Size(852, 393),
      const EdgeInsets.only(left: 59, right: 34, bottom: 21),
    ),
  ]) {
    testWidgets(
      'All five headers sit just inside the safe area at ${device.$1}',
      (tester) async {
        tester.view.physicalSize = device.$1;
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        for (int step = 1; step <= 5; step++) {
          await tester.pumpWidget(
            MaterialApp(
              theme: AppTheme.light(),
              home: MediaQuery(
                data: MediaQueryData(
                  size: device.$1,
                  padding: device.$2,
                  viewPadding: device.$2,
                ),
                child: OnboardingScaffold(
                  step: step,
                  title: 'Heading',
                  description: 'Description',
                  content: (_, __) => const Text('Content'),
                  onContinue: () {},
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();
          final logo = tester.getRect(find.byType(ProvaHeroIcon));
          final header = tester.getRect(
            find
                .ancestor(
                  of: find.byType(ProvaHeroIcon),
                  matching: find.byType(Row),
                )
                .first,
          );
          final safeTop = math.max(device.$2.top, 4);
          expect(header.top, inInclusiveRange(safeTop, safeTop + 16));
          expect(logo.top, greaterThanOrEqualTo(header.top));
          expect(logo.left, greaterThanOrEqualTo(device.$2.left));
          expect(
            logo.right,
            lessThanOrEqualTo(device.$1.width - device.$2.right),
          );
          expect(logo.bottom, lessThan(device.$1.height - device.$2.bottom));
          expect(tester.takeException(), isNull);
        }
      },
    );
  }
}
