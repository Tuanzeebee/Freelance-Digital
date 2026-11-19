import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/market_repository.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/marketplace_preview.dart';
import 'package:freelance_digital_mobile/features/orders/data/orders_preview.dart';
import 'package:freelance_digital_mobile/features/orders/data/orders_store.dart';

import 'support/api_fakes.dart';

Map<String, Object?> _asset(String id, {String type = 'template_web'}) => {
  'id': id,
  'title': 'Template $id',
  'description': 'Mô tả',
  'category': 'web',
  'asset_type': type,
  'tags': ['React'],
  'license': 'commercial',
  'price_vnd': 890000,
  'file_count': 12,
  'size_bytes': 2048,
  'seller_id': 's1',
  'onchain_asset_id': '0xabc',
  'version': 2,
  'preview': {
    'tree': [
      {'path': 'src/App.tsx', 'size': 120},
    ],
    'readme': {'path': 'README.md', 'text': '# Hello'},
    'languages': {'TypeScript': 900},
  },
  'images': [
    {'id': 'im1', 'w': 800, 'h': 600},
  ],
};

Map<String, Object?> _order({
  String id = 'o1',
  String status = 'AWAITING_PAYMENT',
  String buyer = 'me',
}) => {
  'order_id': id,
  'order_code': 'FDA123',
  'status': status,
  'payment_rail': 'FIAT_QR',
  'asset_id': 'a1',
  'buyer_id': buyer,
  'seller_id': buyer == 'me' ? 's1' : 'me',
  'amount_vnd': 890000,
  'claim_window_days': 7,
  'payment_expires_at': '2026-11-13T10:15:00Z',
  'funded_at': null,
  'claim_window_ends_at': null,
  'completed_at': null,
  'created_at': '2026-11-13T10:00:00Z',
  'payment': {
    'provider': 'sepay',
    'qr_url': 'https://qr.sepay.vn/img?acc=1',
    'bank_bin': '970422',
    'account_no': '0801',
    'account_name': 'PROVA',
    'amount_vnd': 890000,
    'content': 'FDA123',
    'expires_at': '2026-11-13T10:15:00Z',
  },
};

final _cards = {
  'cards': [
    {'account_id': 's1', 'username': 'devstudio', 'display_name': 'DevStudio'},
  ],
};

void main() {
  test('search_maps_public_assets_with_images_preview_and_seller', () async {
    final (api, adapter) = client(
      (r) => switch (r.path) {
        '/assets/search' => json(
          200,
          ok({
            'hits': [_asset('a1')],
            'page': 1,
            'total_pages': 1,
            'total_hits': 1,
          }),
        ),
        '/profile-cards' => json(200, ok(_cards)),
        _ => json(404, failure('NOT_FOUND')),
      },
      FakeTokens('t'),
    );
    final hits = await ApiMarketRepository(
      api,
    ).search(const MarketFilter(query: ' react ', kind: AssetKind.templateWeb));
    expect(adapter.requests.first.queryParameters, {
      'q': 'react',
      'asset_type': 'template_web',
      'sort': 'relevance',
    });
    final a = hits.single;
    expect(a.kind, AssetKind.templateWeb);
    expect(a.license, AssetLicense.commercial);
    expect(a.seller, 'DevStudio');
    expect(a.onchain, isTrue);
    expect(a.imageUrls.single, endsWith('/api/v1/assets/a1/images/im1/lg'));
    expect(a.files.single.path, 'src/App.tsx');
    expect(a.readme, '# Hello');
    expect(a.fileCount, 12);
  });

  test('search_down_falls_back_to_browse', () async {
    final (api, adapter) = client(
      (r) => switch (r.path) {
        '/assets/search' => json(503, failure('SEARCH_UNAVAILABLE')),
        '/assets' => json(
          200,
          ok({
            'items': [_asset('a1'), _asset('a2', type: 'workflow')],
          }),
        ),
        _ => json(200, ok(_cards)),
      },
      FakeTokens('t'),
    );
    final hits = await ApiMarketRepository(
      api,
    ).search(const MarketFilter(query: 'a2'));
    expect(adapter.requests.map((r) => r.path), contains('/assets'));
    // Browse has no text filter: the app narrows what came back.
    expect(hits.map((a) => a.id), ['a2']);
  });

  test('orders_store_lists_creates_and_reads_cases', () async {
    final (api, adapter) = client(
      (r) => switch ((r.method, r.path)) {
        ('GET', '/orders/payment-methods') => json(
          200,
          ok({
            'methods': ['vietqr'],
            'sandbox': true,
          }),
        ),
        ('GET', '/me/orders') => json(
          200,
          ok({
            'items': [
              {'order': _order(), 'asset_title': 'Template a1'},
            ],
          }),
        ),
        ('GET', '/assets/a1') => json(200, ok(_asset('a1'))),
        ('GET', '/profile-cards') => json(200, ok(_cards)),
        ('POST', '/orders') => json(201, ok(_order(id: 'o2'))),
        ('POST', '/orders/o1/dispute') => json(
          200,
          ok(_order(status: 'DISPUTED')),
        ),
        ('GET', '/me/cases') => json(
          200,
          ok({
            'cases': [
              {'case_no': 'DSP-0001'},
            ],
          }),
        ),
        _ => json(404, failure('NOT_FOUND')),
      },
      FakeTokens('t'),
    );
    final store = ApiOrdersStore(api, accountId: 'me');
    await store.refresh(OrderRole.buyer);
    expect(store.sandbox, isTrue);
    final o = store.mine(OrderRole.buyer).single;
    expect(o.role, OrderRole.buyer);
    expect(o.counterpart, 'DevStudio');
    expect(o.asset.kind, AssetKind.templateWeb);
    expect(o.payment!.bank, 'MB Bank');
    expect(o.payment!.qrUrl, startsWith('https://qr.sepay.vn'));
    expect(store.openFor(o.asset), o);

    final created = await store.create(o.asset);
    expect(adapter.requests.firstWhere((r) => r.method == 'POST').data, {
      'asset_id': 'a1',
      'payment_method': 'vietqr',
    });
    expect(store.mine(OrderRole.buyer).first, created);

    await store.dispute(o, category: 'other', reason: 'Thiếu thư mục backend');
    expect(store.find('o1')!.status, OrderStatus.disputed);
    expect(store.find('o1')!.caseNo, 'DSP-0001');
  });

  test('order_status_maps_every_server_state', () {
    expect(orderStatusFromApi('CLAIM_WINDOW'), OrderStatus.claimWindow);
    expect(orderStatusFromApi('REFUND_PENDING'), OrderStatus.refundPending);
    expect(orderStatusFromApi('EXPIRED'), OrderStatus.expired);
  });
}
