import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

import 'quick_login_test.dart' show openQuick;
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

  testWidgets('without an email quick login offers no code to send', (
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
    await openQuick(tester, auth);
    expect(find.byKey(const Key('quick-login-no-email')), findsOneWidget);
    expect(find.text('Gửi yêu cầu mã xác nhận'), findsNothing);
    expect(find.byKey(const Key('quick-login-otp')), findsNothing);
  });
}
