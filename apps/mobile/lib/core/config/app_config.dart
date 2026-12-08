import 'package:flutter/foundation.dart';

/// Build-time settings passed with `--dart-define`. Empty means "not set".
class AppConfig {
  const AppConfig({
    required this.apiOrigin,
    required this.privyAppId,
    required this.privyClientId,
    required this.reownProjectId,
    this.storeBuild = false,
    this.androidSdk,
  });

  factory AppConfig.fromEnvironment() {
    const origin = String.fromEnvironment('PROVA_API_BASE_URL');
    return AppConfig(
      apiOrigin: origin.trim().isEmpty ? '' : validateOrigin(origin),
      privyAppId: const String.fromEnvironment('PRIVY_APP_ID'),
      privyClientId: const String.fromEnvironment('PRIVY_CLIENT_ID'),
      reownProjectId: const String.fromEnvironment('REOWN_PROJECT_ID'),
      storeBuild: storeBuildDefine,
      androidSdk: deviceSdk,
    );
  }

  /// Android API level, read once by `main()` before anything builds the
  /// auth controller; null off Android (tests, desktop).
  static int? deviceSdk;

  /// `PROVA_STORE_BUILD`, for code that runs before providers exist.
  static const storeBuildDefine = bool.fromEnvironment('PROVA_STORE_BUILD');

  /// Gateway origin without a trailing slash, e.g. `https://provaspace.app`.
  final String apiOrigin;
  final String privyAppId, privyClientId, reownProjectId;

  /// Google Play build (ADR-055): view and use only, no purchases, no crypto.
  final bool storeBuild;

  /// Android API level of this phone; null when not on Android.
  final int? androidSdk;

  bool get apiConfigured => apiOrigin.isNotEmpty;

  /// privy_flutter needs Android 9 (API 28) while the app installs from
  /// Android 7, so older phones sign in with email OTP through the Gateway
  /// and get no Google button. The Play build uses Privy too, but never
  /// creates the embedded wallet (ADR-055, AuthController._accept).
  bool get privyConfigured =>
      privyAppId.isNotEmpty &&
      privyClientId.isNotEmpty &&
      (androidSdk == null || androidSdk! >= privyMinSdk);

  static const privyMinSdk = 28;
  bool get walletsConfigured => reownProjectId.isNotEmpty;

  /// Deep-link scheme for the Privy OAuth return and the WalletConnect
  /// redirect; registered in the Privy dashboard and AndroidManifest.xml.
  static const oauthScheme = 'provaspace';

  static const _loopbackHosts = {'localhost', '127.0.0.1', '10.0.2.2'};

  /// Returns [raw] as a bare origin, or throws [ArgumentError].
  ///
  /// HTTPS only; plain HTTP is allowed for an emulator/loopback host when
  /// [allowInsecureLocal] (debug builds) so a local Gateway can be used.
  static String validateOrigin(
    String raw, {
    bool allowInsecureLocal = kDebugMode,
  }) {
    final value = raw.trim().replaceFirst(RegExp(r'/$'), '');
    final uri = Uri.tryParse(value);
    final secure = uri?.scheme == 'https';
    final localHttp =
        allowInsecureLocal &&
        uri?.scheme == 'http' &&
        _loopbackHosts.contains(uri?.host);
    if (uri == null ||
        !(secure || localHttp) ||
        uri.host.isEmpty ||
        uri.userInfo.isNotEmpty ||
        uri.path.isNotEmpty ||
        uri.hasQuery ||
        uri.hasFragment) {
      throw ArgumentError('PROVA_API_BASE_URL must be an HTTPS Gateway origin');
    }
    return value;
  }
}
