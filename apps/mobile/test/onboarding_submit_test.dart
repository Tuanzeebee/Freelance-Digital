import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/providers/core_providers.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/auth/data/auth_controller.dart';
import 'package:freelance_digital_mobile/features/auth/presentation/widgets/complete_sign_in.dart';
import 'package:freelance_digital_mobile/features/auth/providers/me_provider.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/interest_selection_screen.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;

import 'support/auth_fakes.dart';
import 'support/me_fakes.dart';

const draft = <String, Object>{
  'persona': 'FREELANCER',
  'source': 'facebook',
  'domains': ['ai_ml'],
  'primary_goal': 'ai_matching',
};

class Harness {
  Harness(this.auth, this.me, this.paths, this.container, this.router);
  final AuthController auth;
  final FakeMeRepository me;
  final List<String> paths;
  final ProviderContainer container;
  final GoRouter router;
  String get location => router.routerDelegate.currentConfiguration.uri.path;
}

/// Signs in through the backend OTP, then pumps a router whose `/` button
/// runs [completeSignIn].
Future<Harness> signedIn(WidgetTester tester, {DateTime? onboardedAt}) async {
  final paths = <String>[];
  final auth = controllerFor(MemoryCredentials()..supported = false, (
    http.Request r,
  ) async {
    final path = r.url.path.replaceFirst('/api/v1', '');
    paths.add(path);
    return apiResponse(
      path == '/auth/refresh'
          ? (sessionPayload(token: 'refresh-two')..['access_token'] = 'a2')
          : sessionPayload(),
    );
  });
  await auth.verifyCode('vy@example.com', '123456');
  paths.clear();
  final me = FakeMeRepository(fakeMe(onboardedAt: onboardedAt));
  final container = ProviderContainer(
    overrides: [
      authControllerProvider.overrideWithValue(auth),
      meRepositoryProvider.overrideWithValue(me),
    ],
  );
  addTearDown(container.dispose);
  final router = GoRouter(
    routes: [
      GoRoute(
        path: '/',
        builder: (context, _) => TextButton(
          onPressed: () => completeSignIn(context, auth),
          child: const Text('go'),
        ),
      ),
      for (final path in [RouteNames.home, RouteNames.onboardingRole])
        GoRoute(path: path, builder: (_, _) => Text(path)),
    ],
  );
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp.router(routerConfig: router),
    ),
  );
  return Harness(auth, me, paths, container, router);
}

Future<void> go(WidgetTester tester) async {
  await tester.tap(find.text('go'));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('sign_in_submits_pending_draft_then_refreshes', (tester) async {
    final h = await signedIn(tester);
    h.container.read(pendingOnboardingProvider.notifier).hold(draft);
    await go(tester);
    expect(h.me.submitted, [draft]);
    expect(h.paths, ['/auth/refresh']); // roles changed: new access token
    expect(h.auth.session?.accessToken, 'a2');
    expect(h.container.read(pendingOnboardingProvider), isNull);
    expect(h.location, RouteNames.home);
  });

  testWidgets('sign_in_without_draft_opens_onboarding', (tester) async {
    final h = await signedIn(tester);
    await go(tester);
    expect(h.me.submitted, isEmpty);
    expect(h.location, RouteNames.onboardingRole);
  });

  testWidgets('completed_account_goes_home', (tester) async {
    final h = await signedIn(tester, onboardedAt: DateTime.utc(2026, 11));
    h.container.read(pendingOnboardingProvider.notifier).hold(draft);
    await go(tester);
    expect(h.me.submitted, isEmpty);
    expect(h.paths, isEmpty);
    expect(h.container.read(pendingOnboardingProvider), isNull);
    expect(h.location, RouteNames.home);
  });

  testWidgets('account_load_failure_still_goes_home', (tester) async {
    final h = await signedIn(tester);
    h.me.fetchError = Exception('offline');
    await go(tester);
    expect(h.location, RouteNames.home);
  });

  testWidgets('account_load_failure_keeps_pending_draft', (tester) async {
    final h = await signedIn(tester);
    h.container.read(pendingOnboardingProvider.notifier).hold(draft);
    h.me.fetchError = Exception('offline');
    await go(tester);
    expect(h.me.submitted, isEmpty);
    expect(h.container.read(pendingOnboardingProvider), draft);
  });

  testWidgets('review_confirm_while_signed_in_submits_directly', (
    tester,
  ) async {
    final h = await signedIn(tester);
    final router = createAppRouter(
      auth: h.auth,
      initialLocation: Uri(
        path: RouteNames.onboardingReview,
        queryParameters: {
          'role': 'freelancer',
          'source': 'facebook',
          'interest': 'ai',
          'goal': 'aiMatching',
        },
      ).toString(),
    );
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: h.container,
        child: MaterialApp.router(
          theme: AppTheme.light(),
          routerConfig: router,
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Xác nhận & hoàn tất'));
    await tester.tap(find.text('Xác nhận & hoàn tất'));
    await tester.pumpAndSettle();
    expect(h.me.submitted.single['domains'], ['ai_ml']);
    expect(
      router.routerDelegate.currentConfiguration.uri.path,
      RouteNames.home,
    );
  });

  test('interest_grid_offers_twelve_domains', () {
    // Same list as user-service entity.OnboardingDomains.
    expect(OnboardingInterest.values.map((v) => v.apiValue).toSet(), {
      'web3_blockchain',
      'fullstack_dev',
      'ui_ux_design',
      'ai_ml',
      'mobile_app',
      'templates_no_code',
      'audio_3d',
      'audio_music',
      'digital_marketing',
      'writing_translation',
      'education_coaching',
      'other',
    });
    expect(
      [for (final v in OnboardingInterest.values.skip(8)) v.label],
      ['Marketing số', 'Viết & dịch thuật', 'Giáo dục & coaching', 'Khác'],
    );
  });

  testWidgets('interest_grid_shows_new_domains', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light(),
        home: InterestSelectionScreen(onContinue: (_) {}),
      ),
    );
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(find.text('Khác'), 200);
    expect(find.text('Giáo dục & coaching'), findsOneWidget);
  });
}
