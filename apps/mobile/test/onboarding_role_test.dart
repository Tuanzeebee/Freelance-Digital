import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:freelance_digital_mobile/core/config/theme/app_colors.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/role_selection_screen.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/widgets/onboarding_role_card.dart';

import 'support/onboarding_steps.dart';

void main() {
  testWidgets('Role selection starts empty and submits the chosen role', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(393, 780);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    OnboardingRole? submitted;
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light(),
        home: RoleSelectionScreen(onContinue: (role) => submitted = role),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Bước 1/5'), findsOneWidget);
    expect(find.byType(OnboardingRoleCard), findsNWidgets(4));
    expect(
      tester
          .widgetList<OnboardingRoleCard>(find.byType(OnboardingRoleCard))
          .where((card) => card.selected),
      isEmpty,
    );
    await tester.tap(find.text('Tiếp tục'));
    await tester.pump();
    expect(submitted, isNull, reason: 'nothing chosen yet');
    for (final role in OnboardingRole.values) {
      await tester.ensureVisible(find.text(role.title));
      await tester.tap(find.text(role.title));
      await tester.pumpAndSettle();
      expect(
        tester
            .widgetList<OnboardingRoleCard>(find.byType(OnboardingRoleCard))
            .where((card) => card.selected)
            .single
            .role,
        role,
      );
      await tester.tap(find.text('Tiếp tục'));
      await tester.pump();
      expect(submitted, role);
    }
    final studioCard = find.ancestor(
      of: find.text('Studio'),
      matching: find.byType(OnboardingRoleCard),
    );
    final icon = tester.widget<Image>(
      find.descendant(of: studioCard, matching: find.byType(Image)),
    );
    expect(
      (icon.image as AssetImage).assetName,
      'assets/images/onboarding/icon-users.png',
    );
    expect(icon.color, AppColors.primary);
    expect(tester.takeException(), isNull);
  });

  for (final size in [
    const Size(320, 568),
    const Size(393, 852),
    const Size(852, 393),
  ]) {
    testWidgets('Role selection remains usable at $size with large text', (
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
            child: RoleSelectionScreen(onContinue: (_) {}),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text(OnboardingRole.studio.title));
      await tester.tap(find.text(OnboardingRole.studio.title));
      await tester.pumpAndSettle();
      expect(find.text('Tiếp tục').hitTestable(), findsOneWidget);
      expect(
        tester.getRect(find.byKey(const Key('onboarding-continue'))).bottom,
        lessThanOrEqualTo(size.height - 34),
      );
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('Double tap on Continue pushes the next step only once', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(393, 852);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final router = createAppRouter(initialLocation: RouteNames.onboardingRole);
    addTearDown(router.dispose);
    await tester.pumpWidget(
      MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    );
    await tester.pumpAndSettle();
    await chooseFirst(tester);

    // Two taps land before go_router has pushed the next page.
    await tester.tap(find.text('Tiếp tục'));
    await tester.tap(find.text('Tiếp tục'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.onboardingSource);

    router.pop();
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.onboardingRole);
    expect(find.text('Bước 1/5'), findsOneWidget);
  });

  testWidgets('Swipe left goes to the next step, swipe right goes back', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(393, 852);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final router = createAppRouter(initialLocation: RouteNames.onboardingRole);
    addTearDown(router.dispose);
    await tester.pumpWidget(
      MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text(OnboardingRole.freelancer.title));
    await tester.pumpAndSettle();

    await tester.fling(find.text('Bước 1/5'), const Offset(-300, 0), 1000);
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.onboardingSource);

    await tester.fling(find.text('Bước 2/5'), const Offset(300, 0), 1000);
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.onboardingRole);
  });
}
