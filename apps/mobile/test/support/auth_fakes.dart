import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:freelance_digital_mobile/features/auth/data/auth_api.dart';
import 'package:freelance_digital_mobile/features/auth/data/auth_controller.dart';
import 'package:freelance_digital_mobile/features/auth/data/device_credentials.dart';

class MemoryCredentials implements DeviceCredentials {
  bool supported = true;
  String? accountJson;
  String? refreshToken;
  Object? readError;
  Object? writeError;
  int protectedReads = 0;

  @override
  Future<bool> canUseBiometrics() async => supported;
  @override
  Future<String?> readAccount() async => accountJson;
  @override
  Future<void> writeAccount(String value) async => accountJson = value;
  @override
  Future<String?> unlockRefreshToken() async {
    protectedReads++;
    if (readError != null) throw readError!;
    return refreshToken;
  }

  @override
  Future<void> saveRefreshToken(String value) async {
    if (writeError != null) throw writeError!;
    refreshToken = value;
  }

  @override
  Future<void> clear() async {
    accountJson = null;
    refreshToken = null;
  }
}

Map<String, dynamic> sessionPayload(
        {String token = 'refresh-one', String id = 'account-one'}) =>
    {
      'account': {
        'id': id,
        'email': 'vy@example.com',
        'display_name': 'Trọng Vỹ'
      },
      'access_token': 'access-test',
      'access_expires_at': '2030-01-01T00:15:00Z',
      'refresh_token': token,
      'refresh_expires_at': '2030-01-08T00:00:00Z',
    };

http.Response apiResponse(Map<String, dynamic> data,
        {int status = 200, String? code}) =>
    http.Response(
        jsonEncode({
          'success': status < 400,
          'data': data,
          'error': code == null ? null : {'code': code, 'message': 'ignored'},
          'meta': {'timestamp': '2026-11-11T00:00:00Z', 'request_id': 'test'}
        }),
        status,
        headers: {'content-type': 'application/json; charset=utf-8'});

AuthController controllerFor(MemoryCredentials device,
        Future<http.Response> Function(http.Request) handler) =>
    AuthController(
        api: AuthApi(
            baseUrl: 'https://gateway.example', client: MockClient(handler)),
        device: device,
        now: () => DateTime.utc(2026, 11, 11));
