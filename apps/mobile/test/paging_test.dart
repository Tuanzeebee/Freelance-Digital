import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/market_repository.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/marketplace_preview.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/seller_repository.dart';
import 'package:freelance_digital_mobile/features/marketplace/providers/market_providers.dart';
import 'package:freelance_digital_mobile/features/marketplace/providers/seller_providers.dart';

import 'support/api_fakes.dart';

MarketAsset _asset(String id) =>
    marketAssetFromApi({'id': id, 'title': 'Tài sản $id'}, origin: '');

final _first = [for (var i = 0; i < 24; i++) _asset('a$i')];

class _Market extends PreviewMarketRepository {
  final cursors = <String?>[];
  int failures = 0;

  @override
  Future<MarketPage<MarketAsset>> browse(
    MarketFilter filter, {
    String? cursor,
  }) async {
    cursors.add(cursor);
    if (cursor == null) return MarketPage(_first, nextCursor: 'c2');
    if (failures > 0) {
      failures--;
      throw StateError('offline');
    }
    // Overlaps page one: a listing can shift between requests.
    return MarketPage([_first.last, _asset('last')]);
  }
}

class _Repeating extends PreviewMarketRepository {
  @override
  Future<MarketPage<MarketAsset>> browse(
    MarketFilter filter, {
    String? cursor,
  }) async => MarketPage([_asset('a')], nextCursor: 'same');
}

class _Seller extends PreviewSellerRepository {
  final cursors = <String?>[];
  int failures = 0;

  SellerAsset _one(String id) => SellerAsset.fromApi({
    'id': id,
    'title': 'Của tôi $id',
    'status': 'REGISTERED',
    'sale_status': 'LISTED',
    'updated_at': '2026-11-13T10:00:00Z',
  });

  @override
  Future<MarketPage<SellerAsset>> mine({String? cursor}) async {
    cursors.add(cursor);
    if (cursor == null) {
      return MarketPage([
        for (var i = 0; i < 20; i++) _one('s$i'),
      ], nextCursor: 'c2');
    }
    if (failures > 0) {
      failures--;
      throw StateError('offline');
    }
    return MarketPage([_one('s19'), _one('cuối')]);
  }
}

Future<void> _open(
  WidgetTester tester,
  String path, {
  _Market? market,
  _Seller? seller,
  Size size = const Size(393, 852),
  double text = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final router = createAppRouter(initialLocation: path);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        if (market != null) marketRepositoryProvider.overrideWithValue(market),
        if (seller != null) sellerRepositoryProvider.overrideWithValue(seller),
      ],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
}

Finder get _list => find.byType(Scrollable).first;

Future<void> _toEnd(WidgetTester tester) async {
  for (var i = 0; i < 12; i++) {
    await tester.drag(_list, const Offset(0, -1500));
    await tester.pumpAndSettle();
  }
}

ScrollPosition _position(WidgetTester tester) =>
    tester.state<ScrollableState>(_list).position;

void main() {
  test('browse sends the cursor and reads the next one', () async {
    final (api, adapter) = client(
      (r) => r.path == '/assets'
          ? json(
              200,
              ok({
                'items': [
                  {'id': 'a1', 'seller_id': 's'},
                ],
                'next_cursor': 'c3',
              }),
            )
          : json(200, ok(const <String, Object?>{})),
      FakeTokens('t'),
    );
    final page = await ApiMarketRepository(
      api,
    ).browse(const MarketFilter(), cursor: 'c2');
    expect(page.nextCursor, 'c3');
    final list = adapter.requests.firstWhere((r) => r.path == '/assets');
    expect(list.queryParameters['cursor'], 'c2');
  });

  test('a search is one page, as on web', () async {
    final (api, _) = client(
      (r) => r.path == '/assets/search'
          ? json(
              200,
              ok({
                'hits': [
                  {'id': 'a1', 'seller_id': 's'},
                ],
              }),
            )
          : json(200, ok(const <String, Object?>{})),
      FakeTokens('t'),
    );
    final page = await ApiMarketRepository(
      api,
    ).browse(const MarketFilter(query: 'x'));
    expect(page.items.single.id, 'a1');
    expect(page.nextCursor, isNull);
  });

  test('seller assets send the cursor and read the next one', () async {
    final (api, adapter) = client(
      (_) => json(200, ok({'items': const [], 'next_cursor': 'c3'})),
      FakeTokens('t'),
    );
    final page = await ApiSellerRepository(api).mine(cursor: 'c2');
    expect(page.nextCursor, 'c3');
    expect(adapter.requests.single.queryParameters['cursor'], 'c2');
  });

  test('a repeating cursor ends the list', () async {
    final container = ProviderContainer(
      overrides: [marketRepositoryProvider.overrideWithValue(_Repeating())],
    );
    addTearDown(container.dispose);
    final provider = marketListingProvider(const MarketFilter());
    final keep = container.listen(provider, (_, _) {});
    addTearDown(keep.close);
    await container.read(provider.future);
    await container.read(provider.notifier).loadMore();
    expect(container.read(provider).value!.hasMore, isFalse);
  });

  testWidgets('scrolling loads page two once, without duplicates', (
    tester,
  ) async {
    final market = _Market();
    await _open(tester, RouteNames.marketplace, market: market);
    expect(market.cursors, [null]);
    expect(find.text('24+ sản phẩm'), findsOneWidget);
    await _toEnd(tester);
    expect(market.cursors, [null, 'c2']);
    expect(find.text('Tài sản last'), findsOneWidget);
    expect(find.text('Tài sản a23'), findsOneWidget);
    await tester.drag(_list, const Offset(0, 3000));
    await tester.pumpAndSettle();
    await tester.drag(_list, const Offset(0, -6000));
    await tester.pumpAndSettle();
    expect(market.cursors, [null, 'c2'], reason: 'no next_cursor stops');
  });

  testWidgets('a failed page keeps the list and offers Tải thêm', (
    tester,
  ) async {
    final market = _Market()..failures = 1;
    await _open(tester, RouteNames.marketplace, market: market);
    await _toEnd(tester);
    expect(find.text('Tải thêm'), findsOneWidget);
    expect(find.text('Tài sản a23'), findsOneWidget);
    expect(market.cursors, [null, 'c2'], reason: 'no automatic retry');
    final offset = _position(tester).pixels;
    await tester.tap(find.text('Tải thêm'));
    await tester.pumpAndSettle();
    expect(market.cursors, [null, 'c2', 'c2']);
    expect(find.text('Tải thêm'), findsNothing);
    expect(_position(tester).pixels, greaterThanOrEqualTo(offset - 80));
  });

  testWidgets('seller assets load the next page and recover from a failure', (
    tester,
  ) async {
    final seller = _Seller()..failures = 1;
    await _open(tester, RouteNames.myAssets, seller: seller);
    await _toEnd(tester);
    expect(find.text('Tải thêm'), findsOneWidget);
    await tester.tap(find.text('Tải thêm'));
    await tester.pumpAndSettle();
    await _toEnd(tester);
    expect(find.text('Của tôi cuối'), findsOneWidget);
    expect(find.text('Của tôi s19'), findsOneWidget);
    expect(seller.cursors, [null, 'c2', 'c2']);
  });

  for (final size in const [Size(393, 852), Size(320, 640)]) {
    for (final text in const [1.0, 1.3]) {
      testWidgets('the retry fits ${size.width}x${size.height} at $text', (
        tester,
      ) async {
        await _open(
          tester,
          RouteNames.marketplace,
          market: _Market()..failures = 1,
          size: size,
          text: text,
        );
        await _toEnd(tester);
        expect(find.text('Tải thêm'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }
  }
}
