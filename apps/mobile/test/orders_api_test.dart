import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/features/orders/data/orders_preview.dart';
import 'package:freelance_digital_mobile/features/orders/data/orders_store.dart';

import 'support/api_fakes.dart';

Map<String, Object?> _order({
  String status = 'COMPLETED',
  Object? tier = 'commercial',
  Map<String, Object?>? postRelease,
}) => {
  'order_id': 'o1',
  'order_code': 'FDA1',
  'status': status,
  'payment_rail': 'FIAT_QR',
  'asset_id': 'a1',
  'buyer_id': 'me',
  'seller_id': 's1',
  'amount_vnd': 1000000,
  'created_at': '2026-11-01T00:00:00Z',
  'completed_at': '2026-11-10T00:00:00Z',
  'license_tier': tier,
  'project_name': 'Shop X',
  'post_release_claim_days': 14,
  'post_release_claims': true,
  'post_release': postRelease,
};

(ApiOrdersStore, FakeAdapter) _store(Map<String, Object?> order) {
  final (api, adapter) = client((r) {
    if (r.path.endsWith('/timeline')) return json(200, ok({'events': []}));
    if (r.path == '/me/cases') {
      return json(
        200,
        ok({
          'cases': [
            {'case_no': 'OLD-1', 'kind': 'order_dispute', 'status': 'CLOSED'},
            {'case_no': 'DSP-9', 'kind': 'post_release', 'status': 'IN_REVIEW'},
          ],
        }),
      );
    }
    if (r.path.startsWith('/orders')) return json(200, ok(order));
    return json(200, ok(<String, Object?>{}));
  }, FakeTokens('t'));
  return (ApiOrdersStore(api, accountId: 'me'), adapter);
}

void main() {
  const pr = {
    'available': true,
    'deadline': '2026-11-24T00:00:00Z',
    'claim_days': 14,
    'max_amount': '90000',
    'claim': {
      'status': 'UPHELD',
      'requested_amount': '50000',
      'approved_amount': '40000',
      'created_at': '2026-11-12T00:00:00Z',
    },
  };

  test('parses_license_and_post_release', () async {
    final (store, _) = _store(_order(postRelease: pr));
    final o = await store.load('o1');
    expect(o.licenseTier, 'commercial');
    expect(o.licenseLabel, 'Thương mại');
    expect(o.projectName, 'Shop X');
    expect(o.postReleaseClaimDays, 14);
    expect(o.postReleaseClaims, isTrue);
    expect(o.paymentRail, 'FIAT_QR');
    final p = o.postRelease!;
    expect(p.available, isTrue);
    expect(p.claimDays, 14);
    expect(p.maxAmountVnd, 90000);
    expect(p.claim!.status, 'UPHELD');
    expect(p.claim!.requestedVnd, 50000);
    expect(p.claim!.approvedVnd, 40000);
  });

  test('legacy_order_uses_the_asset_license', () async {
    final (store, _) = _store(_order(tier: null));
    final o = await store.load('o1');
    expect(o.licenseTier, isNull);
    expect(o.licenseLabel, 'Cá nhân');
    expect(o.postRelease, isNull);
  });

  test('claim_sends_requested_amount_as_integer_string', () async {
    final (store, adapter) = _store(_order());
    final o = await store.load('o1');
    await store.claim(
      o,
      category: 'not_working',
      reason: 'Không chạy được bước cài đặt',
      requestedVnd: 50000,
    );
    final r = adapter.requests.lastWhere((r) => r.path == '/orders/o1/claims');
    expect(r.data, {
      'category': 'not_working',
      'reason': 'Không chạy được bước cài đặt',
      'requested_amount': '50000',
    });
  });

  test('dispute_sends_category', () async {
    final (store, adapter) = _store(_order(status: 'CLAIM_WINDOW'));
    final o = await store.load('o1');
    await store.dispute(
      o,
      category: 'missing_files',
      reason: 'Thiếu thư mục backend',
    );
    final r = adapter.requests.lastWhere((r) => r.path == '/orders/o1/dispute');
    expect(r.data, {
      'category': 'missing_files',
      'reason': 'Thiếu thư mục backend',
    });
  });

  test('openCaseNo_finds_the_open_case_of_that_kind', () async {
    final (store, _) = _store(_order());
    final o = await store.load('o1');
    expect(await store.openCaseNo(o, 'post_release'), 'DSP-9');
    expect(await store.openCaseNo(o, 'order_dispute'), isNull);
  });

  test('preview_claim_opens_and_blocks_a_second_one', () async {
    final store = OrdersPreview(clock: () => DateTime(2026, 11, 18));
    final o = store.mine(OrderRole.buyer).first;
    await store.confirm(o);
    expect(o.postRelease!.available, isTrue);
    await store.claim(
      o,
      category: 'other',
      reason: 'Thiếu tài liệu cài đặt',
      requestedVnd: 1,
    );
    expect(o.postRelease!.available, isFalse);
    expect(o.postRelease!.claim!.status, 'OPEN');
  });
}
