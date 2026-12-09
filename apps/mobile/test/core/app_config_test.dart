import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/app_config.dart';

void main() {
  group('AppConfig.storeBuild', () {
    test('defaults_to_false', () {
      const config = AppConfig(
        apiOrigin: '',
        privyAppId: '',
        privyClientId: '',
        reownProjectId: '',
      );
      expect(config.storeBuild, isFalse);
    });

    test('can_be_enabled', () {
      const config = AppConfig(
        apiOrigin: '',
        privyAppId: '',
        privyClientId: '',
        reownProjectId: '',
        storeBuild: true,
      );
      expect(config.storeBuild, isTrue);
    });
  });

  group('AppConfig.validateOrigin', () {
    test('accepts_https_origin', () {
      expect(
        AppConfig.validateOrigin('https://provaspace.app/'),
        'https://provaspace.app',
      );
      expect(
        AppConfig.validateOrigin('  https://provaspace.app  '),
        'https://provaspace.app',
      );
    });

    test('rejects_path_query_fragment_userinfo', () {
      for (final raw in [
        'https://a.app/api',
        'https://a.app?x=1',
        'https://a.app#f',
        'https://u:p@a.app',
        'ftp://a.app',
        'not a url',
      ]) {
        expect(
          () => AppConfig.validateOrigin(raw),
          throwsArgumentError,
          reason: raw,
        );
      }
    });

    test('rejects_http_when_insecure_not_allowed', () {
      expect(
        () => AppConfig.validateOrigin(
          'http://10.0.2.2:8080',
          allowInsecureLocal: false,
        ),
        throwsArgumentError,
      );
    });

    test('allows_http_loopback_in_debug', () {
      for (final raw in [
        'http://10.0.2.2:8080',
        'http://localhost:8080',
        'http://127.0.0.1:8080',
      ]) {
        expect(AppConfig.validateOrigin(raw, allowInsecureLocal: true), raw);
      }
      expect(
        () => AppConfig.validateOrigin(
          'http://192.168.1.5:8080',
          allowInsecureLocal: true,
        ),
        throwsArgumentError,
      );
    });
  });

  test('empty_origin_means_not_configured', () {
    const config = AppConfig(
      apiOrigin: '',
      privyAppId: '',
      privyClientId: '',
      reownProjectId: '',
    );
    expect(config.apiConfigured, isFalse);
    const configured = AppConfig(
      apiOrigin: 'https://provaspace.app',
      privyAppId: '',
      privyClientId: '',
      reownProjectId: '',
    );
    expect(configured.apiConfigured, isTrue);
  });

  test('oauth_scheme_is_fixed', () {
    expect(AppConfig.oauthScheme, 'provaspace');
  });

  test('privy_configured_needs_both_ids', () {
    AppConfig config(String app, String client) => AppConfig(
      apiOrigin: 'https://x.app',
      privyAppId: app,
      privyClientId: client,
      reownProjectId: '',
    );
    expect(config('app', 'client').privyConfigured, isTrue);
    expect(config('app', '').privyConfigured, isFalse);
    expect(config('', 'client').privyConfigured, isFalse);
  });

  AppConfig onAndroid(int? sdk, {bool store = true}) => AppConfig(
    apiOrigin: 'https://x.app',
    privyAppId: 'app',
    privyClientId: 'client',
    reownProjectId: '',
    storeBuild: store,
    androidSdk: sdk,
  );

  test('Play build uses Privy on Android 9+', () {
    expect(onAndroid(28).privyConfigured, isTrue);
    expect(onAndroid(36).privyConfigured, isTrue);
  });

  test('Android 8 signs in with email OTP only', () {
    expect(onAndroid(27).privyConfigured, isFalse);
    expect(onAndroid(24, store: false).privyConfigured, isFalse);
  });

  test('an unknown Android version (0) never starts Privy', () {
    expect(onAndroid(0).privyConfigured, isFalse);
  });

  test('off Android (tests, desktop) Privy follows the ids', () {
    expect(onAndroid(null).privyConfigured, isTrue);
  });

  test('wallets_configured_needs_reown_id', () {
    AppConfig config(String reown) => AppConfig(
      apiOrigin: 'https://x.app',
      privyAppId: '',
      privyClientId: '',
      reownProjectId: reown,
    );
    expect(config('p1').walletsConfigured, isTrue);
    expect(config('').walletsConfigured, isFalse);
  });
}
