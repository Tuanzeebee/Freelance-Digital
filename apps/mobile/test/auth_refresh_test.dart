import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/app_config.dart';
import 'package:freelance_digital_mobile/core/network/session_tokens.dart';
import 'package:freelance_digital_mobile/core/providers/core_providers.dart';

import 'support/auth_fakes.dart';

Map<String, dynamic> rotated({String id = 'account-one'}) =>
    sessionPayload(token: 'refresh-two', id: id)
      ..['access_token'] = 'access-two';

void main() {
  test('refresh_returns_new_access_token', () async {
    var calls = 0;
    final auth = controllerFor(MemoryCredentials(), (request) async {
      if (request.url.path.endsWith('/refresh')) {
        calls++;
        return apiResponse(rotated());
      }
      return apiResponse(sessionPayload());
    });
    await auth.verifyCode('vy@example.com', '123456');
    final SessionTokens tokens = auth;
    expect(tokens.accessToken, 'access-test');
    expect(await tokens.refresh(), 'access-two');
    expect(tokens.accessToken, 'access-two');
    expect(auth.session!.refreshToken, 'refresh-two');
    expect(calls, 1);
  });

  test('refresh_without_session_returns_null', () async {
    final auth = controllerFor(
      MemoryCredentials(),
      (_) async => apiResponse(rotated()),
    );
    expect(await auth.refresh(), isNull);
  });

  test('refresh_rotates_device_token_when_quick_login_enabled', () async {
    final device = MemoryCredentials();
    final auth = controllerFor(device, (request) async {
      return apiResponse(
        request.url.path.endsWith('/refresh') ? rotated() : sessionPayload(),
      );
    });
    await auth.verifyCode('vy@example.com', '123456');
    await auth.enableBiometrics();
    expect(device.refreshToken, 'refresh-one');
    await auth.refresh();
    expect(device.refreshToken, 'refresh-two');
    expect(auth.quickLoginEnabled, isTrue);
  });

  test('refresh_does_not_touch_device_when_quick_login_disabled', () async {
    final device = MemoryCredentials();
    final auth = controllerFor(device, (request) async {
      return apiResponse(
        request.url.path.endsWith('/refresh') ? rotated() : sessionPayload(),
      );
    });
    await auth.verifyCode('vy@example.com', '123456');
    await auth.refresh();
    expect(device.refreshToken, isNull);
    expect(device.accountJson, isNull);
  });

  test('refresh_failure_clears_session', () async {
    final device = MemoryCredentials();
    final auth = controllerFor(device, (request) async {
      if (request.url.path.endsWith('/refresh')) {
        return apiResponse({}, status: 401, code: 'TOKEN_REUSED');
      }
      return apiResponse(sessionPayload());
    });
    await auth.verifyCode('vy@example.com', '123456');
    await auth.enableBiometrics();
    expect(await auth.refresh(), isNull);
    expect(auth.session, isNull);
    expect(device.refreshToken, isNull);
    expect(auth.quickLoginEnabled, isFalse);
  });

  test('refresh_network_failure_keeps_quick_login', () async {
    final device = MemoryCredentials();
    final auth = controllerFor(device, (request) async {
      if (request.url.path.endsWith('/refresh')) {
        return apiResponse({}, status: 503, code: 'UNAVAILABLE');
      }
      return apiResponse(sessionPayload());
    });
    await auth.verifyCode('vy@example.com', '123456');
    await auth.enableBiometrics();
    expect(await auth.refresh(), isNull);
    expect(auth.session, isNull);
    expect(device.refreshToken, 'refresh-one');
    expect(auth.quickLoginEnabled, isTrue);
  });

  test('refresh_account_mismatch_is_rejected', () async {
    final auth = controllerFor(MemoryCredentials(), (request) async {
      return apiResponse(
        request.url.path.endsWith('/refresh')
            ? rotated(id: 'someone-else')
            : sessionPayload(),
      );
    });
    await auth.verifyCode('vy@example.com', '123456');
    expect(await auth.refresh(), isNull);
    expect(auth.session, isNull);
  });

  test('api_client_provider_uses_config_origin', () {
    final container = ProviderContainer(
      overrides: [
        appConfigProvider.overrideWithValue(
          const AppConfig(
            apiOrigin: 'https://x.app',
            privyAppId: '',
            privyClientId: '',
            reownProjectId: '',
          ),
        ),
      ],
    );
    addTearDown(container.dispose);
    final api = container.read(apiClientProvider);
    expect(api.tokens, same(container.read(authControllerProvider)));
  });
}
