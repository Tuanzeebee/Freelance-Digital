import 'package:privy_flutter/privy_flutter.dart';

import '../../../core/config/app_config.dart';
import 'auth_session.dart';
import '../../../core/config/app_prefs.dart';

typedef PrivyTokens = ({String accessToken, String identityToken});

/// What sign-in needs from Privy; [PrivySdkGateway] is the real one.
abstract interface class PrivyGateway {
  bool get configured;
  Future<void> sendEmailCode(String email);
  Future<void> loginWithEmailCode(String email, String code);
  Future<void> loginWithGoogle();

  /// Fresh tokens of the signed-in Privy user, for `/auth/privy/*`.
  Future<PrivyTokens> tokens();

  /// The user's embedded Ethereum wallet, created when missing.
  Future<({String address, bool created})> ensureEmbeddedWallet();
  Future<void> logout();
}

class UnconfiguredPrivy implements PrivyGateway {
  const UnconfiguredPrivy();

  static AuthFailure get _off => AuthFailure(
    tr(
      'Đăng nhập Privy chưa được cấu hình.',
      'Privy sign-in is not configured.',
    ),
  );

  @override
  bool get configured => false;
  @override
  Future<void> sendEmailCode(String email) async => throw _off;
  @override
  Future<void> loginWithEmailCode(String email, String code) async =>
      throw _off;
  @override
  Future<void> loginWithGoogle() async => throw _off;
  @override
  Future<PrivyTokens> tokens() async => throw _off;
  @override
  Future<({String address, bool created})> ensureEmbeddedWallet() async =>
      throw _off;
  @override
  Future<void> logout() async {}
}

/// ponytail: Privy reports a closed OAuth sheet only through its message;
/// switch to a typed error if the SDK adds one.
bool privyCancelled(String message) =>
    RegExp(r'cancel', caseSensitive: false).hasMatch(message);

/// Thin adapter over `privy_flutter`. Not unit-tested (it needs the native
/// SDK); the owner verifies it on a device (UAT).
class PrivySdkGateway implements PrivyGateway {
  PrivySdkGateway(AppConfig config)
    : _privy = Privy.init(
        config: PrivyConfig(
          appId: config.privyAppId,
          appClientId: config.privyClientId,
        ),
      );

  final Privy _privy;

  @override
  bool get configured => true;

  @override
  Future<void> sendEmailCode(String email) async {
    await _signOutStale();
    _unwrap(
      await _privy.email.sendCode(email.trim()),
      tr('Chưa gửi được mã.', 'Could not send the code.'),
    );
  }

  @override
  Future<void> loginWithEmailCode(String email, String code) async => _unwrap(
    await _privy.email.loginWithCode(code: code, email: email.trim()),
    tr(
      'Mã xác thực không đúng hoặc đã hết hạn.',
      'The code is wrong or has expired.',
    ),
  );

  @override
  Future<void> loginWithGoogle() async {
    await _signOutStale();
    _unwrap(
      await _privy.oAuth.login(
        provider: OAuthProvider.google,
        appUrlScheme: AppConfig.oauthScheme,
      ),
      tr('Chưa đăng nhập được bằng Google.', 'Could not sign in with Google.'),
    );
  }

  @override
  Future<PrivyTokens> tokens() async {
    final user = await _user();
    // refresh() also renews the identity token (linked wallets included).
    _unwrap(
      await user.refresh(),
      tr('Phiên Privy đã hết hạn.', 'The Privy session expired.'),
    );
    final access = _unwrap(
      await user.getAccessToken(),
      tr('Phiên Privy đã hết hạn.', 'The Privy session expired.'),
    );
    final identity = user.identityToken;
    if (identity == null || identity.isEmpty) {
      throw AuthFailure(
        tr(
          'Privy chưa bật identity token.',
          'Privy identity tokens are not turned on.',
        ),
      );
    }
    return (accessToken: access, identityToken: identity);
  }

  @override
  Future<({String address, bool created})> ensureEmbeddedWallet() async {
    final user = await _user();
    if (user.embeddedEthereumWallets.isNotEmpty) {
      return (
        address: user.embeddedEthereumWallets.first.address,
        created: false,
      );
    }
    final wallet = _unwrap(
      await user.createEthereumWallet(),
      tr('Chưa tạo được ví nhúng.', 'Could not create the embedded wallet.'),
    );
    return (address: wallet.address, created: true);
  }

  @override
  Future<void> logout() => _privy.logout();

  Future<PrivyUser> _user() async {
    final user = await _privy.getUser();
    if (user == null) {
      throw AuthFailure(
        tr('Phiên Privy đã hết hạn.', 'The Privy session expired.'),
      );
    }
    return user;
  }

  /// A Privy session left from another account must not be exchanged.
  Future<void> _signOutStale() async {
    if ((await _privy.getAuthState()).isAuthenticated) await _privy.logout();
  }

  T _unwrap<T>(Result<T> result, String fallback) => switch (result) {
    Success<T>(:final value) => value,
    Failure<T>(:final error) =>
      throw privyCancelled(error.message)
          ? AuthFailure.cancelled
          : AuthFailure(fallback),
  };
}
