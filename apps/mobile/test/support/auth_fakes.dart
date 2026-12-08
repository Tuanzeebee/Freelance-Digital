import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:freelance_digital_mobile/features/auth/data/auth_api.dart';
import 'package:freelance_digital_mobile/features/auth/data/auth_controller.dart';
import 'package:freelance_digital_mobile/features/auth/data/device_credentials.dart';
import 'package:freelance_digital_mobile/features/auth/data/privy_gateway.dart';
import 'package:freelance_digital_mobile/features/auth/data/wallet_connector.dart';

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

  bool introSeen = false;
  @override
  Future<bool> readIntroSeen() async => introSeen;
  @override
  Future<void> markIntroSeen() async => introSeen = true;
}

Map<String, dynamic> sessionPayload({
  String token = 'refresh-one',
  String id = 'account-one',
  String email = 'vy@example.com',
}) => {
  'account': {'id': id, 'email': email, 'display_name': 'Trọng Vỹ'},
  'access_token': 'access-test',
  'access_expires_at': '2030-01-01T00:15:00Z',
  'refresh_token': token,
  'refresh_expires_at': '2030-01-08T00:00:00Z',
};

http.Response apiResponse(
  Map<String, dynamic> data, {
  int status = 200,
  String? code,
}) => http.Response(
  jsonEncode({
    'success': status < 400,
    'data': data,
    'error': code == null ? null : {'code': code, 'message': 'ignored'},
    'meta': {'timestamp': '2026-11-11T00:00:00Z', 'request_id': 'test'},
  }),
  status,
  headers: {'content-type': 'application/json; charset=utf-8'},
);

AuthController controllerFor(
  MemoryCredentials device,
  Future<http.Response> Function(http.Request) handler, {
  PrivyGateway? privy,
  WalletConnector? wallets,
}) => AuthController(
  api: AuthApi(baseUrl: 'https://gateway.example', client: MockClient(handler)),
  device: device,
  privy: privy,
  wallets: wallets,
  now: () => DateTime.utc(2026, 11, 11),
);

/// Records calls; [fail] makes the named step throw.
class FakePrivy implements PrivyGateway {
  FakePrivy({this.walletAddress = '0xembedded', this.hasWallet = false});
  final calls = <String>[];
  final Map<String, Object> fail = {};
  String walletAddress;
  bool hasWallet;
  int tokenCalls = 0;

  void _step(String name) {
    calls.add(name);
    if (fail[name] case final Object error) throw error;
  }

  @override
  bool get configured => true;
  @override
  Future<void> sendEmailCode(String email) async => _step('send:$email');
  @override
  Future<void> loginWithEmailCode(String email, String code) async =>
      _step('login:$email:$code');
  @override
  Future<void> loginWithGoogle() async => _step('google');
  @override
  Future<PrivyTokens> tokens() async {
    _step('tokens');
    tokenCalls++;
    return (accessToken: 'privy-access', identityToken: 'privy-id-$tokenCalls');
  }

  @override
  Future<({String address, bool created})> ensureEmbeddedWallet() async {
    _step('wallet');
    final created = !hasWallet;
    hasWallet = true;
    return (address: walletAddress, created: created);
  }

  @override
  Future<void> logout() async => _step('logout');
}

class FakeWallet implements WalletConnector {
  FakeWallet({this.address = '0xAbC0000000000000000000000000000000000001'});
  final String address;
  final calls = <String>[];
  Object? connectError;

  @override
  bool get configured => true;
  @override
  Future<String> connect(WalletBrand brand) async {
    calls.add('connect:${brand.api}');
    if (connectError != null) throw connectError!;
    return address;
  }

  @override
  Future<String> personalSign(String message, String address) async {
    calls.add('sign:$address');
    return '0xsigned';
  }

  @override
  Future<void> disconnect() async => calls.add('disconnect');
}
