import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/features/auth/presentation/login_screen.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/onboarding_screen.dart';
import 'package:freelance_digital_mobile/features/auth/presentation/email_login_screen.dart';

void main() {
  testWidgets(
      'Login renders all reference methods using the requested background',
      (tester) async {
    tester.view.physicalSize = const Size(384, 784);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
        MaterialApp(theme: AppTheme.light(), home: const LoginScreen()));
    await tester.pumpAndSettle();
    for (final label in [
      'Prova',
      'Chọn cách đăng nhập',
      'Tiếp tục với phương thức phù hợp cho bạn',
      'Đăng nhập bằng Email',
      'Nhận mã OTP qua email',
      'Đăng nhập bằng Ví',
      'Core.app, MetaMask, OKX Wallet',
      'Đăng nhập nhanh',
      'Google hoặc GitHub',
      'Core.app',
      'MetaMask',
      'OKX',
      'Google',
      'GitHub',
    ]) {
      expect(find.text(label), findsOneWidget);
    }
    expect(find.textContaining('Chính sách bảo mật', findRichText: true),
        findsOneWidget);
    expect(
        find.byWidgetPredicate((widget) =>
            widget is Image &&
            widget.image is AssetImage &&
            (widget.image as AssetImage).assetName ==
                'assets/images/backgroundlogin.png'),
        findsOneWidget);
    final panel = tester.getRect(find.byKey(const Key('login-methods-panel')));
    expect(panel.top, closeTo(277, 0.1));
    final email = tester.getRect(find.byKey(const Key('login-email-card')));
    expect(email.left, closeTo(384 - email.right, 0.01));
    expect(tester.takeException(), isNull);
  });

  testWidgets('Welcome opens login and Email opens its own form',
      (tester) async {
    final router = GoRouter(routes: [
      GoRoute(path: '/', builder: (_, __) => const OnboardingScreen()),
      GoRoute(path: '/login', builder: (_, __) => const LoginScreen()),
      GoRoute(
          path: '/login/email', builder: (_, __) => const EmailLoginScreen()),
      GoRoute(
          path: '/home',
          builder: (_, __) => const Scaffold(body: Text('Home destination'))),
    ]);
    addTearDown(router.dispose);
    await tester.pumpWidget(
        MaterialApp.router(theme: AppTheme.light(), routerConfig: router));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Bắt đầu'));
    await tester.pumpAndSettle();
    expect(find.byType(LoginScreen), findsOneWidget);
    await tester.ensureVisible(find.text('Đăng nhập bằng Email'));
    await tester.tap(find.text('Đăng nhập bằng Email'));
    await tester.pumpAndSettle();
    expect(find.byType(EmailLoginScreen), findsOneWidget);
    expect(find.text('Home destination'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  for (final size in [
    const Size(320, 568),
    const Size(360, 780),
    const Size(430, 932),
    const Size(852, 393)
  ]) {
    testWidgets(
        'Login methods and footer remain reachable at $size with large text',
        (tester) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(MaterialApp(
        theme: AppTheme.light(),
        home: MediaQuery(
          data: MediaQueryData(
              size: size,
              textScaler: const TextScaler.linear(1.5),
              padding: const EdgeInsets.only(top: 44, bottom: 34)),
          child: const LoginScreen(),
        ),
      ));
      await tester.pumpAndSettle();
      for (final label in [
        'Đăng nhập bằng Email',
        'Core.app',
        'Google',
        'GitHub'
      ]) {
        await tester.ensureVisible(find.text(label));
        await tester.pumpAndSettle();
        expect(find.text(label).hitTestable(), findsOneWidget);
      }
      await tester.ensureVisible(find.byKey(const Key('login-legal')));
      await tester.pumpAndSettle();
      expect(tester.getRect(find.byKey(const Key('login-legal'))).bottom,
          lessThanOrEqualTo(size.height - 34));
      expect(tester.takeException(), isNull);
    });
  }
}
