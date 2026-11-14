import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/core/utils/formatters.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/bottom_nav_bar.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/marketplace_preview.dart';
import 'package:freelance_digital_mobile/features/marketplace/presentation/marketplace_screen.dart';
import 'package:freelance_digital_mobile/features/marketplace/presentation/widgets/market_asset_card.dart';
import 'package:freelance_digital_mobile/shared/widgets/prova_logo.dart';

final _assets = MarketplacePreview.assets;

Future<GoRouter> _pump(
  WidgetTester tester,
  String location, {
  Size size = const Size(393, 852),
  double text = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final router = createAppRouter(initialLocation: location);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
  );
  await tester.pumpAndSettle();
  return router;
}

void main() {
  test('formatVnd groups thousands with dots', () {
    expect(formatVnd(1490000), '1.490.000đ');
    expect(formatVnd(320000), '320.000đ');
    expect(formatVnd(900), '900đ');
  });

  test('MarketFilter searches title and tags, filters and sorts', () {
    expect(const MarketFilter(query: 'flutter').apply(_assets).single.id, 'a3');
    // Tag match, not in any title.
    expect(const MarketFilter(query: 'zalo').apply(_assets).single.id, 'a5');
    expect(
      const MarketFilter(kind: AssetKind.workflow).apply(_assets).length,
      2,
    );
    final cheap = const MarketFilter(
      band: PriceBand.under500k,
      sort: MarketSort.priceAsc,
    ).apply(_assets);
    expect(cheap.map((a) => a.priceVnd), [320000, 390000, 450000]);
    expect(
      const MarketFilter(
        onchainOnly: true,
      ).apply(_assets).every((a) => a.onchain),
      isTrue,
    );
    expect(
      const MarketFilter(
        licenses: {AssetLicense.extended},
      ).apply(_assets).single.id,
      'a6',
    );
    final newest = const MarketFilter(sort: MarketSort.newest).apply(_assets);
    expect(newest.first.id, 'a1');
    expect(PriceBand.to1m.contains(1000000), isFalse);
    expect(PriceBand.to2m.contains(1000000), isTrue);
    expect(
      const MarketFilter(
        band: PriceBand.over2m,
        licenses: {AssetLicense.personal},
        onchainOnly: true,
      ).sheetCount,
      3,
    );
  });

  testWidgets('Marketplace lists every asset and narrows by type and search', (
    tester,
  ) async {
    await _pump(tester, RouteNames.marketplace);
    expect(find.byType(MarketplaceScreen), findsOneWidget);
    expect(find.byTooltip('Quay lại'), findsOneWidget);
    expect(find.byType(ProvaLogoMark), findsOneWidget);
    expect(find.text('Prova Marketplace'), findsOneWidget);
    expect(find.byTooltip('Thông báo'), findsOneWidget);
    final nav = tester.widget<HomeBottomNav>(find.byType(HomeBottomNav));
    expect(nav.currentIndex, 1);
    expect(find.text('${_assets.length} sản phẩm'), findsOneWidget);
    expect(find.byType(MarketAssetCard), findsWidgets);

    await tester.ensureVisible(find.widgetWithText(TextButton, 'Workflow'));
    await tester.tap(find.widgetWithText(TextButton, 'Workflow'));
    await tester.pumpAndSettle();
    expect(find.text('2 sản phẩm'), findsOneWidget);

    await tester.enterText(find.byType(TextField), 'zalo');
    await tester.pumpAndSettle();
    expect(find.text('1 sản phẩm'), findsOneWidget);
    expect(
      find.text('Workflow n8n chăm sóc khách hàng qua Zalo OA'),
      findsOneWidget,
    );

    await tester.enterText(find.byType(TextField), 'không tồn tại');
    await tester.pumpAndSettle();
    expect(find.text('Không có tài sản khớp'), findsOneWidget);
    await tester.tap(find.text('Xoá tìm kiếm và bộ lọc'));
    await tester.pumpAndSettle();
    expect(find.text('${_assets.length} sản phẩm'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Card shows type, licence, on-chain tick and toggles favourite', (
    tester,
  ) async {
    await _pump(tester, RouteNames.marketplacePath(query: 'laravel'));
    final card = find.byType(MarketAssetCard);
    expect(
      find.descendant(of: card, matching: find.text('Mã nguồn')),
      findsOneWidget,
    );
    expect(find.text('Thương mại'), findsOneWidget);
    expect(find.text('Đã đăng ký on-chain'), findsOneWidget);
    expect(find.byIcon(Icons.verified_rounded), findsOneWidget);
    expect(
      tester.getSize(find.byTooltip('Yêu thích')).shortestSide,
      greaterThanOrEqualTo(44),
    );
    await tester.tap(find.byTooltip('Yêu thích'));
    await tester.pump();
    expect(find.byTooltip('Bỏ yêu thích'), findsOneWidget);
  });

  testWidgets('Default browse shows the four illustrated covers first', (
    tester,
  ) async {
    await _pump(tester, RouteNames.marketplace);
    expect(find.text('Mới nhất'), findsOneWidget);
    final cards = find.byType(MarketAssetCard);
    expect(
      tester.widgetList<MarketAssetCard>(cards).take(4).map((c) => c.asset.id),
      ['a1', 'a2', 'a3', 'a5'],
    );
    expect(
      find.descendant(of: cards.at(3), matching: find.byType(Image)),
      findsOneWidget,
    );
    expect(
      tester.getTopLeft(cards.first).dy,
      tester.getTopLeft(cards.at(1)).dy,
    );
    expect(
      tester.getTopLeft(cards.at(2)).dy,
      greaterThan(tester.getTopLeft(cards.first).dy),
    );
  });

  testWidgets('Marketplace opens shared notifications and Wallet', (
    tester,
  ) async {
    final router = await _pump(tester, RouteNames.marketplace);
    await tester.tap(find.byTooltip('Thông báo'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.notifications);
    router.pop();
    await tester.pumpAndSettle();
    await tester.tap(find.text('Thêm'));
    await tester.pumpAndSettle();
    final wallet = find.byKey(const ValueKey('more-wallet'));
    await tester.ensureVisible(wallet);
    await tester.pumpAndSettle();
    await tester.tap(wallet);
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.wallet);
  });

  testWidgets('Deep link opens on the query and type', (tester) async {
    await _pump(
      tester,
      RouteNames.marketplacePath(query: 'fiber', type: 'source_code'),
    );
    expect(find.text('1 sản phẩm'), findsOneWidget);
    expect(find.text('API thanh toán VietQR mẫu (Go + Fiber)'), findsOneWidget);
    expect(find.byType(Image), findsNothing);
    expect(find.text('Đã đăng ký on-chain'), findsOneWidget);
  });

  testWidgets('Filter sheet previews the count, applies and clears chips', (
    tester,
  ) async {
    await _pump(tester, RouteNames.marketplace);
    await tester.tap(find.byTooltip('Bộ lọc'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Chỉ tài sản đã đăng ký on-chain'));
    await tester.pumpAndSettle();
    final onchain = _assets.where((a) => a.onchain).length;
    expect(find.text('Xem $onchain kết quả'), findsOneWidget);
    await tester.tap(find.text('Xem $onchain kết quả'));
    await tester.pumpAndSettle();
    expect(find.text('$onchain sản phẩm'), findsOneWidget);
    expect(find.text('Đã đăng ký on-chain'), findsWidgets);

    await tester.tap(find.byTooltip('Bỏ lọc Đã đăng ký on-chain'));
    await tester.pumpAndSettle();
    expect(find.text('${_assets.length} sản phẩm'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Sort sheet reorders by price', (tester) async {
    await _pump(tester, RouteNames.marketplace);
    await tester.tap(find.text('Mới nhất'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Giá tăng dần'));
    await tester.pumpAndSettle();
    final first = tester.widget<MarketAssetCard>(
      find.byType(MarketAssetCard).first,
    );
    expect(first.asset.priceVnd, 320000);
    expect(find.text('Giá tăng dần'), findsOneWidget);
  });

  testWidgets(
    'Home see-all opens Marketplace and the chosen asset can be bought',
    (tester) async {
      final router = await _pump(tester, RouteNames.home);
      final assets = find.text('Xem tất cả').first;
      await tester.ensureVisible(assets);
      await tester.tap(assets);
      await tester.pumpAndSettle();
      expect(router.state.uri.path, RouteNames.marketplace);
      const title = 'Dashboard Admin Template (React + Tailwind)';
      await tester.tap(find.widgetWithText(MarketAssetCard, title));
      await tester.pumpAndSettle();
      expect(router.state.uri.path, RouteNames.projectDetailPath('a2'));
      expect(find.text(title), findsOneWidget);
      expect(find.text('Pixel Hub'), findsOneWidget);
      expect(find.text('890.000đ'), findsOneWidget);
      expect(find.text('Đã đăng ký trên blockchain'), findsOneWidget);
      await tester.tap(find.text('Mua ngay'));
      await tester.pumpAndSettle();
      expect(router.state.uri.path, RouteNames.checkoutPath('a2'));
      expect(find.text(title), findsOneWidget);
      router.pop();
      await tester.pumpAndSettle();
      router.pop();
      await tester.pumpAndSettle();
      expect(find.byType(MarketplaceScreen), findsOneWidget);
      await tester.tap(find.byTooltip('Quay lại'));
      await tester.pumpAndSettle();
      expect(find.text('Tài sản số nổi bật'), findsOneWidget);
    },
  );

  testWidgets('Unknown product id returns to Marketplace', (tester) async {
    final router = await _pump(tester, RouteNames.projectDetailPath('unknown'));
    expect(router.state.uri.path, RouteNames.marketplace);
  });

  for (final size in [
    const Size(320, 568),
    const Size(393, 852),
    const Size(700, 1000),
  ]) {
    testWidgets('No overflow at $size with 1.5× text', (tester) async {
      final router = await _pump(
        tester,
        RouteNames.marketplace,
        size: size,
        text: 1.5,
      );
      tester.view.padding = const FakeViewPadding(top: 47, bottom: 34);
      await tester.pump();
      final filters = find.byTooltip('Bộ lọc');
      await tester.ensureVisible(filters);
      await tester.pumpAndSettle();
      await tester.tap(filters);
      await tester.pumpAndSettle();
      expect(find.text('Khoảng giá'), findsOneWidget);
      router.pop();
      await tester.pumpAndSettle();
      await tester.drag(find.byType(CustomScrollView), const Offset(0, -2000));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  }
}
