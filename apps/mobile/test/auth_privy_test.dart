import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/features/auth/data/auth_controller.dart';
import 'package:freelance_digital_mobile/features/auth/data/auth_session.dart';
import 'package:freelance_digital_mobile/features/auth/data/wallet_connector.dart';
import 'package:http/http.dart' as http;

import 'support/auth_fakes.dart';

/// A Gateway that answers every auth route; [mfa] makes logins ask for TOTP.
class Gateway {
  Gateway({this.mfa = false});
  bool mfa;
  final paths = <String>[];
  final bodies = <String, Map<String, dynamic>>{};
  String? failSync;

  Future<http.Response> call(http.Request r) async {
    final path = r.url.path.replaceFirst('/api/v1', '');
    paths.add(path);
    bodies[path] = r.body.isEmpty
        ? {}
        : jsonDecode(r.body) as Map<String, dynamic>;
    return switch (path) {
      '/auth/privy/exchange' || '/auth/wallet/verify' || '/auth/email/verify'
          when mfa =>
        apiResponse({'mfa_required': true, 'mfa_token': 'mfa-1'}),
      '/auth/privy/exchange' ||
      '/auth/wallet/verify' ||
      '/auth/email/verify' ||
      '/auth/mfa/verify' => apiResponse(sessionPayload()),
      '/auth/privy/sync' when failSync != null => apiResponse(
        {},
        status: 403,
        code: failSync,
      ),
      '/auth/privy/sync' => apiResponse({'linked_methods': []}),
      '/auth/refresh' => apiResponse(
        sessionPayload(token: 'refresh-two')..['access_token'] = 'access-two',
      ),
      '/auth/wallet/nonce' => apiResponse({'message': 'Sign in to Prova'}),
      _ => apiResponse({}),
    };
  }
}

(AuthController, Gateway, FakePrivy, FakeWallet) setup({
  bool mfa = false,
  bool hasWallet = true,
}) {
  final gateway = Gateway(mfa: mfa);
  final privy = FakePrivy(hasWallet: hasWallet);
  final wallet = FakeWallet();
  final auth = controllerFor(
    MemoryCredentials(),
    gateway.call,
    privy: privy,
    wallets: wallet,
  );
  return (auth, gateway, privy, wallet);
}

void main() {
  test('privy_email_exchanges_tokens_for_session', () async {
    final (auth, gateway, privy, _) = setup();
    expect(await auth.sendCode('vy@example.com'), isTrue);
    expect(await auth.verifyCode('vy@example.com', '123456'), isTrue);
    expect(privy.calls, [
      'send:vy@example.com',
      'login:vy@example.com:123456',
      'tokens',
      'wallet',
    ]);
    expect(gateway.bodies['/auth/privy/exchange'], {
      'access_token': 'privy-access',
      'identity_token': 'privy-id-1',
    });
    expect(gateway.paths, isNot(contains('/auth/email/start')));
    expect(auth.session?.accessToken, 'access-test');
  });

  test('privy_email_mfa_then_totp_code_completes', () async {
    final (auth, gateway, _, _) = setup(mfa: true);
    await auth.sendCode('vy@example.com');
    expect(await auth.verifyCode('vy@example.com', '123456'), isFalse);
    expect(auth.needsMfa, isTrue);
    expect(auth.session, isNull);
    gateway.mfa = false;
    expect(await auth.verifyCode('vy@example.com', '654321'), isTrue);
    expect(gateway.bodies['/auth/mfa/verify'], {
      'mfa_token': 'mfa-1',
      'code': '654321',
    });
    expect(auth.session, isNotNull);
  });

  test('google_login_exchanges_tokens', () async {
    final (auth, gateway, privy, _) = setup();
    expect(await auth.signInWithGoogle(), isTrue);
    expect(privy.calls.first, 'google');
    expect(gateway.paths, contains('/auth/privy/exchange'));
    expect(auth.session, isNotNull);
  });

  test('google_cancel_leaves_no_error', () async {
    final (auth, gateway, privy, _) = setup();
    privy.fail['google'] = AuthFailure.cancelled;
    expect(await auth.signInWithGoogle(), isFalse);
    expect(auth.error, isNull);
    expect(auth.session, isNull);
    expect(gateway.paths, isEmpty);
  });

  test('wallet_login_signs_backend_nonce', () async {
    final (auth, gateway, _, wallet) = setup();
    expect(await auth.signInWithWallet(WalletBrand.metamask), isTrue);
    expect(gateway.bodies['/auth/wallet/nonce'], {
      'address': wallet.address,
      'chainId': 43113,
    });
    expect(wallet.calls, ['connect:metamask', 'sign:${wallet.address}']);
    expect(gateway.bodies['/auth/wallet/verify'], {
      'message': 'Sign in to Prova',
      'signature': '0xsigned',
      'wallet_type': 'metamask',
    });
    expect(auth.session, isNotNull);
  });

  test('wallet_cancel_leaves_no_error', () async {
    final (auth, gateway, _, wallet) = setup();
    wallet.connectError = AuthFailure.cancelled;
    expect(await auth.signInWithWallet(WalletBrand.okx), isFalse);
    expect(auth.error, isNull);
    expect(gateway.paths, isEmpty);
  });

  test('wallet_mfa_then_totp_code_completes', () async {
    final (auth, gateway, _, _) = setup(mfa: true);
    expect(await auth.signInWithWallet(WalletBrand.core), isFalse);
    expect(auth.needsMfa, isTrue);
    gateway.mfa = false;
    expect(await auth.verifyCode('', '654321'), isTrue);
    expect(auth.session, isNotNull);
  });

  test('new_embedded_wallet_is_synced_then_refreshed', () async {
    final (auth, gateway, privy, _) = setup(hasWallet: false);
    expect(await auth.signInWithGoogle(), isTrue);
    expect(gateway.paths, [
      '/auth/privy/exchange',
      '/auth/privy/sync',
      '/auth/refresh',
    ]);
    // A fresh identity token, issued after the wallet was created.
    expect(gateway.bodies['/auth/privy/sync'], {
      'identity_token': 'privy-id-2',
    });
    expect(auth.session?.accessToken, 'access-two');
    expect(privy.calls.where((c) => c == 'wallet'), hasLength(1));
  });

  test('existing_embedded_wallet_needs_no_sync', () async {
    final (auth, gateway, _, _) = setup(hasWallet: true);
    await auth.signInWithGoogle();
    expect(gateway.paths, ['/auth/privy/exchange']);
  });

  test('embedded_sync_failure_keeps_session', () async {
    final (auth, gateway, _, _) = setup(hasWallet: false);
    gateway.failSync = 'PRIVY_IDENTITY_MISMATCH';
    expect(await auth.signInWithGoogle(), isTrue);
    expect(auth.session?.accessToken, 'access-test');
    expect(auth.error, isNull);
  });

  test('backend_otp_used_when_privy_not_configured', () async {
    final gateway = Gateway();
    final auth = controllerFor(MemoryCredentials(), gateway.call);
    await auth.sendCode('vy@example.com');
    await auth.verifyCode('vy@example.com', '123456');
    expect(gateway.paths, ['/auth/email/start', '/auth/email/verify']);
    expect(auth.session, isNotNull);
  });

  test('sign_out_ends_privy_and_wallet_sessions', () async {
    final (auth, _, privy, wallet) = setup();
    await auth.signInWithGoogle();
    await auth.signOut();
    expect(auth.session, isNull);
    expect(privy.calls.last, 'logout');
    expect(wallet.calls.last, 'disconnect');
  });
}
