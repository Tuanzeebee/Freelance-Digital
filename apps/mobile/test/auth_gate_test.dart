import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/providers/core_providers.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/auth/data/auth_api.dart';
import 'package:freelance_digital_mobile/features/auth/data/auth_controller.dart';
import 'package:freelance_digital_mobile/features/auth/data/privy_gateway.dart';
import 'package:freelance_digital_mobile/features/auth/data/wallet_connector.dart';
import 'package:freelance_digital_mobile/features/auth/providers/me_provider.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;

import 'support/auth_fakes.dart';
import 'support/me_fakes.dart';

/// Every auth route answers with a session; [mfa] asks for TOTP first.
Future<http.Response> Function(http.Request) gateway({bool mfa = false}) =>
    (r) async {
      final path = r.url.path.replaceFirst('/api/v1', '');
      final body = r.body.isEmpty ? const {} : jsonDecode(r.body) as Map;
      if (mfa && body['code'] == null && path != '/auth/wallet/nonce') {
        return apiResponse({'mfa_required': true, 'mfa_token': 'mfa-1'});
      }
      return apiResponse(
        path == '/auth/wallet/nonce'
            ? {'message': 'Sign in to Prova'}
            : sessionPayload(),
      );
    };

AuthController configured({
  bool mfa = false,
  PrivyGateway? privy,
  WalletConnector? wallets,
}) => controllerFor(
  MemoryCredentials()..supported = false,
  gateway(mfa: mfa),
  privy: privy,
  wallets: wallets,
);

AuthController demo() => AuthController(
  api: AuthApi(baseUrl: ''),
  device: MemoryCredentials(),
);

Future<GoRouter> open(
  WidgetTester tester,
  AuthController auth,
  String path,
) async {
  tester.view.physicalSize = const Size(393, 852);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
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

String where(GoRouter router) =>
    router.routerDelegate.currentConfiguration.uri.path;

Future<void> tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('configured_signed_out_redirects_to_login', (tester) async {
    final router = await open(tester, configured(), RouteNames.marketplace);
    expect(where(router), RouteNames.login);
  });

  testWidgets('signed_in_login_redirects_home', (tester) async {
    final auth = configured();
    await auth.verifyCode('vy@example.com', '123456');
    final router = await open(tester, auth, RouteNames.loginWallet);
    expect(where(router), RouteNames.home);
  });

  testWidgets('session_end_returns_to_login', (tester) async {
    final auth = configured();
    await auth.verifyCode('vy@example.com', '123456');
    final router = await open(tester, auth, RouteNames.marketplace);
    expect(where(router), RouteNames.marketplace);
    await auth.signOut();
    await tester.pumpAndSettle();
    expect(where(router), RouteNames.login);
  });

  testWidgets('demo_mode_is_not_gated_and_shows_preview_button', (
    tester,
  ) async {
    final auth = demo();
    final router = await open(tester, auth, RouteNames.marketplace);
    expect(where(router), RouteNames.marketplace);
    router.go(RouteNames.loginMethods);
    await tester.pumpAndSettle();
    expect(find.text('Xem trước Prova'), findsOneWidget);
  });

  testWidgets('configured_hides_preview_button', (tester) async {
    await open(tester, configured(), RouteNames.loginMethods);
    expect(find.text('Đăng nhập bằng Email'), findsOneWidget);
    expect(find.text('Xem trước Prova'), findsNothing);
  });

  testWidgets('google_button_signs_in_and_goes_home', (tester) async {
    final privy = FakePrivy(hasWallet: true);
    final auth = configured(privy: privy);
    final router = await open(tester, auth, RouteNames.loginMethods);
    await tap(tester, find.text('Google'));
    expect(privy.calls.first, 'google');
    expect(auth.session, isNotNull);
    expect(where(router), RouteNames.home);
  });

  testWidgets('Google button is hidden when the phone cannot run Privy', (
    tester,
  ) async {
    await open(tester, configured(), RouteNames.loginMethods);
    expect(find.text('Google'), findsNothing);
    expect(find.text('Đăng nhập bằng Email'), findsOneWidget);
  });

  testWidgets('social login opens the login methods without Privy', (
    tester,
  ) async {
    final router = await open(tester, configured(), RouteNames.loginSocial);
    expect(where(router), RouteNames.login);
  });

  testWidgets('google_on_social_screen_signs_in', (tester) async {
    final auth = configured(privy: FakePrivy(hasWallet: true));
    final router = await open(tester, auth, RouteNames.loginSocial);
    await tap(tester, find.textContaining('Google'));
    expect(where(router), RouteNames.home);
  });

  testWidgets('wallet_button_signs_in_and_goes_home', (tester) async {
    final wallet = FakeWallet();
    final auth = configured(wallets: wallet);
    final router = await open(tester, auth, RouteNames.loginWallet);
    await tap(tester, find.text('MetaMask'));
    expect(wallet.calls, ['connect:metamask', 'sign:${wallet.address}']);
    expect(where(router), RouteNames.home);
  });

  testWidgets('wallet_buttons_explain_when_not_configured', (tester) async {
    final router = await open(tester, configured(), RouteNames.loginWallet);
    await tap(tester, find.text('MetaMask'));
    expect(find.text('Kết nối MetaMask sẽ sớm khả dụng.'), findsOneWidget);
    expect(where(router), RouteNames.loginWallet);
  });

  testWidgets('google_mfa_asks_for_authenticator_code', (tester) async {
    final auth = configured(mfa: true, privy: FakePrivy(hasWallet: true));
    final router = await open(tester, auth, RouteNames.loginMethods);
    await tap(tester, find.text('Google'));
    expect(find.text('Xác thực hai bước'), findsOneWidget);
    expect(find.byKey(const Key('auth-email')), findsNothing);
    for (var i = 0; i < 6; i++) {
      await tester.enterText(find.byKey(Key('auth-otp-$i')), '${i + 1}');
    }
    await tap(tester, find.text('Xác nhận'));
    expect(auth.session, isNotNull);
    expect(where(router), RouteNames.home);
  });
}
