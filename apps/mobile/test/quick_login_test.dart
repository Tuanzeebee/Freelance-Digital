import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/providers/core_providers.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/auth/data/auth_controller.dart';
import 'package:freelance_digital_mobile/features/auth/presentation/quick_login_screen.dart';
import 'package:freelance_digital_mobile/features/auth/providers/me_provider.dart';
import 'package:go_router/go_router.dart';

import 'support/auth_fakes.dart';
import 'support/me_fakes.dart';

Future<void> seedRemembered(MemoryCredentials device) async {
  final first = controllerFor(
    device,
    (_) async => apiResponse(sessionPayload()),
  );
  await first.verifyCode('vy@example.com', '123456');
  await first.enableBiometrics();
}

Future<GoRouter> openQuick(
  WidgetTester tester,
  AuthController auth, {
  String path = RouteNames.login,
  Size size = const Size(393, 852),
  double textScale = 1,
  double keyboard = 0,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.view.padding = const FakeViewPadding(top: 47, bottom: 34);
  tester.view.viewInsets = FakeViewPadding(bottom: keyboard);
  tester.platformDispatcher.textScaleFactorTestValue = textScale;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final router = createAppRouter(initialLocation: path, auth: auth);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        authControllerProvider.overrideWithValue(auth),
        meRepositoryProvider.overrideWithValue(
          FakeMeRepository(fakeMe(onboardedAt: DateTime.utc(2026, 11))),
        ),
      ],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return router;
}

Future<void> tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('First-time users see the existing login choices', (
    tester,
  ) async {
    final auth = controllerFor(
      MemoryCredentials(),
      (_) async => apiResponse({}),
    );
    await openQuick(tester, auth);
    expect(find.text('Chọn cách đăng nhập'), findsOneWidget);
    expect(find.byType(QuickLoginScreen), findsNothing);
  });

  testWidgets(
    'Cold start shows the saved account without prompting biometrics',
    (tester) async {
      final device = MemoryCredentials();
      await seedRemembered(device);
      final auth = controllerFor(device, (_) async => apiResponse({}));
      final router = await openQuick(tester, auth, path: RouteNames.onboarding);
      expect(router.state.uri.path, RouteNames.login);
      expect(find.text('Đăng nhập nhanh'), findsOneWidget);
      expect(find.text('Trọng Vỹ'), findsOneWidget);
      expect(find.text('v•••@example.com'), findsOneWidget);
      expect(device.protectedReads, 0);
      await tap(tester, find.text('Đổi phương thức'));
      expect(find.text('Chọn cách đăng nhập'), findsOneWidget);
      router.pop();
      await tester.pumpAndSettle();
      await tap(tester, find.text('Đăng nhập bằng Ví'));
      expect(router.state.uri.path, RouteNames.loginWallet);
    },
  );

  testWidgets(
    'Canceled fingerprint stays signed out and successful unlock enters Home',
    (tester) async {
      final device = MemoryCredentials();
      await seedRemembered(device);
      device.readError = PlatformException(code: 'UserCanceled');
      var requests = 0;
      final auth = controllerFor(device, (_) async {
        requests++;
        return apiResponse(sessionPayload(token: 'refresh-two'));
      });
      final router = await openQuick(tester, auth);
      final fingerprint = find.byKey(const Key('quick-login-biometric'));
      await tap(tester, fingerprint);
      expect(router.state.uri.path, RouteNames.login);
      expect(auth.session, isNull);
      expect(requests, 0);
      device.readError = null;
      await tap(tester, fingerprint);
      expect(router.state.uri.path, RouteNames.home);
      expect(auth.session, isNotNull);
      expect(device.refreshToken, 'refresh-two');
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'OTP fallback requests email, supports paste and explicit opt-in',
    (tester) async {
      final device = MemoryCredentials();
      await seedRemembered(device);
      var requested = false;
      final auth = controllerFor(device, (request) async {
        if (request.url.path.endsWith('/start')) {
          requested = true;
          return apiResponse({}, status: 202);
        }
        return apiResponse(sessionPayload());
      });
      final router = await openQuick(tester, auth);
      await tap(tester, find.text('Đăng nhập'));
      expect(find.text('Vui lòng nhập đủ 6 số xác thực.'), findsOneWidget);
      await tap(tester, find.text('Gửi yêu cầu mã xác nhận'));
      expect(requested, isTrue);
      expect(find.text('Gửi lại sau 45s'), findsOneWidget);
      final input = find.descendant(
        of: find.byKey(const Key('quick-login-otp')),
        matching: find.byType(TextField),
      );
      await tester.enterText(input, '12a3456');
      expect(tester.widget<TextField>(input).controller!.text, '123456');
      await tap(tester, find.text('Đăng nhập'));
      expect(find.text('Bật đăng nhập nhanh?'), findsOneWidget);
      await tap(tester, find.text('Để sau'));
      expect(router.state.uri.path, RouteNames.home);
      expect(device.refreshToken, isNull);
      await tester.pump(const Duration(seconds: 46));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'First email login offers native enrollment after server verification',
    (tester) async {
      final device = MemoryCredentials();
      final auth = controllerFor(
        device,
        (_) async => apiResponse(sessionPayload()),
      );
      final router = await openQuick(tester, auth, path: RouteNames.loginEmail);
      await tester.enterText(
        find.byKey(const Key('auth-email')),
        'vy@example.com',
      );
      await tester.enterText(find.byKey(const Key('auth-otp-0')), '123456');
      await tap(tester, find.text('Xác nhận'));
      expect(find.text('Bật đăng nhập nhanh?'), findsOneWidget);
      await tap(tester, find.text('Bật sinh trắc học'));
      expect(router.state.uri.path, RouteNames.home);
      expect(device.refreshToken, 'refresh-one');
      expect(auth.quickLoginEnabled, isTrue);
      expect(tester.takeException(), isNull);
    },
  );

  for (final (size, scale, keyboard) in [
    (const Size(320, 568), 1.5, 240.0),
    (const Size(393, 852), 1.0, 0.0),
    (const Size(800, 1280), 1.0, 0.0),
  ]) {
    testWidgets(
      'Quick login stays usable at $size, text $scale and keyboard $keyboard',
      (tester) async {
        final device = MemoryCredentials();
        await seedRemembered(device);
        final auth = controllerFor(device, (_) async => apiResponse({}));
        await openQuick(
          tester,
          auth,
          size: size,
          textScale: scale,
          keyboard: keyboard,
        );
        await tester.ensureVisible(find.text('Đổi phương thức'));
        await tester.pumpAndSettle();
        expect(find.text('Đổi phương thức').hitTestable(), findsOneWidget);
      },
    );
  }
}
