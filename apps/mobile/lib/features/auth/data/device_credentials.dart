import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:local_auth/local_auth.dart';

import 'auth_session.dart';

abstract interface class DeviceCredentials {
  Future<bool> canUseBiometrics();
  Future<String?> readAccount();
  Future<void> writeAccount(String value);
  Future<String?> unlockRefreshToken();
  Future<void> saveRefreshToken(String value);
  Future<void> clear();

  /// This phone has signed in once, so the onboarding intro is skipped.
  /// [clear] keeps it: sign-out must not bring the intro back.
  Future<bool> readIntroSeen();
  Future<void> markIntroSeen();
}

/// The OS protects the token itself; a successful UI callback cannot unlock it.
/// The first read or write in a run asks for the fingerprint through the
/// Keystore; the unlocked key then stays in memory, so rotating the token
/// after a quick sign-in asks nothing more (ADR-044). A later sign-in in the
/// same run asks for the fingerprint itself first.
class SecureDeviceCredentials implements DeviceCredentials {
  SecureDeviceCredentials({Future<bool> Function()? confirm})
    : _confirm = confirm;

  final _auth = LocalAuthentication();
  final Future<bool> Function()? _confirm;
  bool _unlocked = false;

  Future<bool> _askFingerprint() =>
      _confirm?.call() ??
      _auth.authenticate(
        localizedReason: 'Xác thực để đăng nhập nhanh Prova',
        biometricOnly: true,
      );
  static const _metadata = FlutterSecureStorage(
    aOptions: AndroidOptions(storageNamespace: 'prova_login_metadata'),
    iOptions: IOSOptions(
      accountName: 'prova_login_metadata',
      accessibility: KeychainAccessibility.unlocked_this_device,
    ),
  );
  static const _protected = FlutterSecureStorage(
    aOptions: AndroidOptions.biometric(
      storageNamespace: 'prova_login_biometric',
      enforceBiometrics: true,
      requireBiometricsPerOperation: false,
      biometricType: AndroidBiometricType.strongBiometricOnly,
      resetOnError: false,
      biometricPromptTitle: 'Đăng nhập nhanh Prova',
      biometricPromptSubtitle:
          'Xác thực để mở hoặc lưu phiên đăng nhập của bạn',
      biometricPromptNegativeButton: 'Dùng OTP',
    ),
    iOptions: IOSOptions(
      accountName: 'prova_login_biometric',
      accessibility: KeychainAccessibility.passcode,
      accessControlFlags: [AccessControlFlag.biometryCurrentSet],
    ),
  );

  @override
  Future<bool> canUseBiometrics() async {
    if (kIsWeb ||
        (defaultTargetPlatform != TargetPlatform.android &&
            defaultTargetPlatform != TargetPlatform.iOS)) {
      return false;
    }
    final types = await _auth.getAvailableBiometrics();
    return defaultTargetPlatform == TargetPlatform.android
        ? types.contains(BiometricType.strong)
        : types.contains(BiometricType.face) ||
              types.contains(BiometricType.fingerprint);
  }

  @override
  Future<String?> readAccount() => _metadata.read(key: 'account');
  @override
  Future<void> writeAccount(String value) =>
      _metadata.write(key: 'account', value: value);
  @override
  Future<String?> unlockRefreshToken() async {
    if (_unlocked && !await _askFingerprint()) {
      throw AuthFailure.cancelled;
    }
    final token = await _protected.read(key: 'refresh_token');
    _unlocked = true;
    return token;
  }

  @override
  Future<void> saveRefreshToken(String value) async {
    await _protected.write(key: 'refresh_token', value: value);
    _unlocked = true;
  }

  @override
  Future<void> clear() async {
    await _metadata.delete(key: 'account');
    await _protected.delete(key: 'refresh_token');
  }

  @override
  Future<bool> readIntroSeen() async =>
      await _metadata.read(key: 'intro_seen') == '1';
  @override
  Future<void> markIntroSeen() =>
      _metadata.write(key: 'intro_seen', value: '1');
}
