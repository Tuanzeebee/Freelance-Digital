import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

import 'quick_login_test.dart' show openQuick;
import 'package:freelance_digital_mobile/features/auth/data/wallet_connector.dart';

import 'support/auth_fakes.dart';

// Privy accounts come back with an empty email (ADR-010 §3.2).
http.Response _privy(http.Request _) => apiResponse(sessionPayload(email: ''));

void main() {
  test('an email sign-in keeps its address through refreshes', () async {
    final device = MemoryCredentials();
    final privy = FakePrivy(hasWallet: true);
    final auth = controllerFor(device, (r) async => _privy(r), privy: privy);
    await auth.verifyCode(' vy@example.com ', '123456');
    expect(auth.session!.account.email, 'vy@example.com');
    await auth.enableBiometrics();
    await auth.refresh();
    expect(auth.remembered!.email, 'vy@example.com');

    final next = controllerFor(device, (r) async => _privy(r), privy: privy);
    await next.initialize();
    expect(await next.quickSignIn(), isTrue);
    expect(next.remembered!.email, 'vy@example.com');
    expect(await next.sendCode(next.remembered!.email), isTrue);
    expect(privy.calls, contains('send:vy@example.com'));
  });

  testWidgets('a Google account continues with Google, not a code', (
    tester,
  ) async {
    final device = MemoryCredentials();
    final privy = FakePrivy(hasWallet: true);
    final first = controllerFor(device, (r) async => _privy(r), privy: privy);
    await first.signInWithGoogle();
    expect(first.session!.account.email, isEmpty);
    await first.enableBiometrics();

    final auth = controllerFor(device, (r) async => _privy(r), privy: privy);
    await auth.initialize();
    expect(auth.remembered!.method, 'google');
    await openQuick(tester, auth);
    expect(find.text('Gửi yêu cầu mã xác nhận'), findsNothing);
    expect(find.byKey(const Key('quick-login-otp')), findsNothing);
    expect(find.text('Đăng nhập'), findsNothing, reason: 'Google only');

    privy.calls.clear();
    final google = find.byKey(const Key('quick-login-google'));
    await tester.ensureVisible(google);
    await tester.pumpAndSettle();
    await tester.tap(google);
    await tester.pumpAndSettle();
    expect(privy.calls, contains('google'));
    expect(auth.session, isNotNull);
  });

  testWidgets('an account saved before the method was kept offers Google', (
    tester,
  ) async {
    final device = MemoryCredentials();
    final first = controllerFor(
      device,
      (r) async => _privy(r),
      privy: FakePrivy(hasWallet: true),
    );
    await first.signInWithGoogle();
    await first.enableBiometrics();
    final old = jsonDecode(device.accountJson!) as Map<String, dynamic>
      ..remove('method');
    device.accountJson = jsonEncode(old);

    final auth = controllerFor(device, (r) async => _privy(r));
    await auth.initialize();
    expect(auth.remembered!.method, isEmpty);
    await openQuick(tester, auth);
    expect(find.byKey(const Key('quick-login-google')), findsOneWidget);
  });

  testWidgets('a wallet account is not offered Google', (tester) async {
    final device = MemoryCredentials();
    final wallet = FakeWallet();
    final first = controllerFor(
      device,
      (r) async => r.url.path.endsWith('/nonce')
          ? apiResponse({'message': 'sign me'})
          : _privy(r),
      wallets: wallet,
    );
    await first.signInWithWallet(WalletBrand.values.first);
    expect(first.session, isNotNull, reason: '${first.error}');
    await first.enableBiometrics();

    final auth = controllerFor(device, (r) async => _privy(r));
    await auth.initialize();
    await openQuick(tester, auth);
    expect(find.byKey(const Key('quick-login-wallet')), findsOneWidget);
    expect(find.byKey(const Key('quick-login-google')), findsNothing);
  });
}
