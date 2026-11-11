import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:local_auth/local_auth.dart';

abstract interface class DeviceCredentials {
  Future<bool> canUseBiometrics();
  Future<String?> readAccount();
  Future<void> writeAccount(String value);
  Future<String?> unlockRefreshToken();
  Future<void> saveRefreshToken(String value);
  Future<void> clear();
}

/// The OS protects the token itself; a successful UI callback cannot unlock it.
class SecureDeviceCredentials implements DeviceCredentials {
  final _auth = LocalAuthentication();
  static const _metadata = FlutterSecureStorage(
      aOptions: AndroidOptions(storageNamespace: 'prova_login_metadata'),
      iOptions: IOSOptions(
          accountName: 'prova_login_metadata',
          accessibility: KeychainAccessibility.unlocked_this_device));
  static const _protected = FlutterSecureStorage(
      aOptions: AndroidOptions.biometric(
          storageNamespace: 'prova_login_biometric',
          enforceBiometrics: true,
          requireBiometricsPerOperation: true,
          biometricType: AndroidBiometricType.strongBiometricOnly,
          resetOnError: false,
          biometricPromptTitle: 'Đăng nhập nhanh Prova',
          biometricPromptSubtitle:
              'Xác thực để mở hoặc lưu phiên đăng nhập của bạn',
          biometricPromptNegativeButton: 'Dùng OTP'),
      iOptions: IOSOptions(
          accountName: 'prova_login_biometric',
          accessibility: KeychainAccessibility.passcode,
          accessControlFlags: [AccessControlFlag.biometryCurrentSet]));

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
  Future<String?> unlockRefreshToken() => _protected.read(key: 'refresh_token');
  @override
  Future<void> saveRefreshToken(String value) =>
      _protected.write(key: 'refresh_token', value: value);
  @override
  Future<void> clear() async {
    await _metadata.delete(key: 'account');
    await _protected.delete(key: 'refresh_token');
  }
}
