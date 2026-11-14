import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:freelance_digital_mobile/app.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/auth/presentation/email_login_screen.dart';
import 'package:freelance_digital_mobile/features/auth/presentation/login_screen.dart';
import 'package:freelance_digital_mobile/features/auth/presentation/wallet_login_screen.dart';
import 'package:freelance_digital_mobile/features/auth/presentation/social_login_screen.dart';

Future<void> open(WidgetTester tester, String route) async {
  tester.view.physicalSize = const Size(384, 748);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  appRouter.go(route);
  await tester.pumpWidget(const ProvaApp());
  await tester.pumpAndSettle();
}

void main() {
  for (final (label, screen, path) in <(String, Type, String)>[
    ('Đăng nhập bằng Email', EmailLoginScreen, '/login/email'),
    ('Đăng nhập bằng Ví', WalletLoginScreen, '/login/wallet'),
    ('Core.app', WalletLoginScreen, '/login/wallet'),
    ('MetaMask', WalletLoginScreen, '/login/wallet'),
    ('OKX', WalletLoginScreen, '/login/wallet'),
  ]) {
    testWidgets(
      'Login choice $label opens $path and back returns to selector',
      (tester) async {
        await open(tester, RouteNames.login);
        await tester.ensureVisible(find.text(label));
        await tester.tap(find.text(label));
        await tester.pumpAndSettle();
        expect(find.byType(screen), findsOneWidget);
        if (label == 'MetaMask') {
          expect(
            tester
                .widget<WalletLoginScreen>(find.byType(WalletLoginScreen))
                .initialProvider,
            'metamask',
          );
        }
        appRouter.pop();
        await tester.pumpAndSettle();
        expect(find.text('Chọn cách đăng nhập'), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );
  }

  for (final provider in ['Google', 'GitHub']) {
    testWidgets('$provider responds directly on the login selector', (
      tester,
    ) async {
      await open(tester, RouteNames.login);
      final button = find.widgetWithText(OutlinedButton, provider);
      await tester.ensureVisible(button);
      await tester.tap(button);
      await tester.pumpAndSettle();
      expect(
        find.text('Đăng nhập với $provider sẽ sớm khả dụng.'),
        findsOneWidget,
      );
      expect(find.byType(LoginScreen), findsOneWidget);
      expect(find.byType(SocialLoginScreen), findsNothing);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets(
    'Email validates input and six digit OTP without creating a fake session',
    (tester) async {
      await open(tester, '/login/email');
      await tester.tap(find.text('Gửi mã OTP'));
      await tester.pumpAndSettle();
      expect(find.text('Vui lòng nhập email hợp lệ.'), findsOneWidget);
      await tester.enterText(
        find.byKey(const Key('auth-email')),
        'person@example.com',
      );
      await tester.tap(find.text('Gửi mã OTP'));
      await tester.pumpAndSettle();
      expect(
        find.text('Gửi mã OTP qua email sẽ sớm khả dụng.'),
        findsOneWidget,
      );
      await tester.pump(const Duration(seconds: 4));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Xác nhận'));
      await tester.tap(find.text('Xác nhận'));
      await tester.pumpAndSettle();
      expect(find.text('Vui lòng nhập đủ 6 số OTP.'), findsOneWidget);
      // Paste fills all six inputs; displayed sample digits are not actual codes.
      await tester.enterText(find.byKey(const Key('auth-otp-0')), '654321');
      await tester.pumpAndSettle();
      for (int i = 0; i < 6; i++) {
        expect(
          tester
              .widget<TextField>(find.byKey(Key('auth-otp-$i')))
              .controller!
              .text,
          '654321'[i],
        );
      }
      await tester.ensureVisible(find.text('Xác nhận'));
      await tester.tap(find.text('Xác nhận'));
      await tester.pumpAndSettle();
      expect(find.text('Xác thực OTP sẽ sớm khả dụng.'), findsOneWidget);
      expect(appRouter.routeInformationProvider.value.uri.path, '/login/email');
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'Wallet and social providers expose feedback without authenticating',
    (tester) async {
      await open(tester, '/login/wallet?provider=metamask');
      expect(find.text('Core.app'), findsOneWidget);
      expect(find.text('OKX Wallet'), findsOneWidget);
      await tester.tap(find.text('MetaMask'));
      await tester.pumpAndSettle();
      expect(find.text('Kết nối MetaMask sẽ sớm khả dụng.'), findsOneWidget);
      appRouter.go('/login/social');
      await tester.pumpAndSettle();
      await tester.tap(find.text('Đăng nhập với GitHub'));
      await tester.pumpAndSettle();
      expect(
        find.text('Đăng nhập với GitHub sẽ sớm khả dụng.'),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    },
  );

  for (final size in [const Size(320, 568), const Size(430, 932)]) {
    for (final screen in <Widget>[
      const EmailLoginScreen(),
      const WalletLoginScreen(),
      const SocialLoginScreen(),
    ]) {
      testWidgets(
        '${screen.runtimeType} stays usable at $size with keyboard and large text',
        (tester) async {
          tester.view.physicalSize = size;
          tester.view.devicePixelRatio = 1;
          addTearDown(tester.view.reset);
          await tester.pumpWidget(
            MaterialApp(
              theme: AppTheme.light(),
              home: MediaQuery(
                data: MediaQueryData(
                  size: size,
                  textScaler: const TextScaler.linear(1.5),
                  padding: const EdgeInsets.only(top: 44, bottom: 34),
                  viewInsets: const EdgeInsets.only(bottom: 240),
                ),
                child: screen,
              ),
            ),
          );
          await tester.pumpAndSettle();
          final action = screen is EmailLoginScreen
              ? find.text('Xác nhận')
              : screen is WalletLoginScreen
              ? find.text('OKX Wallet')
              : find.text('Đăng nhập với GitHub');
          await tester.ensureVisible(action);
          await tester.pumpAndSettle();
          expect(action.hitTestable(), findsOneWidget);
          expect(tester.takeException(), isNull);
        },
      );
    }
  }
}
