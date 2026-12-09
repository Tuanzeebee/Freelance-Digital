import 'dart:convert';
import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import '../../../core/config/app_config.dart';
import '../../../core/network/session_tokens.dart';
import 'auth_api.dart';
import 'auth_session.dart';
import 'device_credentials.dart';
import 'privy_gateway.dart';
import 'wallet_connector.dart';
import '../../../core/config/app_prefs.dart';

final mobileAuth = _mobileAuth(AppConfig.fromEnvironment());

AuthController _mobileAuth(AppConfig config) => AuthController(
  api: AuthApi(baseUrl: config.apiOrigin),
  device: SecureDeviceCredentials(),
  privy: config.privyConfigured ? PrivySdkGateway(config) : null,
  storeBuild: config.storeBuild,
);

class AuthController extends ChangeNotifier implements SessionTokens {
  AuthController({
    required this.api,
    required this.device,
    PrivyGateway? privy,
    WalletConnector? wallets,
    DateTime Function()? now,
    this.storeBuild = false,
  }) : privy = privy ?? const UnconfiguredPrivy(),
       wallets = wallets ?? const UnconfiguredWallets(),
       _now = now ?? DateTime.now;
  final AuthApi api;
  final DeviceCredentials device;

  /// Email OTP and Google go through Privy when configured (ADR-045);
  /// without it email falls back to the backend OTP (ADR-044).
  final PrivyGateway privy;
  final WalletConnector wallets;

  /// The Play build never creates an embedded wallet (ADR-055).
  final bool storeBuild;
  final DateTime Function() _now;
  Future<void>? _initialization;
  Completer<void>? _idle;
  bool _signingOut = false;
  SavedAccount? remembered;
  AuthSession? session;
  String? error;
  String? _mfaToken;
  String? _loginEmail; // the email an OTP sign-in used (Privy sends none)
  String _loginMethod = '';

  /// The pending login came from Privy (its embedded wallet follows).
  bool _viaPrivy = false;
  bool busy = false;
  bool ready = false;
  bool biometricAvailable = false;
  bool _termsRequired = false;

  /// The account has not accepted the current terms; the router holds it on
  /// the terms screen.
  bool get termsRequired => _termsRequired;
  set termsRequired(bool value) {
    if (_termsRequired == value) return;
    _termsRequired = value;
    notifyListeners();
  }

  bool quickLoginEnabled = false;

  /// This phone has signed in before: `/onboarding` opens login instead of
  /// the intro (the account's own onboarding is checked after sign-in).
  bool introSeen = false;
  bool get needsMfa => _mfaToken != null;

  Future<void> initialize() => _initialization ??= _initialize();
  Future<void> _initialize() async {
    if (api.configured) {
      try {
        final raw = await device.readAccount();
        if (raw != null) {
          final account = SavedAccount.fromJson(
            jsonDecode(raw) as Map<String, dynamic>,
          );
          if (account.endpoint == api.baseUrl &&
              account.refreshExpiresAt.isAfter(_now())) {
            remembered = account;
            quickLoginEnabled = true;
          } else {
            await device.clear();
          }
        }
        introSeen = await device.readIntroSeen();
        biometricAvailable = await device.canUseBiometrics();
      } on Object {
        // Missing, inaccessible or corrupt metadata never authenticates anyone.
        biometricAvailable = false;
      }
    }
    ready = true;
    notifyListeners();
  }

  void resetChallenge() {
    _mfaToken = null;
    error = null;
  }

  Future<bool> sendCode(String email) => _run(() async {
    if (privy.configured) {
      await privy.sendEmailCode(email);
    } else {
      await api.requestCode(email);
    }
    _mfaToken = null;
    return true;
  });

  /// Verifies an email OTP, or the TOTP code once a login asked for MFA.
  Future<bool> verifyCode(String email, String code) => _run(() async {
    session = null;
    if (_mfaToken != null) {
      return _accept(await api.verifyMfa(_mfaToken!, code));
    }
    _loginMethod = 'email';
    if (privy.configured) {
      await privy.loginWithEmailCode(email, code);
      _loginEmail = email.trim();
      return _exchangePrivy();
    }
    _viaPrivy = false;
    return _accept(await api.verifyEmail(email, code));
  });

  Future<bool> signInWithGoogle() => _run(() async {
    session = null;
    _mfaToken = null;
    _loginEmail = null; // a Google address may not be a Privy email login
    _loginMethod = 'google';
    await privy.loginWithGoogle();
    return _exchangePrivy();
  });

