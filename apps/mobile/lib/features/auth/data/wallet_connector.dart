import 'auth_session.dart';
import '../../../core/config/app_prefs.dart';

/// Avalanche Fuji: the only chain wallet sign-in supports (ADR-011, demo).
const fujiChainId = 43113;

/// External wallets offered for SIWE, as web `SUPPORTED_WALLETS`.
enum WalletBrand {
  metamask('MetaMask'),
  okx('OKX Wallet'),
  core('Core');

  const WalletBrand(this.label);
  final String label;

  /// `wallet_type` sent to the backend.
  String get api => name;
}

/// Connects an external wallet and asks it to sign.
abstract interface class WalletConnector {
  bool get configured;

  /// Opens the chosen wallet; returns the connected address.
  /// Throws [AuthFailure.cancelled] when the user backs out.
  Future<String> connect(WalletBrand brand);

  /// EIP-191 `personal_sign` of [message] by [address].
  Future<String> personalSign(String message, String address);

  Future<void> disconnect();
}

/// No connector yet: Reown AppKit needs flutter_secure_storage 10 while quick
/// login needs 11 (ADR-045, owner decision 12/11/2026).
class UnconfiguredWallets implements WalletConnector {
  const UnconfiguredWallets();

  static AuthFailure get _soon => AuthFailure(
    tr('Đăng nhập bằng ví sẽ sớm khả dụng.', 'Wallet sign-in is coming soon.'),
  );

  @override
  bool get configured => false;
  @override
  Future<String> connect(WalletBrand brand) async => throw _soon;
  @override
  Future<String> personalSign(String message, String address) async =>
      throw _soon;
  @override
  Future<void> disconnect() async {}
}
