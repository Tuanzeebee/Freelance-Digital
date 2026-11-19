import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/features/profile/data/preview_profile_repository.dart';
import 'package:freelance_digital_mobile/features/profile/data/profile_models.dart';
import 'package:freelance_digital_mobile/features/profile/data/profile_repository.dart';

import 'support/api_fakes.dart';

/// GET /profiles/me as user-service answers it (entity.Profile).
Map<String, Object?> ownBody() => {
  'id': 'p-1',
  'username': 'vy',
  'display_name': 'Trọng Vỹ',
  'headline': 'Flutter dev',
  'bio': 'Xin chào',
  'country': 'VN',
  'location': 'Đà Nẵng',
  'timezone': 'Asia/Ho_Chi_Minh',
  'contact_email': 'vy@example.com',
  'github': 'vy-gh',
  'twitter': '',
  'telegram': 'vytg',
  'portfolio_url': 'https://vy.dev',
  'avatar_url': 'https://cdn.example/a.png',
  'languages': ['vi'],
  'kyc_status': 'approved',
  'visibility': 'public',
  'rating_avg': '4.80',
  'rating_count': 5,
  'created_at': '2026-10-01T00:00:00Z',
  'updated_at': '2026-11-01T00:00:00Z',
  'skills': [
    {
      'skill_id': 's-1',
      'name': 'Flutter',
      'category': 'mobile',
      'level': 'expert',
    },
  ],
};

(ProfileRepository, FakeAdapter) repo(Reply reply) {
  final (api, adapter) = client(reply, FakeTokens('t'));
  return (ApiProfileRepository(api), adapter);
}

