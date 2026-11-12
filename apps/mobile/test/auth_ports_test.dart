import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/features/auth/data/auth_session.dart';
import 'package:freelance_digital_mobile/features/auth/data/privy_gateway.dart';
import 'package:freelance_digital_mobile/features/auth/data/wallet_connector.dart';

void main() {
  test('wallet_brand_api_values', () {
    // Same ids as apps/web/lib/wallets.ts SUPPORTED_WALLETS (wallet_type).
    expect(WalletBrand.values.map((b) => b.api), ['metamask', 'okx', 'core']);
    expect(WalletBrand.okx.label, 'OKX Wallet');
  });

  test('cancelled_failure_is_recognisable', () {
    expect(AuthFailure.cancelled.code, 'CANCELLED');
    expect(AuthFailure.cancelled.isCancelled, isTrue);
    expect(const AuthFailure('x').isCancelled, isFalse);
  });

  test('privy_cancel_messages_are_detected', () {
    expect(privyCancelled('User cancelled the login'), isTrue);
    expect(privyCancelled('OAuth flow was canceled by user'), isTrue);
    expect(privyCancelled('Network error'), isFalse);
  });

  test('unconfigured_ports_refuse_politely', () async {
    const privy = UnconfiguredPrivy();
    const wallets = UnconfiguredWallets();
    expect(privy.configured, isFalse);
    expect(wallets.configured, isFalse);
    await expectLater(privy.loginWithGoogle(), throwsA(isA<AuthFailure>()));
    await expectLater(
      wallets.connect(WalletBrand.metamask),
      throwsA(isA<AuthFailure>()),
    );
  });
}