  /// SIWE: the backend writes the message, the external wallet signs it.
  Future<bool> signInWithWallet(WalletBrand brand) => _run(() async {
    session = null;
    _mfaToken = null;
    _viaPrivy = false;
    _loginEmail = null;
    _loginMethod = 'wallet';
    final address = await wallets.connect(brand);
    final message = await api.walletNonce(address, fujiChainId);
    final signature = await wallets.personalSign(message, address);
    return _accept(await api.walletVerify(message, signature, brand.api));
  });

  Future<bool> _exchangePrivy() async {
    final tokens = await privy.tokens();
    _viaPrivy = true;
    return _accept(
      await api.privyExchange(tokens.accessToken, tokens.identityToken),
    );
  }

  /// A login answer: a session, or an MFA challenge (returns false).
  Future<bool> _accept(Map<String, dynamic> output) async {
    if (output['mfa_required'] == true) {
      final challenge = output['mfa_token'];
      if (challenge is! String || challenge.isEmpty) {
        throw const FormatException('Missing MFA challenge');
      }
      _mfaToken = challenge;
      return false;
    }
    final verified = _parseSession(
      output,
    ).orEmail(_loginEmail, method: _loginMethod);
    // Switching accounts or completing a fresh OTP login invalidates old quick credentials.
    if (remembered != null || quickLoginEnabled) await device.clear();
    remembered = null;
    quickLoginEnabled = false;
    session = verified;
    _mfaToken = null;
    if (!introSeen) {
      introSeen = true;
      try {
        await device.markIntroSeen();
      } on Object {
        // Only the intro shows again next launch; the login stands.
      }
    }
    if (_viaPrivy && !storeBuild) await _linkEmbeddedWallet(verified);
    return true;
  }

  /// Web parity (useEmbeddedWallet): a wallet created now is missing from the
  /// identity token the exchange used, so sync a fresh one and re-issue the
  /// access token to carry it. Never fails the login.
  Future<void> _linkEmbeddedWallet(AuthSession current) async {
    try {
      final wallet = await privy.ensureEmbeddedWallet();
      if (!wallet.created) return;
      final tokens = await privy.tokens();
      await api.privySync(tokens.identityToken, current.accessToken);
      await _renew(current);
    } on Object {
      // The session stands without the wallet; the next login links it.
    }
  }

  Future<bool> enableBiometrics() => _run(() async {
    final verified = session;
    if (verified == null ||
        !verified.account.refreshExpiresAt.isAfter(_now())) {
      throw AuthFailure(
        tr(
          'Vui lòng đăng nhập bằng OTP trước khi bật vân tay.',
          'Sign in with a code before turning on fingerprint.',
        ),
      );
    }
    if (!await device.canUseBiometrics()) {
      throw AuthFailure(
        tr(
          'Thiết bị chưa có sinh trắc học phù hợp. Hãy thiết lập vân tay trong cài đặt thiết bị.',
          'This device has no suitable biometrics. Set up a fingerprint in the device settings.',
        ),
      );
    }
    try {
      await device.saveRefreshToken(verified.refreshToken);
      await device.writeAccount(jsonEncode(verified.account.toJson()));
    } on Object {
      await device.clear();
      rethrow;
    }
    remembered = verified.account;
    quickLoginEnabled = true;
    biometricAvailable = true;
    return true;
  });

  Future<bool> disableBiometrics() => _run(() async {
    await device.clear();
    remembered = null;
    quickLoginEnabled = false;
    return true;
  });

  Future<bool> quickSignIn() => _run(() async {
    final account = remembered;
    if (account == null || !quickLoginEnabled) return false;
    session = null;
    if (!account.refreshExpiresAt.isAfter(_now())) {
      await _invalidateQuickLogin();
      throw AuthFailure(
        tr(
          'Phiên đã hết hạn. Vui lòng đăng nhập bằng OTP.',
          'Your session expired. Please sign in with a code.',
        ),
      );
    }
    // Native biometric cancellation happens before any network request.
    final token = await device.unlockRefreshToken();
    if (token == null || token.isEmpty) {
      await _invalidateQuickLogin();
      throw AuthFailure(
        tr(
          'Phiên đã lưu không còn khả dụng. Vui lòng dùng OTP.',
          'The saved session is no longer available. Please use a code.',
        ),
      );
    }
    try {
      final renewed = _parseSession(await api.refresh(token)).orEmail(
        account.email.isEmpty ? null : account.email,
        method: account.method,
      );
      if (renewed.account.id != account.id) {
        throw const FormatException('Account mismatch');
      }
      // Never reuse the consumed token, including after an interrupted write.
      await device.saveRefreshToken(renewed.refreshToken);
      await device.writeAccount(jsonEncode(renewed.account.toJson()));
      remembered = renewed.account;
      session = renewed;
      return true;
    } on AuthFailure catch (failure) {
      // Offline: the saved login stays for the next try (and the next launch).
      if (!failure.isNetwork) await _invalidateQuickLogin();
      rethrow;
    } on Object {
      await _invalidateQuickLogin();
      rethrow;
    }
  });

