import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:freelance_digital_mobile/core/config/app_config.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/providers/core_providers.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/home_tour.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/marketplace_preview.dart';
import 'package:freelance_digital_mobile/features/orders/data/orders_preview.dart';
import 'package:freelance_digital_mobile/features/orders/providers/orders_providers.dart';
import 'package:freelance_digital_mobile/shared/widgets/store_purchase_notice.dart';

const _storeConfig = AppConfig(
  apiOrigin: '',
  privyAppId: '',
  privyClientId: '',
  reownProjectId: '',
  storeBuild: true,
);

class _SpyOrders extends OrdersPreview {
  _SpyOrders() : super(clock: () => DateTime(2026, 11, 18, 9));
  int created = 0;
  bool track = false;

  @override
  Future<Order> create(MarketAsset asset) {
    if (track) created++;
    return super.create(asset);
  }
}

Future<GoRouter> _pump(
  WidgetTester tester,
  String location, {
  required bool store,
  OrdersPreview? orders,
  Size size = const Size(393, 852),
  double text = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final router = createAppRouter(initialLocation: location, storeBuild: store);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        if (store) appConfigProvider.overrideWithValue(_storeConfig),
        if (orders != null) ordersStoreProvider.overrideWithValue(orders),
      ],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return router;
}

MarketAsset _asset(String id) =>
    MarketplacePreview.assets.firstWhere((a) => a.id == id);

void main() {
  testWidgets('storeBuild_assetDetail_hasNoBuyAction', (tester) async {
    final router = await _pump(
      tester,
      RouteNames.projectDetailPath('a2'),
      store: true,
    );
    expect(find.text('Mua ngay'), findsNothing);
    expect(find.text(storePurchaseNotice), findsOneWidget);
    expect(find.text('Nhắn người bán'), findsOneWidget);
    for (final type in [InkWell, GestureDetector, TextButton]) {
      expect(
        find.ancestor(
          of: find.text(storePurchaseNotice),
          matching: find.byType(type),
        ),
        findsNothing,
        reason: 'the notice must not be a link',
      );
    }
    expect(router.state.uri.path, RouteNames.projectDetailPath('a2'));
  });

  for (final (size, text) in [
    (const Size(393, 852), 1.0),
    (const Size(320, 640), 1.0),
    (const Size(393, 852), 1.3),
    (const Size(320, 640), 1.3),
  ]) {
    testWidgets('storeBuild_assetDetail_fits_${size.width}_$text', (
      tester,
    ) async {
      await _pump(
        tester,
        RouteNames.projectDetailPath('a2'),
        store: true,
        size: size,
        text: text,
      );
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('storeBuild_checkoutRoute_redirectsToAssetDetail', (
    tester,
  ) async {
    final orders = _SpyOrders()..track = true;
    final router = await _pump(
      tester,
      RouteNames.checkoutPath('a1'),
      store: true,
      orders: orders,
    );
    expect(router.state.uri.path, RouteNames.projectDetailPath('a1'));
    expect(orders.created, 0);
    expect(find.text('Tạo mã thanh toán'), findsNothing);
  });

  testWidgets('storeBuild_awaitingOrder_hidesPayment', (tester) async {
    final orders = _SpyOrders();
    final order = await orders.create(_asset('a1'));
    await _pump(
      tester,
      RouteNames.orderDetailPath(order.id),
      store: true,
      orders: orders,
    );
    expect(find.text('Tiếp tục thanh toán'), findsNothing);
    expect(find.text('Mô phỏng đã chuyển khoản'), findsNothing);
    expect(find.text(storePurchaseNotice), findsOneWidget);
    expect(order.status, OrderStatus.awaitingPayment);
  });

  testWidgets('storeBuild_homeTour_hasNoPurchaseStep', (tester) async {
    final titles = HomeTour.stepsFor(storeBuild: true).map((s) => s.title);
    final bodies = HomeTour.stepsFor(storeBuild: true).map((s) => s.body);
    expect(titles, isNot(contains('Mua tài sản số')));
    expect(titles, contains('Xem tài sản số'));
    expect(titles, hasLength(HomeTour.stepsFor(storeBuild: false).length));
    for (final body in bodies) {
      expect(body.toLowerCase(), isNot(contains('thanh toán')));
      expect(body, isNot(contains('NFT')));
    }
    expect(
      HomeTour.stepsFor(storeBuild: false).map((s) => s.title),
      contains('Mua tài sản số'),
    );
  });

  testWidgets('normalBuild_keepsCheckout', (tester) async {
    final router = await _pump(
      tester,
      RouteNames.projectDetailPath('a2'),
      store: false,
      orders: _SpyOrders(),
    );
    expect(find.text(storePurchaseNotice), findsNothing);
    await tester.tap(find.text('Mua ngay'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.checkoutPath('a2'));
  });
}
