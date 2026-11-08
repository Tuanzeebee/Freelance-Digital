import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/core/utils/formatters.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/marketplace_preview.dart';
import 'package:freelance_digital_mobile/features/orders/data/orders_preview.dart';
import 'package:freelance_digital_mobile/features/orders/presentation/widgets/sample_qr.dart';

final _start = DateTime(2026, 11, 8, 20, 30);

Future<GoRouter> _pump(WidgetTester tester, String location,
    {OrdersPreview? orders,
    Size size = const Size(393, 852),
    double text = 1}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final router = createAppRouter(
      initialLocation: location,
      orders: orders ?? OrdersPreview(clock: () => _start));
  addTearDown(router.dispose);
  await tester.pumpWidget(
      MaterialApp.router(theme: AppTheme.light(), routerConfig: router));
  await tester.pumpAndSettle();
  return router;
}

MarketAsset _asset(String id) =>
    MarketplacePreview.assets.firstWhere((a) => a.id == id);

void main() {
  test('time formatters', () {
    expect(formatCountdown(const Duration(minutes: 14, seconds: 52)), '14:52');
    expect(formatCountdown(const Duration(hours: 1, minutes: 4, seconds: 9)),
        '1:04:09');
    expect(formatCountdown(const Duration(seconds: -3)), '0:00');
    expect(formatRemaining(const Duration(days: 4, hours: 20, minutes: 5)),
        '4 ngày 20 giờ');
    expect(formatRemaining(const Duration(hours: 3, minutes: 12)),
        '3 giờ 12 phút');
    expect(formatRemaining(const Duration(minutes: 8)), '8 phút');
    expect(formatRemaining(const Duration(seconds: 20)), 'dưới 1 phút');
    expect(formatDate(DateTime(2026, 3, 5)), '05/03/2026');
    expect(formatDayTime(DateTime(2026, 3, 5, 9, 7)), '05/03 09:07');
    expect(shortHash('0x9f3c41d27ab08e55c1'), '0x9f3c…55c1');
  });

  test('OrdersPreview walks the escrow lifecycle', () {
    var now = _start;
    final orders = OrdersPreview(clock: () => now);
    final order = orders.create(_asset('a1'));
    expect(order.status, OrderStatus.awaitingPayment);
    expect(order.payment!.amountVnd, 1490000);
    expect(order.payment!.content, order.code);
    expect(orders.openFor(_asset('a1')), order);

    now = now.add(const Duration(minutes: 14));
    expect(orders.expireIfDue(order), isFalse);
    now = now.add(const Duration(minutes: 2));
    expect(orders.expireIfDue(order), isTrue);
    expect(order.status, OrderStatus.expired);
    expect(orders.openFor(_asset('a1')), isNull);

    final paid = orders.create(_asset('a1'));
    orders.simulatePaid(paid);
    expect(paid.status, OrderStatus.claimWindow);
    expect(paid.claimWindowEndsAt, now.add(const Duration(days: 7)));
    orders.dispute(paid, 'Thiếu thư mục backend');
    expect(paid.status, OrderStatus.disputed);
    expect(paid.caseNo, startsWith('DSP-'));
    expect(paid.events.map((e) => e.to), [
      OrderStatus.awaitingPayment,
      OrderStatus.claimWindow,
      OrderStatus.disputed,
    ]);
    expect(
        orders.mine(OrderRole.seller).every((o) => o.role == OrderRole.seller),
        isTrue);
  });

  testWidgets('Buy now creates a VietQR order, pays and opens the order',
      (tester) async {
    String? copied;
    tester.binding.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') {
        copied = (call.arguments as Map)['text'] as String;
      }
      return null;
    });
    final router = await _pump(tester, RouteNames.projectDetail);
    await tester.tap(find.text('Mua ngay'));
    await tester.pumpAndSettle();
    expect(find.text('Thanh toán'), findsOneWidget);
    expect(find.text('Chuyển khoản VietQR'), findsOneWidget);
    expect(find.text('1.490.000đ'), findsOneWidget);

    await tester.tap(find.text('Tạo mã thanh toán'));
    await tester.pumpAndSettle();
    expect(find.byType(SampleQr), findsOneWidget);
    expect(find.text('Hết hạn sau 15:00'), findsOneWidget);
    expect(find.text('MB Bank'), findsOneWidget);
    await tester.scrollUntilVisible(
        find.byTooltip('Sao chép số tài khoản'), 200,
        scrollable: find.byType(Scrollable).first);
    await tester.tap(find.byTooltip('Sao chép số tài khoản'));
    await tester.pumpAndSettle();
    expect(find.text('Đã sao chép số tài khoản'), findsOneWidget);
    expect(copied, '080128461937');

    await tester.tap(find.text('Giả lập đã chuyển khoản'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, startsWith(RouteNames.orders));
    expect(find.text('Đã thanh toán, đang bảo chứng'), findsWidgets);
    expect(find.text('Xác nhận đã nhận'), findsOneWidget);

    await tester.tap(find.text('Xác nhận đã nhận'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Xác nhận'));
    await tester.pumpAndSettle();
    expect(find.text('Hoàn tất'), findsWidgets);
    expect(find.text('Xác nhận đã nhận'), findsNothing);

    // The checkout page was replaced, so Back returns to the product.
    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();
    expect(find.text('Mua ngay'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('An unpaid order expires and can be recreated', (tester) async {
    var now = _start;
    await _pump(tester, RouteNames.checkoutPath('a2'),
        orders: OrdersPreview(clock: () => now));
    await tester.tap(find.text('Tạo mã thanh toán'));
    await tester.pumpAndSettle();
    now = now.add(const Duration(minutes: 3, seconds: 8));
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('Hết hạn sau 11:52'), findsOneWidget);

    now = now.add(const Duration(minutes: 13));
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('Đơn đã hết hạn thanh toán'), findsOneWidget);
    await tester.tap(find.text('Tạo đơn mới'));
    await tester.pumpAndSettle();
    expect(find.byType(SampleQr), findsOneWidget);

    await tester.scrollUntilVisible(find.text('Huỷ đơn'), 200,
        scrollable: find.byType(Scrollable).first);
    await tester.tap(find.text('Huỷ đơn'));
    await tester.pumpAndSettle();
    expect(find.text('Bạn đã huỷ đơn này'), findsOneWidget);
  });

  testWidgets('Buyer disputes with a reason of at least 10 characters',
      (tester) async {
    await _pump(tester, RouteNames.orderDetailPath('o1'));
    expect(find.text('Dashboard Admin Template (React + Tailwind)'),
        findsOneWidget);
    expect(find.textContaining('Hết hạn khiếu nại'), findsOneWidget);
    await tester.tap(find.text('Khiếu nại'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('dispute-reason')), 'Thiếu');
    await tester.pump();
    FilledButton send() =>
        tester.widget(find.widgetWithText(FilledButton, 'Gửi khiếu nại'));
    expect(send().onPressed, isNull);
    await tester.enterText(find.byKey(const Key('dispute-reason')),
        'Thiếu thư mục backend trong gói');
    await tester.pump();
    expect(send().onPressed, isNotNull);
    await tester.tap(find.text('Gửi khiếu nại'));
    await tester.pumpAndSettle();
    expect(find.text('Đang khiếu nại'), findsWidgets);
    expect(find.textContaining('DSP-7K2Q9'), findsWidgets);
  });

  testWidgets('Profile lists orders by role and opens a sale', (tester) async {
    await _pump(tester, RouteNames.profile);
    await tester.scrollUntilVisible(find.text('Đơn hàng'), 200,
        scrollable: find.byType(Scrollable).first);
    await tester.tap(find.text('Đơn hàng'));
    await tester.pumpAndSettle();
    expect(find.text('Đơn hàng của tôi'), findsOneWidget);
    expect(find.text('Người bán: Pixel Hub'), findsOneWidget);

    await tester.tap(find.text('Đã bán'));
    await tester.pumpAndSettle();
    expect(find.text('Người mua: Lê Hoàng Yến'), findsOneWidget);
    await tester.tap(find.text('Người mua: Lê Hoàng Yến'));
    await tester.pumpAndSettle();
    expect(find.text('Chi tiết đơn'), findsOneWidget);
    expect(find.text('Xác nhận đã nhận'), findsNothing);
    expect(find.byTooltip('Nhắn người mua'), findsOneWidget);
    expect(find.textContaining('Bạn nhận tiền khi người mua'), findsOneWidget);
  });

  testWidgets('A paid on-chain asset links to its NFT ownership',
      (tester) async {
    final router = await _pump(tester, RouteNames.orderDetailPath('o1'));
    await tester.scrollUntilVisible(find.text('Xem quyền sở hữu NFT'), 200,
        scrollable: find.byType(Scrollable).first);
    await tester.tap(find.text('Xem quyền sở hữu NFT'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.nftOwnership);
  });

  testWidgets('Unknown asset or order redirects to a list', (tester) async {
    final router = await _pump(tester, RouteNames.checkoutPath('nope'));
    expect(router.state.uri.path, RouteNames.marketplace);
    router.go(RouteNames.orderDetailPath('nope'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.orders);
  });

  for (final location in [
    RouteNames.checkoutPath('a6'),
    RouteNames.orderDetailPath('o1'),
    RouteNames.orderDetailPath('o3'),
    RouteNames.orders,
  ]) {
    testWidgets('No overflow on $location at 320×568 with 1.5× text',
        (tester) async {
      await _pump(tester, location, size: const Size(320, 568), text: 1.5);
      if (location.startsWith('/checkout')) {
        await tester.tap(find.text('Tạo mã thanh toán'));
        await tester.pumpAndSettle();
      }
      await tester.drag(find.byType(Scrollable).first, const Offset(0, -3000));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  }
}
