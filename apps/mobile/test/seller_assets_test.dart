import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/seller_repository.dart';

import 'support/api_fakes.dart';

Map<String, Object?> _asset({String sale = 'PAUSED'}) => {
  'id': 'a1',
  'title': 'Template',
  'status': 'REGISTERED',
  'sale_status': sale,
  'price_vnd': 500000,
  'updated_at': '2026-11-13T10:00:00.123456Z',
};

Future<void> _open(WidgetTester tester, String path) async {
  final router = createAppRouter(initialLocation: path);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(child: MaterialApp.router(routerConfig: router)),
  );
  await tester.pumpAndSettle();
}

void main() {
  test('price update sends If-Match from updated_at microseconds', () async {
    final (api, adapter) = client(
      (r) => json(
        200,
        ok(
          r.method == 'GET'
              ? {
                  'items': [_asset()],
                }
              : _asset(sale: 'LISTED'),
        ),
      ),
      FakeTokens('t'),
    );
    final repo = ApiSellerRepository(api);
    final a = (await repo.mine()).single;
    expect(a.registered, isTrue);
    expect(a.statusLabel, 'Tạm ngừng bán');
    await repo.setPrice(a, 650000);
    final patch = adapter.requests.last;
    expect(patch.method, 'PATCH');
    expect(patch.path, '/assets/a1');
    expect(patch.headers['If-Match'], '"1794564000123456"');
    expect(patch.data, {'price_vnd': 650000});
    final listed = await repo.setListed('a1', true);
    expect(adapter.requests.last.path, '/assets/a1/list');
    expect(listed.listed, isTrue);
  });

  test('a buyer-only account (403) has no assets, not an error', () async {
    final (api, _) = client(
      (_) => json(403, failure('FORBIDDEN')),
      FakeTokens('t'),
    );
    expect(await ApiSellerRepository(api).mine(), isEmpty);
  });

  testWidgets('my assets: edit price, pause sale, open the NFT proof', (
    tester,
  ) async {
    await _open(tester, RouteNames.myAssets);
    expect(find.text('Dashboard Admin React'), findsOneWidget);
    expect(find.text('Đang bán'), findsOneWidget);
    // An asset still in duplicate check cannot go on sale.
    expect(find.text('Đăng bán'), findsNothing);
    await tester.tap(find.text('Sửa giá').first);
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('asset-price')), '990000');
    await tester.tap(find.text('Lưu giá'));
    await tester.pumpAndSettle();
    expect(find.textContaining('990.000'), findsOneWidget);
    await tester.tap(find.text('Tạm ngừng bán'));
    await tester.pumpAndSettle();
    expect(find.text('Đăng bán'), findsOneWidget);
    await tester.tap(find.text('Chứng nhận NFT'));
    await tester.pumpAndSettle();
    expect(find.text('Avalanche Fuji (demo)'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
