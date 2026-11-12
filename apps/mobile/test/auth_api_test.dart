import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/features/auth/data/auth_api.dart';
import 'package:freelance_digital_mobile/features/auth/data/auth_session.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'support/auth_fakes.dart';

(AuthApi, List<http.Request>) apiReplying(http.Response Function() reply) {
  final seen = <http.Request>[];
  final api = AuthApi(
    baseUrl: 'https://gateway.example',
    client: MockClient((request) async {
      seen.add(request);
      return reply();
    }),
  );
  return (api, seen);
}

Map<String, dynamic> body(http.Request r) =>
    jsonDecode(r.body) as Map<String, dynamic>;

void main() {
  test('privy_exchange_posts_both_tokens', () async {
    final (api, seen) = apiReplying(() => apiResponse(sessionPayload()));
    final out = await api.privyExchange('privy-access', 'privy-identity');
    expect(out['access_token'], 'access-test');
    final r = seen.single;
    expect(r.url.path, '/api/v1/auth/privy/exchange');
    expect(body(r), {
      'access_token': 'privy-access',
      'identity_token': 'privy-identity',
    });
    expect(r.headers['X-Client-Type'], 'mobile');
  });

  test('wallet_nonce_returns_message', () async {
    final (api, seen) = apiReplying(
      () => apiResponse({'message': 'provaspace.app wants you to sign in'}),
    );
    final message = await api.walletNonce('0xAbC', 43113);
    expect(message, 'provaspace.app wants you to sign in');
    expect(seen.single.url.path, '/api/v1/auth/wallet/nonce');
    expect(body(seen.single), {'address': '0xAbC', 'chainId': 43113});
  });

  test('wallet_verify_sends_wallet_type', () async {
    final (api, seen) = apiReplying(() => apiResponse(sessionPayload()));
    await api.walletVerify('msg', '0xsig', 'metamask');
    expect(seen.single.url.path, '/api/v1/auth/wallet/verify');
    expect(body(seen.single), {
      'message': 'msg',
      'signature': '0xsig',
      'wallet_type': 'metamask',
    });
  });

  test('privy_sync_sends_bearer', () async {
    final (api, seen) = apiReplying(() => apiResponse({'linked_methods': []}));
    await api.privySync('privy-identity', 'prova-access');
    final r = seen.single;
    expect(r.url.path, '/api/v1/auth/privy/sync');
    expect(r.headers['Authorization'], 'Bearer prova-access');
    expect(body(r), {'identity_token': 'privy-identity'});
  });

  test('siwe_errors_have_vietnamese_copy', () async {
    Future<String> messageFor(String code) async {
      final (api, _) = apiReplying(
        () => apiResponse({}, status: 400, code: code),
      );
      try {
        await api.walletVerify('m', 's', 'okx');
      } on AuthFailure catch (e) {
        expect(e.code, code);
        return e.message;
      }
      fail('no AuthFailure for $code');
    }

    const invalid = 'Chữ ký ví không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.';
    for (final code in [
      'SIWE_BAD_SIGNATURE',
      'SIWE_NONCE_INVALID',
      'SIWE_EXPIRED',
      'SIWE_BAD_MESSAGE',
    ]) {
      expect(await messageFor(code), invalid, reason: code);
    }
    expect(
      await messageFor('SIWE_CHAIN_UNSUPPORTED'),
      'Ví đang ở mạng không được hỗ trợ.',
    );
    expect(
      await messageFor('PRIVY_IDENTITY_MISMATCH'),
      'Tài khoản Privy này thuộc người dùng khác.',
    );
  });
}
