import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/features/auth/data/me.dart';
import 'package:freelance_digital_mobile/features/auth/data/me_repository.dart';

import 'support/api_fakes.dart';

/// GET /me as user-service answers it (me_handler.go).
Map<String, Object?> meBody({
  String? displayName = 'Trọng Vỹ',
  String? username = 'vy',
  String? onboardedAt,
}) => {
  'account': {
    'id': 'acc-1',
    'username': username,
    'email': 'vy@example.com',
    'avatar_url': 'https://cdn.example/a.png',
    'display_name': displayName,
    'created_at': '2026-11-01T08:00:00Z',
    'onboarding_completed_at': onboardedAt,
  },
  'roles': [
    {'id': 1, 'code': 'FREELANCER', 'name': 'Freelancer'},
  ],
  'permissions': [],
  'wallets': [
    {
      'id': 'w-1',
      'account_id': 'acc-1',
      'wallet_address': '0xABCdef0000000000000000000000000000000001',
      'wallet_type': 'metamask',
      'chain_id': 43113,
      'is_primary': true,
      'created_at': '2026-11-02T09:00:00Z',
    },
  ],
};

(MeRepository, FakeAdapter) repo(Reply reply) {
  final (api, adapter) = client(reply, FakeTokens('t'));
  return (MeRepository(api), adapter);
}

void main() {
  test('me_parses_web_shape', () async {
    final (me, adapter) = repo((_) => json(200, ok(meBody())));
    final account = await me.fetch();
    expect(adapter.requests.single.path, '/me');
    expect(account.accountId, 'acc-1');
    expect(account.email, 'vy@example.com');
    expect(account.displayName, 'Trọng Vỹ');
    expect(account.username, 'vy');
    expect(account.avatarUrl, 'https://cdn.example/a.png');
    expect(account.roles, ['FREELANCER']);
    expect(account.createdAt, DateTime.utc(2026, 11, 1, 8));
    expect(account.onboardingCompletedAt, isNull);
    expect(account.wallets, [
      LinkedWallet(
        id: 'w-1',
        address: '0xabcdef0000000000000000000000000000000001',
        type: 'metamask',
        primary: true,
        linkedAt: DateTime.utc(2026, 11, 2, 9),
      ),
    ]);
  });

  test('me_display_name_falls_back_like_web', () {
    Me parse(String? display, String? user) =>
        Me.fromApi(meBody(displayName: display, username: user));
    expect(parse('', 'vy').displayName, 'vy');
    expect(parse(null, null).displayName, 'vy');
    expect(
      Me.fromApi(
        meBody(onboardedAt: '2026-11-03T00:00:00Z'),
      ).onboardingCompletedAt,
      DateTime.utc(2026, 11, 3),
    );
  });

  test('onboarding_put_sends_body', () async {
    final (me, adapter) = repo((_) => json(200, ok({'roles': []})));
    await me.completeOnboarding({
      'persona': 'FREELANCER',
      'domains': ['ai_ml'],
    });
    final r = adapter.requests.single;
    expect(r.method, 'PUT');
    expect(r.path, '/me/onboarding');
    expect(r.data, {
      'persona': 'FREELANCER',
      'domains': ['ai_ml'],
    });
  });

  test('onboarding_409_counts_as_done', () async {
    final (me, _) = repo((_) => json(409, failure('ONBOARDING_ALREADY_DONE')));
    await me.completeOnboarding({'persona': 'CLIENT'});
    final (bad, _) = repo((_) => json(400, failure('INVALID_DOMAIN')));
    await expectLater(
      bad.completeOnboarding({'persona': 'CLIENT'}),
      throwsA(isA<ApiException>()),
    );
  });

  test('wallet_link_calls_use_web_paths', () async {
    final (me, adapter) = repo(
      (r) => r.path == '/auth/wallets/nonce'
          ? json(200, ok({'message': 'link me'}))
          : json(200, ok({})),
    );
    expect(await me.walletLinkNonce('0xAb', 43113), 'link me');
    await me.linkWallet('link me', '0xsig', 'okx');
    await me.unlinkWallet('w/1');
    final seen = [for (final r in adapter.requests) '${r.method} ${r.path}'];
    expect(seen, [
      'POST /auth/wallets/nonce',
      'POST /auth/wallets',
      'DELETE /auth/wallets/w%2F1',
    ]);
    expect(adapter.requests[0].data, {'address': '0xAb', 'chainId': 43113});
    expect(adapter.requests[1].data, {
      'message': 'link me',
      'signature': '0xsig',
      'wallet_type': 'okx',
    });
    expect(jsonEncode(adapter.requests[1].data), isNot(contains('null')));
  });
}