  @override
  String? get accessToken => session?.accessToken;

  /// Rotates the session for [ApiClient] after a 401. With quick login on,
  /// the biometric copy of the refresh token is rotated too, or the next
  /// quick login would reuse a spent token. Returns null when it is over.
  @override
  Future<String?> refresh() async {
    await _idle?.future; // never race a login or a quick sign-in
    final current = session;
    if (current == null || _signingOut) return null;
    return _renew(current);
  }

  Future<String?> _renew(AuthSession current) async {
    try {
      final known = current.account.email;
      final renewed = _parseSession(
        await api.refresh(current.refreshToken),
      ).orEmail(known.isEmpty ? null : known, method: current.account.method);
      if (renewed.account.id != current.account.id) {
        throw const FormatException('Account mismatch');
      }
      // Signed out (or in again) meanwhile: do not resurrect this session.
      if (_signingOut || !identical(session, current)) return null;
      if (quickLoginEnabled) {
        await device.saveRefreshToken(renewed.refreshToken);
        await device.writeAccount(jsonEncode(renewed.account.toJson()));
        remembered = renewed.account;
      }
      session = renewed;
      return renewed.accessToken;
    } on AuthFailure catch (failure) {
      // Offline: keep the session; the next request refreshes again.
      if (failure.isNetwork) return null;
      if (identical(session, current)) session = null;
      // Only a rejected token makes the saved quick-login copy useless.
      if (failure.code == 'TOKEN_INVALID' || failure.code == 'TOKEN_REUSED') {
        await _invalidateQuickLogin();
      }
      return null;
    } on Object {
      if (identical(session, current)) session = null;
      return null;
    } finally {
      notifyListeners();
    }
  }

  Future<void> _invalidateQuickLogin() async {
    session = null;
    quickLoginEnabled = false;
    await device.clear();
  }

  AuthSession _parseSession(Map<String, dynamic> output) {
    final value = AuthSession.fromJson(output, api.baseUrl);
    if (!value.accessExpiresAt.isAfter(_now()) ||
        !value.account.refreshExpiresAt.isAfter(_now())) {
      throw const FormatException('Expired session');
    }
    return value;
  }

  Future<void> signOut() async {
    if (_signingOut) return;
    _signingOut = true;
    try {
      // Finish an in-flight refresh before revoking its replacement token.
      await _idle?.future;
      final current = session;
      session = null;
      remembered = null;
      quickLoginEnabled = false;
      _mfaToken = null;
      try {
        await device.clear();
      } on Object {
        error = tr(
          'Không xóa được phiên trên thiết bị. Vui lòng thử lại.',
          'Could not remove the session from this device. Please try again.',
        );
        notifyListeners();
        rethrow;
      }
      try {
        if (current != null) await api.logout(current);
      } on AuthFailure {
        // Local logout is final even if the server is unreachable.
      }
      // Third-party sessions end too, or the next login reuses them.
      for (final end in [privy.logout, wallets.disconnect]) {
        try {
          await end();
        } on Object {
          // Best effort: the Prova session is already gone.
        }
      }
    } finally {
      _signingOut = false;
      notifyListeners();
    }
  }

  Future<bool> _run(Future<bool> Function() action) async {
    if (busy || _signingOut) return false;
    busy = true;
    _idle = Completer<void>();
    error = null;
    notifyListeners();
    try {
      return await action();
    } on AuthFailure catch (failure) {
      error = failure.isCancelled ? null : failure.message;
    } on PlatformException {
      error = tr(
        'Chưa thể xác thực sinh trắc học. Bạn có thể thử lại hoặc dùng OTP.',
        'Biometric check failed. Try again or use a code.',
      );
    } on Object {
      error = tr(
        'Không thể hoàn tất đăng nhập. Vui lòng dùng OTP hoặc thử lại.',
        'Could not finish signing in. Use a code or try again.',
      );
    } finally {
      busy = false;
      _idle?.complete();
      _idle = null;
      notifyListeners();
    }
    return false;
  }
}
