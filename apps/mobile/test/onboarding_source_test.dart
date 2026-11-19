import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import 'package:freelance_digital_mobile/app.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/discovery_source_screen.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/widgets/discovery_source_card.dart';
import 'package:freelance_digital_mobile/features/auth/presentation/login_screen.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/interest_selection_screen.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/goal_selection_screen.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/onboarding_review_screen.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/widgets/onboarding_grid_card.dart';

void main() {
  testWidgets('Discovery starts empty and submits exactly one chosen source', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(393, 780);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    DiscoverySource? submitted;
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light(),
        home: DiscoverySourceScreen(onContinue: (source) => submitted = source),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Bước 2/5'), findsOneWidget);
    expect(find.byType(DiscoverySourceCard), findsNWidgets(7));
    expect(
      tester
          .widgetList<DiscoverySourceCard>(find.byType(DiscoverySourceCard))
          .where((card) => card.selected),
      isEmpty,
    );
    final cards = find.byType(DiscoverySourceCard);
    final youtube = tester.getRect(cards.at(0));
    final tiktok = tester.getRect(cards.at(1));
    expect(youtube.top, closeTo(tiktok.top, 0.1));
    expect(youtube.left, lessThan(tiktok.left));
    for (final source in DiscoverySource.values) {
      await tester.ensureVisible(find.text(source.label));
      await tester.tap(find.text(source.label));
      await tester.pumpAndSettle();
      expect(
        tester
            .widgetList<DiscoverySourceCard>(find.byType(DiscoverySourceCard))
            .where((card) => card.selected)
            .single
            .source,
        source,
      );
      await tester.tap(find.text('Tiếp tục'));
      await tester.pump();
      expect(submitted, source);
    }
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'Real routes carry multiple interests to review and login, and restore them on back',
    (tester) async {
      tester.view.physicalSize = const Size(393, 852);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      appRouter.go(RouteNames.onboardingRole);
      await tester.pumpWidget(const ProvaApp());
      await tester.pumpAndSettle();
      expect(find.byIcon(Icons.chevron_right_rounded), findsNothing);
      expect(find.byIcon(Icons.arrow_forward_rounded), findsNothing);
      expect(find.byIcon(Icons.check_rounded), findsNothing);
      await tester.tap(find.text('Khách hàng'));
      await tester.pump(); // Continue turns on once a role is chosen.
      await tester.tap(find.text('Tiếp tục'));
      await tester.pumpAndSettle();
      expect(find.byType(DiscoverySourceScreen), findsOneWidget);
      expect(find.byIcon(Icons.chevron_right_rounded), findsNothing);
      expect(find.byIcon(Icons.arrow_forward_rounded), findsNothing);
      expect(find.byIcon(Icons.check_rounded), findsNothing);
      expect(
        GoRouterState.of(
          tester.element(find.byType(DiscoverySourceScreen)),
        ).uri.queryParameters['role'],
        'client',
      );
      await tester.tap(find.text('TikTok'));
      await tester.pump();
      await tester.tap(find.text('Tiếp tục'));
      await tester.pumpAndSettle();
      expect(find.byType(InterestSelectionScreen), findsOneWidget);
      expect(find.byIcon(Icons.chevron_right_rounded), findsNothing);
      expect(find.byIcon(Icons.arrow_forward_rounded), findsNothing);
      await tester.ensureVisible(
        find.text(OnboardingInterest.sourceCode.label),
      );
      await tester.tap(find.text(OnboardingInterest.sourceCode.label));
      await tester.ensureVisible(find.text('UI/UX'));
      await tester.tap(find.text('UI/UX'));
      await tester.pump();
      expect(find.byIcon(Icons.check_rounded), findsNWidgets(2));
      await tester.tap(find.text('Tiếp tục'));
      await tester.pumpAndSettle();
      expect(find.byType(GoalSelectionScreen), findsOneWidget);
      expect(find.byIcon(Icons.chevron_right_rounded), findsNothing);
      expect(find.byIcon(Icons.arrow_forward_rounded), findsNothing);
      expect(find.byIcon(Icons.check_rounded), findsNothing);
      await tester.ensureVisible(find.text(OnboardingGoal.nftCopyright.label));
      await tester.tap(find.text(OnboardingGoal.nftCopyright.label));
      await tester.pump();
      await tester.tap(find.text('Hoàn tất'));
      await tester.pumpAndSettle();
      expect(find.byType(OnboardingReviewScreen), findsOneWidget);
      expect(find.byIcon(Icons.chevron_right_rounded), findsNWidgets(4));
      expect(find.byIcon(Icons.arrow_forward_rounded), findsOneWidget);
      expect(find.text('Source code Fullstack\nUI/UX'), findsOneWidget);
      await tester.tap(find.text('Xác nhận & hoàn tất'));
      await tester.pumpAndSettle();
      final loginUri = GoRouterState.of(
        tester.element(find.byType(LoginScreen)),
      ).uri;
      expect(loginUri.path, RouteNames.login);
      expect(loginUri.queryParameters, {
        'role': 'client',
        'source': 'tiktok',
        'interest': 'sourceCode,uiUx',
        'goal': 'nftCopyright',
      });
      appRouter.pop();
      await tester.pumpAndSettle();
      expect(find.byType(OnboardingReviewScreen), findsOneWidget);
      appRouter.pop();
      await tester.pumpAndSettle();
      expect(
        tester
            .widgetList<OnboardingGridCard>(find.byType(OnboardingGridCard))
            .where((card) => card.selected)
            .single
            .label,
        OnboardingGoal.nftCopyright.label,
      );
      appRouter.pop();
      await tester.pumpAndSettle();
      expect(
        tester
            .widgetList<OnboardingGridCard>(find.byType(OnboardingGridCard))
            .where((card) => card.selected)
            .map((card) => card.label),
        [OnboardingInterest.sourceCode.label, 'UI/UX'],
      );
      appRouter.pop();
      await tester.pumpAndSettle();
      expect(
        tester
            .widgetList<DiscoverySourceCard>(find.byType(DiscoverySourceCard))
            .where((card) => card.selected)
            .single
            .source,
        DiscoverySource.tiktok,
      );
      appRouter.pop();
      await tester.pumpAndSettle();
      expect(find.text('Bước 1/5'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  for (final size in [
    const Size(320, 568),
    const Size(393, 852),
    const Size(852, 393),
  ]) {
    testWidgets('Discovery source remains reachable at $size with 200% text', (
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
            child: DiscoverySourceScreen(onContinue: (_) {}),
          ),
        ),
      );
      await tester.pumpAndSettle();
      for (final source in DiscoverySource.values) {
        await tester.ensureVisible(find.text(source.label));
        await tester.tap(find.text(source.label));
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
