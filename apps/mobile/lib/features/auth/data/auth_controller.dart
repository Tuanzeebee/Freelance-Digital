import 'dart:convert';
import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import '../../../core/network/session_tokens.dart';
import 'auth_api.dart';
import 'auth_session.dart';
import 'device_credentials.dart';

final mobileAuth = AuthController(
  api: AuthApi(baseUrl: const String.fromEnvironment('PROVA_API_BASE_URL')),
  device: SecureDeviceCredentials(),
);

class AuthController extends ChangeNotifier implements SessionTokens {
  AuthController({
    required this.api,
    required this.device,
    DateTime Function()? now,
  }) : _now = now ?? DateTime.now;
  final AuthApi api;
  final DeviceCredentials device;
  final DateTime Function() _now;
  Future<void>? _initialization;
  Completer<void>? _idle;
  bool _signingOut = false;
  SavedAccount? remembered;
  AuthSession? session;
  String? error;
  String? _mfaToken;
  bool busy = false;
  bool ready = false;
  bool biometricAvailable = false;
  bool quickLoginEnabled = false;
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
    await api.requestCode(email);
    _mfaToken = null;
    return true;
  });

  Future<bool> verifyCode(String email, String code) => _run(() async {
    session = null;
    final output = _mfaToken == null
        ? await api.verifyEmail(email, code)
        : await api.verifyMfa(_mfaToken!, code);
    if (output['mfa_required'] == true) {
      final challenge = output['mfa_token'];
      if (challenge is! String || challenge.isEmpty) {
        throw const FormatException('Missing MFA challenge');
      }
      _mfaToken = challenge;
      return false;
    }
    final verified = _parseSession(output);
    // Switching accounts or completing a fresh OTP login invalidates old quick credentials.
    if (remembered != null || quickLoginEnabled) await device.clear();
    remembered = null;
    quickLoginEnabled = false;
    session = verified;
    _mfaToken = null;
    return true;
  });

  Future<bool> enableBiometrics() => _run(() async {
    final verified = session;
    if (verified == null ||
        !verified.account.refreshExpiresAt.isAfter(_now())) {
      throw const AuthFailure(
        'Vui lòng đăng nhập bằng OTP trước khi bật vân tay.',
      );
    }
    if (!await device.canUseBiometrics()) {
      throw const AuthFailure(
        'Thiết bị chưa có sinh trắc học phù hợp. Hãy thiết lập vân tay trong cài đặt thiết bị.',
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
      throw const AuthFailure('Phiên đã hết hạn. Vui lòng đăng nhập bằng OTP.');
    }
    // Native biometric cancellation happens before any network request.
    final token = await device.unlockRefreshToken();
    if (token == null || token.isEmpty) {
      await _invalidateQuickLogin();
      throw const AuthFailure(
        'Phiên đã lưu không còn khả dụng. Vui lòng dùng OTP.',
      );
    }
    try {
      final renewed = _parseSession(await api.refresh(token));
      if (renewed.account.id != account.id) {
        throw const FormatException('Account mismatch');
      }
      // Never reuse the consumed token, including after an interrupted write.
      await device.saveRefreshToken(renewed.refreshToken);
      await device.writeAccount(jsonEncode(renewed.account.toJson()));
      remembered = renewed.account;
      session = renewed;
      return true;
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
    try {
      final renewed = _parseSession(await api.refresh(current.refreshToken));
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
        error = 'Không xóa được phiên trên thiết bị. Vui lòng thử lại.';
        notifyListeners();
        rethrow;
      }
      try {
        if (current != null) await api.logout(current);
      } on AuthFailure {
        // Local logout is final even if the server is unreachable.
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
      error = failure.message;
    } on PlatformException {
      error =
          'Chưa thể xác thực sinh trắc học. Bạn có thể thử lại hoặc dùng OTP.';
    } on Object {
      error = 'Không thể hoàn tất đăng nhập. Vui lòng dùng OTP hoặc thử lại.';
    } finally {
      busy = false;
      _idle?.complete();
      _idle = null;
      notifyListeners();
    }
    return false;
  }
}
