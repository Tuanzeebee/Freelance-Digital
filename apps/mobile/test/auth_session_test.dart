import 'dart:convert';
import 'dart:async';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/features/auth/data/auth_api.dart';
import 'support/auth_fakes.dart';

void main() {
  test('Logout during refresh waits and revokes the new session', () async {
    final device = MemoryCredentials();
    final first = controllerFor(
      device,
      (_) async => apiResponse(sessionPayload()),
    );
    await first.verifyCode('vy@example.com', '123456');
    await first.enableBiometrics();
    final pending = Completer<void>();
    var revoked = false;
    final returning = controllerFor(device, (request) async {
      if (request.url.path.endsWith('/logout')) {
        revoked = true;
        expect(jsonDecode(request.body), {'refresh_token': 'refresh-two'});
        return apiResponse({});
      }
      await pending.future;
      return apiResponse(sessionPayload(token: 'refresh-two'));
    });
    await returning.initialize();
    final login = returning.quickSignIn();
    final logout = returning.signOut();
    pending.complete();
    await login;
    await logout;
    expect(revoked, isTrue);
    expect(returning.session, isNull);
    expect(device.refreshToken, isNull);
    expect(device.accountJson, isNull);
  });

  test(
    'Starting a new account challenge discards an older in-memory session',
    () async {
      final device = MemoryCredentials();
      var calls = 0;
      final auth = controllerFor(
        device,
        (_) async => ++calls == 1
            ? apiResponse(sessionPayload())
            : apiResponse({
                'mfa_required': true,
                'mfa_token': 'challenge-test',
              }),
      );
      await auth.verifyCode('vy@example.com', '123456');
      expect(auth.session, isNotNull);
      await auth.verifyCode('another@example.com', '654321');
      expect(auth.needsMfa, isTrue);
      expect(auth.session, isNull);
    },
  );

  test(
    'A different Gateway cannot restore the saved identity or refresh token',
    () async {
      final device = MemoryCredentials();
      final first = controllerFor(
        device,
        (_) async => apiResponse(sessionPayload()),
      );
      await first.verifyCode('vy@example.com', '123456');
      await first.enableBiometrics();
      final account = jsonDecode(device.accountJson!) as Map<String, dynamic>;
      account['endpoint'] = 'https://another.example';
      device.accountJson = jsonEncode(account);
      final returning = controllerFor(
        device,
        (_) async => throw StateError('Must not send'),
      );
      await returning.initialize();
      expect(returning.remembered, isNull);
      expect(device.refreshToken, isNull);
    },
  );

  test(
    'Duplicate quick-login requests cannot consume a refresh token twice',
    () async {
      final device = MemoryCredentials();
      final first = controllerFor(
        device,
        (_) async => apiResponse(sessionPayload()),
      );
      await first.verifyCode('vy@example.com', '123456');
      await first.enableBiometrics();
      final pending = Completer<void>();
      var requests = 0;
      final returning = controllerFor(device, (request) async {
        requests++;
        expect(request.followRedirects, isFalse);
        await pending.future;
        return apiResponse(sessionPayload(token: 'refresh-two'));
      });
      await returning.initialize();
      final firstTap = returning.quickSignIn();
      final secondTap = returning.quickSignIn();
      pending.complete();
      expect(await firstTap, isTrue);
      expect(await secondTap, isFalse);
      expect(requests, 1);
    },
  );

  test(
    'Unsupported devices keep OTP sign-in without storing quick credentials',
    () async {
      final device = MemoryCredentials()..supported = false;
      final auth = controllerFor(
        device,
        (_) async => apiResponse(sessionPayload()),
      );
      await auth.verifyCode('vy@example.com', '123456');
      expect(await auth.enableBiometrics(), isFalse);
      expect(auth.session, isNotNull);
      expect(device.accountJson, isNull);
      expect(device.refreshToken, isNull);
    },
  );

  test(
    'A refreshed session for a different account is rejected and forgotten',
    () async {
      final device = MemoryCredentials();
      final first = controllerFor(
        device,
        (_) async => apiResponse(sessionPayload()),
      );
      await first.verifyCode('vy@example.com', '123456');
      await first.enableBiometrics();
      final returning = controllerFor(
        device,
        (_) async => apiResponse(sessionPayload(id: 'other-account')),
      );
      await returning.initialize();
      expect(await returning.quickSignIn(), isFalse);
      expect(returning.session, isNull);
      expect(device.refreshToken, isNull);
    },
  );

  test(
    'First OTP login requires server tokens and explicit biometric opt-in',
    () async {
      final device = MemoryCredentials();
      final auth = controllerFor(device, (request) async {
        expect(request.url.path, '/api/v1/auth/email/verify');
        expect(request.headers['X-Client-Type'], 'mobile');
        expect(jsonDecode(request.body), {
          'email': 'vy@example.com',
          'otp': '123456',
        });
        return apiResponse(sessionPayload());
      });
      await auth.initialize();
      expect(auth.remembered, isNull);
      expect(await auth.verifyCode('vy@example.com', '123456'), isTrue);
      expect(auth.session?.account.displayName, 'Trọng Vỹ');
      expect(device.refreshToken, isNull);
      expect(await auth.enableBiometrics(), isTrue);
      expect(device.refreshToken, 'refresh-one');
      expect(device.accountJson, isNot(contains('access-test')));
      expect(device.accountJson, isNot(contains('refresh-one')));
    },
  );

  test(
    'Returning login unlocks first, rotates once, and persists the replacement',
    () async {
      final device = MemoryCredentials();
      final first = controllerFor(
        device,
        (_) async => apiResponse(sessionPayload()),
      );
      await first.verifyCode('vy@example.com', '123456');
      await first.enableBiometrics();
      var requests = 0;
      final returning = controllerFor(device, (request) async {
        requests++;
        expect(device.protectedReads, 1);
        expect(request.url.path, '/api/v1/auth/refresh');
        expect(jsonDecode(request.body), {'refresh_token': 'refresh-one'});
        return apiResponse(sessionPayload(token: 'refresh-two'));
      });
      await returning.initialize();
      expect(returning.remembered?.displayName, 'Trọng Vỹ');
      expect(returning.session, isNull);
      expect(device.protectedReads, 0);
      expect(await returning.quickSignIn(), isTrue);
      expect(requests, 1);
      expect(device.refreshToken, 'refresh-two');
    },
  );

  test(
    'Canceling biometrics never calls refresh or grants a session',
    () async {
      final device = MemoryCredentials();
      final first = controllerFor(
        device,
        (_) async => apiResponse(sessionPayload()),
      );
      await first.verifyCode('vy@example.com', '123456');
      await first.enableBiometrics();
      device.readError = PlatformException(code: 'UserCanceled');
      var requests = 0;
      final returning = controllerFor(device, (_) async {
        requests++;
        return apiResponse({});
      });
      await returning.initialize();
      expect(await returning.quickSignIn(), isFalse);
      expect(returning.session, isNull);
      expect(requests, 0);
      expect(device.refreshToken, 'refresh-one');
    },
  );

  test(
    'Expired or revoked refresh credentials cannot authenticate again',
    () async {
      for (final expireLocally in [true, false]) {
        final device = MemoryCredentials();
        final first = controllerFor(
          device,
          (_) async => apiResponse(sessionPayload()),
        );
        await first.verifyCode('vy@example.com', '123456');
        await first.enableBiometrics();
        if (expireLocally) {
          final account =
              jsonDecode(device.accountJson!) as Map<String, dynamic>;
          account['refresh_expires_at'] = '2020-01-01T00:00:00Z';
          device.accountJson = jsonEncode(account);
        }
        var requests = 0;
        final returning = controllerFor(device, (_) async {
          requests++;
          return apiResponse({}, status: 401, code: 'TOKEN_INVALID');
        });
        await returning.initialize();
        expect(await returning.quickSignIn(), isFalse);
        expect(requests, expireLocally ? 0 : 1);
        expect(returning.session, isNull);
        expect(device.refreshToken, isNull);
      }
    },
  );

  test('MFA challenge does not become a session until verified', () async {
    final device = MemoryCredentials();
    final auth = controllerFor(device, (request) async {
      if (request.url.path.endsWith('/email/verify')) {
        return apiResponse({
          'mfa_required': true,
          'mfa_token': 'challenge-test',
        });
      }
      expect(request.url.path, '/api/v1/auth/mfa/verify');
      expect(jsonDecode(request.body), {
        'mfa_token': 'challenge-test',
        'code': '654321',
      });
      return apiResponse(sessionPayload());
    });
    expect(await auth.verifyCode('vy@example.com', '123456'), isFalse);
    expect(auth.needsMfa, isTrue);
    expect(auth.session, isNull);
    expect(await auth.enableBiometrics(), isFalse);
    expect(await auth.verifyCode('vy@example.com', '654321'), isTrue);
    expect(auth.needsMfa, isFalse);
  });

  test('Failed rotation persistence clears consumed credentials', () async {
    final device = MemoryCredentials();
    final first = controllerFor(
      device,
      (_) async => apiResponse(sessionPayload()),
    );
    await first.verifyCode('vy@example.com', '123456');
    await first.enableBiometrics();
    device.writeError = PlatformException(code: 'UserCanceled');
    final returning = controllerFor(
      device,
      (_) async => apiResponse(sessionPayload(token: 'refresh-two')),
    );
    await returning.initialize();
    expect(await returning.quickSignIn(), isFalse);
    expect(returning.session, isNull);
    expect(device.refreshToken, isNull);
  });

  test(
    'Unknown server response never grants a session and HTTP is rejected',
    () async {
      final device = MemoryCredentials();
      final auth = controllerFor(
        device,
        (_) async => apiResponse({'account': {}}),
      );
      expect(await auth.verifyCode('vy@example.com', '123456'), isFalse);
      expect(auth.session, isNull);
      expect(
        () => AuthApi(baseUrl: 'http://gateway.example'),
        throwsArgumentError,
      );
    },
  );

  test('Logout revokes remotely and removes local quick login', () async {
    final device = MemoryCredentials();
    var logout = false;
    final auth = controllerFor(device, (request) async {
      if (request.url.path.endsWith('/logout')) {
        logout = true;
        expect(request.headers['Authorization'], 'Bearer access-test');
        expect(jsonDecode(request.body), {'refresh_token': 'refresh-one'});
        return apiResponse({});
      }
      return apiResponse(sessionPayload());
    });
    await auth.verifyCode('vy@example.com', '123456');
    await auth.enableBiometrics();
    await auth.signOut();
    expect(logout, isTrue);
    expect(auth.session, isNull);
    expect(auth.remembered, isNull);
    expect(device.accountJson, isNull);
    expect(device.refreshToken, isNull);
  });
}
