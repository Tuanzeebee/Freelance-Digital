import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/app_config.dart';

void main() {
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
}