void main() {
  test('my_profile_parses_server_shape', () async {
    final (r, adapter) = repo((_) => json(200, ok(ownBody())));
    final p = await r.me();
    expect(adapter.requests.single.path, '/profiles/me');
    expect(p.username, 'vy');
    expect(p.name, 'Trọng Vỹ');
    expect(p.headline, 'Flutter dev');
    expect(p.avatarUrl, 'https://cdn.example/a.png');
    expect(p.kycVerified, isTrue);
    expect(p.ratingAvg, 4.8);
    expect(p.ratingCount, 5);
    expect(p.twitter, isNull); // empty strings mean "not set"
    expect(p.skills.single.name, 'Flutter');
    expect(p.createdAt, DateTime.utc(2026, 10));
  });

  test('own_avatar_key_resolves_through_public_view', () async {
    // GET /profiles/me stores the avatar as a storage key, not a URL.
    final (r, adapter) = repo(
      (req) => req.path == '/profiles/me'
          ? json(200, ok({...ownBody(), 'avatar_url': 'avatars/p-1/v2'}))
          : json(
              200,
              ok({
                'username': 'vy',
                'avatar_urls': {
                  'md': 'https://cdn.example/avatars/p-1/v2/md.jpg',
                },
                'rating_avg': '0',
                'rating_count': 0,
                'skills': [],
              }),
            ),
    );
    final p = await r.me();
    expect(p.avatarUrl, 'https://cdn.example/avatars/p-1/v2/md.jpg');
    expect(
      [for (final q in adapter.requests) q.path],
      ['/profiles/me', '/profiles/vy'],
    );
  });

  test('public_profile_parses_avatar_urls_and_member_since', () async {
    final (r, adapter) = repo(
      (_) => json(
        200,
        ok({
          'username': 'linh',
          'avatar_urls': {'sm': 'https://cdn/s.png', 'md': 'https://cdn/m.png'},
          'rating_avg': '0.00',
          'rating_count': 0,
          'kyc_verified': true,
          'member_since': '2026-08-01T00:00:00Z',
          'languages': [],
          'skills': [],
        }),
      ),
    );
    final p = await r.public('linh');
    expect(adapter.requests.single.path, '/profiles/linh');
    expect(p.name, 'linh');
    expect(p.avatarUrl, 'https://cdn/m.png');
    expect(p.kycVerified, isTrue);
    expect(p.createdAt, DateTime.utc(2026, 8));
  });

  test('overview_parses_money_and_activity_cursor', () async {
    final (r, adapter) = repo(
      (_) => json(
        200,
        ok({
          'rating_average': '4.50',
          'review_count': 2,
          'completed_projects': 3,
          'nfts_owned': 4,
          'linked_wallets': 1,
          'totp_enabled': true,
          'reputation_score': 87,
          'reputation_method': 'v1',
          'reputation_history': [],
          'earnings': [
            {'currency': 'VND', 'amount': '1500000'},
          ],
          'unknown_earnings': 0,
          'activities': [
            {
              'id': 'a-1',
              'kind': 'nft_minted',
              'title': 'Mint NFT',
              'at': '2026-11-02T00:00:00Z',
              'tx_hash': '0xabc',
              'chain_id': 43113,
            },
          ],
          'next_cursor': 'c2',
        }),
      ),
    );
    final o = await r.overview(cursor: 'c1');
    expect(adapter.requests.single.path, '/profiles/me/overview');
    expect(adapter.requests.single.queryParameters, {'cursor': 'c1'});
    expect(o.completedProjects, 3);
    expect(o.reputationScore, 87);
    expect(o.earnings.single, const Money(currency: 'VND', amount: '1500000'));
    expect(o.activities.single.chainId, 43113);
    expect(o.nextCursor, 'c2');
  });

  test('portfolio_and_reviews_pages', () async {
    final (r, adapter) = repo(
      (req) => req.path.endsWith('/portfolio')
          ? json(
              200,
              ok({
                'items': [
                  {
                    'id': 'i-1',
                    'kind': 'nft_owned',
                    'title': 'Dashboard UI',
                    'token_id': '1024',
                    'thumbnail_url': 'https://cdn/t.png',
                  },
                ],
                'counts': {'nft_owned': 1, 'asset_sold': 0, 'asset_listed': 2},
              }),
            )
          : json(
              200,
              ok({
                'reviews': [
                  {
                    'id': 'r-1',
                    'rating': 5,
                    'comment': 'Tốt',
                    'role_of_reviewer': 'buyer',
                    'reviewer_display_name': 'An',
                    'created_at': '2026-11-03T00:00:00Z',
                  },
                ],
              }),
            ),
    );
    final page = await r.portfolio('vy', kind: PortfolioKind.nftOwned);
    expect(adapter.requests.first.queryParameters, {
      'kind': 'nft_owned',
      'limit': 20,
      'offset': 0,
    });
    expect(page.items.single.tokenId, '1024');
    expect(page.counts[PortfolioKind.assetListed], 2);
    final reviews = await r.reviews('vy', offset: 20);
    expect(adapter.requests.last.path, '/profiles/vy/reviews');
    expect(adapter.requests.last.queryParameters['offset'], 20);
    expect(reviews.single.reviewerName, 'An');
  });

  test('update_sends_only_changed_fields', () async {
    final (r, adapter) = repo((_) => json(200, ok(ownBody())));
    await r.update({'headline': 'Mới', 'twitter': ''});
    final req = adapter.requests.single;
    expect(req.method, 'PATCH');
    expect(req.path, '/profiles/me');
    expect(req.data, {'headline': 'Mới', 'twitter': ''});
  });

  test('avatar_upload_is_multipart_file', () async {
    final (r, adapter) = repo(
      (_) => json(
        200,
        ok({
          'avatar_urls': {'md': 'https://cdn/new.png'},
        }),
      ),
    );
    await r.uploadAvatar([1, 2, 3], 'me.jpg');
    final req = adapter.requests.single;
    expect(req.path, '/profiles/me/avatar');
    final form = req.data as FormData;
    expect(form.files.single.key, 'file');
    expect(form.files.single.value.filename, 'me.jpg');
  });

  test('skills_put_replaces_whole_set', () async {
    final (r, adapter) = repo((_) => json(200, ok({'skills': []})));
    await r.setSkills(const [
      ProfileSkill(skillId: 's-1', name: 'A'),
      ProfileSkill(skillId: 's-2', name: 'B'),
    ]);
    expect(adapter.requests.single.method, 'PUT');
    expect(adapter.requests.single.path, '/profiles/me/skills');
    expect(adapter.requests.single.data, {
      'skills': [
        {'skill_id': 's-1'},
        {'skill_id': 's-2'},
      ],
    });
  });

  test('catalog_and_eligibility_parse', () async {
    final (r, _) = repo(
      (req) => req.path == '/skills'
          ? json(
              200,
              ok([
                {
                  'id': 's-1',
                  'slug': 'flutter',
                  'name': 'Flutter',
                  'category': 'mobile',
                  'is_active': true,
                },
              ]),
            )
          : json(
              200,
              ok({
                'eligible': [
                  {
                    'escrow_id': 'e-1',
                    'buyer_id': 'me',
                    'seller_id': 'other',
                    'amount': '500000',
                    'currency': 'VND',
                    'completed_at': '2026-11-01T00:00:00Z',
                    'buyer_reviewed': false,
                    'seller_reviewed': true,
                    'review_deadline': '2026-12-01T00:00:00Z',
                  },
                ],
              }),
            ),
    );
    expect((await r.catalog()).single.name, 'Flutter');
    final e = (await r.eligibility()).single;
    expect(e.escrowId, 'e-1');
    expect(e.reviewedBy('me'), isFalse);
    expect(e.reviewedBy('other'), isTrue);
  });

  test('review_create_posts_escrow_rating_comment', () async {
    final (r, adapter) = repo((_) => json(201, ok({'id': 'r-9'})));
    await r.createReview('e-1', 4, 'Ổn');
    expect(adapter.requests.single.path, '/reviews');
    expect(
      jsonEncode(adapter.requests.single.data),
      jsonEncode({'escrow_id': 'e-1', 'rating': 4, 'comment': 'Ổn'}),
    );
  });

  test('profile_error_codes_have_vietnamese_copy', () {
    String copy(String code, [int status = 400]) =>
        ApiException.fromResponse(status, failure(code, 'english')).message;
    expect(copy('USERNAME_TAKEN', 409), 'Username đã có người dùng.');
    expect(copy('USERNAME_LOCKED', 409), 'Username chỉ được đổi một lần.');
    expect(copy('SKILL_LIMIT_EXCEEDED'), 'Tối đa 20 kỹ năng.');
    expect(copy('PROFILE_NOT_FOUND', 404), 'Không tìm thấy hồ sơ.');
    expect(copy('IMAGE_TOO_LARGE'), 'Ảnh tối đa 5 MB.');
    expect(
      copy('REVIEW_WINDOW_CLOSED', 409),
      'Đã hết hạn đánh giá đơn hàng này.',
    );
  });

  test('preview_repository_serves_sample_profile', () async {
    final r = PreviewProfileRepository();
    final me = await r.me();
    expect(me.username, 'minhnguyen');
    expect(me.skills, isNotEmpty);
    await r.update({'headline': 'Đổi tiêu đề'});
    expect((await r.me()).headline, 'Đổi tiêu đề');
    expect((await r.public('linhdao')).username, 'linhdao');
    final nfts = await r.portfolio('minhnguyen', kind: PortfolioKind.nftOwned);
    expect(nfts.items, isNotEmpty);
  });
}
