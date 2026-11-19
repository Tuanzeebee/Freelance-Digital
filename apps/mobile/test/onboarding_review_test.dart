import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import 'package:freelance_digital_mobile/app.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/onboarding_draft.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/onboarding_review_screen.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/widgets/onboarding_grid_card.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/widgets/onboarding_role_card.dart';
import 'package:freelance_digital_mobile/features/auth/presentation/login_screen.dart';
import 'support/onboarding_steps.dart';

void main() {
  const reviewUrl =
      '/onboarding/review?role=client&source=tiktok&interest=uiUx&goal=nftCopyright';

  test('Legacy auditor links are accepted and serialized as Studio', () {
    final query = {...Uri.parse(reviewUrl).queryParameters, 'role': 'auditor'};
    final draft = OnboardingDraft.fromQuery(query);
    addTearDown(draft.dispose);
    expect(OnboardingDraft.isComplete(query), isTrue);
    expect(draft.role, OnboardingRole.studio);
    expect(draft.query['role'], 'studio');
  });

  testWidgets(
    'Review displays real choices, edits them and preserves draft on back',
    (tester) async {
      tester.view.physicalSize = const Size(393, 852);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      appRouter.go(
        '/onboarding/goal?role=client&source=tiktok&interest=uiUx&goal=nftCopyright',
      );
      await tester.pumpWidget(const ProvaApp());
      await tester.pumpAndSettle();
      await tester.tap(find.text('Hoàn tất'));
      await tester.pumpAndSettle();
      expect(find.byType(OnboardingReviewScreen), findsOneWidget);
      expect(find.text('Bước 5/5'), findsOneWidget);
      for (final label in [
        'Khách hàng',
        'TikTok',
        'UI/UX',
        'Bảo vệ quyền sở hữu on-chain',
      ]) {
        expect(find.text(label), findsOneWidget);
      }
      await tester.tap(find.byKey(const Key('review-role')));
      await tester.pumpAndSettle();
      expect(
        tester
            .widgetList<OnboardingRoleCard>(find.byType(OnboardingRoleCard))
            .where((card) => card.selected)
            .single
            .role,
        OnboardingRole.client,
      );
      await tester.ensureVisible(find.text('Studio'));
      await tester.tap(find.text('Studio'));
      await tester.tap(find.text('Tiếp tục'));
      await tester.pumpAndSettle();
      expect(find.text('Studio'), findsOneWidget);
      await tester.tap(find.byKey(const Key('review-source')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('YouTube'));
      appRouter.pop(); // Cancel without saving.
      await tester.pumpAndSettle();
      expect(find.text('TikTok'), findsOneWidget);
      await tester.tap(find.byKey(const Key('review-source')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('YouTube'));
      await tester.tap(find.text('Tiếp tục'));
      await tester.pumpAndSettle();
      expect(find.text('YouTube'), findsOneWidget);
      await tester.tap(find.byKey(const Key('review-interest')));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Mobile App'));
      await tester.tap(find.text('Mobile App'));
      await tester.tap(find.text('Tiếp tục'));
      await tester.pumpAndSettle();
      expect(find.text('UI/UX\nMobile App'), findsOneWidget);
      await tester.ensureVisible(find.byKey(const Key('review-goal')));
      await tester.tap(find.byKey(const Key('review-goal')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('AI Matching\nghép cặp nhanh'));
      await tester.tap(find.text('Hoàn tất'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Quay lại'));
      await tester.pumpAndSettle();
      expect(
        tester
            .widgetList<OnboardingGridCard>(find.byType(OnboardingGridCard))
            .where((card) => card.selected)
            .single
            .label,
        'AI Matching\nghép cặp nhanh',
      );
      await tester.tap(find.text('Hoàn tất'));
      await tester.pumpAndSettle();
      expect(find.text('Studio'), findsOneWidget);
      expect(find.text('UI/UX\nMobile App'), findsOneWidget);
      await tester.tap(find.text('Xác nhận & hoàn tất'));
      await tester.pumpAndSettle();
      expect(
        GoRouterState.of(
          tester.element(find.byType(LoginScreen)),
        ).uri.queryParameters,
        {
          'role': 'studio',
          'source': 'youtube',
          'interest': 'uiUx,mobileApp',
          'goal': 'aiMatching',
        },
      );
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'Review edits remain selected when backing through every earlier step',
    (tester) async {
      tester.view.physicalSize = const Size(393, 852);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      appRouter.go(RouteNames.onboardingRole);
      await tester.pumpWidget(const ProvaApp());
      await tester.pumpAndSettle();
      for (int i = 0; i < 3; i++) {
        await chooseFirst(tester);
        await tester.tap(find.text('Tiếp tục'));
        await tester.pumpAndSettle();
      }
      await chooseFirst(tester);
      await tester.tap(find.text('Hoàn tất'));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('review-role')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Khách hàng'));
      await tester.tap(find.text('Tiếp tục'));
      await tester.pumpAndSettle();
      for (int i = 0; i < 4; i++) {
        appRouter.pop();
        await tester.pumpAndSettle();
      }
      expect(
        tester
            .widgetList<OnboardingRoleCard>(find.byType(OnboardingRoleCard))
            .where((card) => card.selected)
            .single
            .role,
        OnboardingRole.client,
      );
      // The choices made before are kept.
      for (int i = 0; i < 3; i++) {
        await tester.tap(find.text('Tiếp tục'));
        await tester.pumpAndSettle();
      }
      await tester.tap(find.text('Hoàn tất'));
      await tester.pumpAndSettle();
      expect(find.text('Khách hàng'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  for (final size in [
    const Size(320, 568),
    const Size(393, 780),
    const Size(852, 393),
  ]) {
    testWidgets('Review stays usable at $size with large text', (tester) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      tester.platformDispatcher.textScaleFactorTestValue = 2;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      appRouter.go(reviewUrl);
      await tester.pumpWidget(const ProvaApp());
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byKey(const Key('review-goal')));
      expect(find.text('Quay lại').hitTestable(), findsOneWidget);
      expect(find.text('Xác nhận & hoàn tất').hitTestable(), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('Review without complete valid choices returns to role selection', (
    tester,
  ) async {
    for (final url in [
      '/onboarding/review',
      '/onboarding/review?role=invalid&source=tiktok&interest=uiUx&goal=smartEscrow',
      '/onboarding/review?role=client&source=tiktok&interest=uiUx,invalid&goal=smartEscrow',
      '/onboarding/review?role=client&source=tiktok&interest=&goal=smartEscrow',
    ]) {
      appRouter.go(url);
      await tester.pumpWidget(const ProvaApp());
      await tester.pumpAndSettle();
      expect(find.byType(OnboardingReviewScreen), findsNothing);
      expect(find.text('Bước 1/5'), findsOneWidget);
      expect(tester.takeException(), isNull);
    }
  });
}
