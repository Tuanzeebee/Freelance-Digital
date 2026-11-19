import 'package:flutter_riverpod/flutter_riverpod.dart';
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
import 'package:freelance_digital_mobile/features/orders/providers/orders_providers.dart';
import 'package:freelance_digital_mobile/features/orders/presentation/widgets/sample_qr.dart';
import 'package:freelance_digital_mobile/shared/widgets/prova_logo.dart';

final _start = DateTime(2026, 11, 8, 20, 30);

Future<GoRouter> _pump(
  WidgetTester tester,
  String location, {
  OrdersPreview? orders,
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
    ProviderScope(
      overrides: [
        ordersStoreProvider.overrideWithValue(
          orders ?? OrdersPreview(clock: () => _start),
        ),
      ],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return router;
}

MarketAsset _asset(String id) =>
    MarketplacePreview.assets.firstWhere((a) => a.id == id);

class _EmptyOrders extends OrdersPreview {
  @override
  List<Order> mine(OrderRole role) => [];
}

void main() {
  test('time formatters', () {
    expect(formatCountdown(const Duration(minutes: 14, seconds: 52)), '14:52');
    expect(
      formatCountdown(const Duration(hours: 1, minutes: 4, seconds: 9)),
      '1:04:09',
    );
    expect(formatCountdown(const Duration(seconds: -3)), '0:00');
    expect(
      formatRemaining(const Duration(days: 4, hours: 20, minutes: 5)),
      '4 ngày 20 giờ',
    );
    expect(
      formatRemaining(const Duration(hours: 3, minutes: 12)),
      '3 giờ 12 phút',
    );
    expect(formatRemaining(const Duration(minutes: 8)), '8 phút');
    expect(formatRemaining(const Duration(seconds: 20)), 'dưới 1 phút');
    expect(formatDate(DateTime(2026, 3, 5)), '05/03/2026');
    expect(formatDayTime(DateTime(2026, 3, 5, 9, 7)), '05/03 09:07');
    expect(shortHash('0x9f3c41d27ab08e55c1'), '0x9f3c…55c1');
  });

  test('OrdersPreview walks the escrow lifecycle', () async {
    var now = _start;
    final orders = OrdersPreview(clock: () => now);
    final order = await orders.create(_asset('a1'));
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

    final paid = await orders.create(_asset('a1'));
    await orders.simulatePaid(paid);
    expect(paid.status, OrderStatus.claimWindow);
    expect(paid.claimWindowEndsAt, now.add(const Duration(days: 7)));
    await orders.dispute(
      paid,
      category: 'other',
      reason: 'Thiếu thư mục backend',
    );
    expect(paid.status, OrderStatus.disputed);
    expect(paid.caseNo, startsWith('DSP-'));
    expect(paid.events.map((e) => e.to), [
      OrderStatus.awaitingPayment,
      OrderStatus.claimWindow,
      OrderStatus.disputed,
    ]);
    expect(
      orders.mine(OrderRole.seller).every((o) => o.role == OrderRole.seller),
      isTrue,
    );
  });

  testWidgets('Buy now creates a VietQR order, pays and opens the order', (
    tester,
  ) async {
    String? copied;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      SystemChannels.platform,
      (call) async {
        if (call.method == 'Clipboard.setData') {
          copied = (call.arguments as Map)['text'] as String;
        }
        return null;
      },
    );
    final router = await _pump(tester, RouteNames.projectDetail);
    await tester.tap(find.text('Mua ngay'));
    await tester.pumpAndSettle();
    expect(find.text('Thanh toán'), findsOneWidget);
    expect(find.byType(ProvaWordmark), findsOneWidget);
    expect(find.text('Chuyển khoản VietQR'), findsOneWidget);
    expect(find.text('1.490.000đ'), findsOneWidget);

    await tester.tap(find.text('Tạo mã thanh toán'));
    await tester.pumpAndSettle();
    expect(find.byType(SampleQr), findsOneWidget);
    expect(find.text('15:00'), findsOneWidget);
    expect(find.text('Mã QR mẫu · Mô phỏng thanh toán'), findsOneWidget);
    await tester.tap(find.byTooltip('Sao chép nội dung chuyển khoản'));
    await tester.pumpAndSettle();
    expect(copied, 'FDA4HQ7XNV');
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    final details = find.text('Thông tin chuyển khoản mẫu');
    await tester.scrollUntilVisible(
      details.hitTestable(),
      180,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(details);
    await tester.pumpAndSettle();
    expect(find.text('MB Bank'), findsOneWidget);
    final copyAccount = find.byTooltip('Sao chép số tài khoản').hitTestable();
    await tester.scrollUntilVisible(
      copyAccount,
      200,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(copyAccount);
    await tester.pumpAndSettle();
    expect(find.text('Đã sao chép số tài khoản'), findsOneWidget);
    expect(copied, '080128461937');

    await tester.tap(find.text('Tôi đã chuyển khoản'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, startsWith(RouteNames.orders));
    expect(find.text('Đang bảo chứng'), findsWidgets);
    expect(find.text('Xác nhận hoàn tất'), findsOneWidget);

    await tester.tap(find.text('Xác nhận hoàn tất'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('confirm-completion-check')));
    await tester.pump(const Duration(seconds: 3));
    await tester.tap(find.byKey(const Key('confirm-completion-submit')));
    await tester.pumpAndSettle();
    expect(find.text('Hoàn tất'), findsWidgets);
    expect(find.text('Xác nhận hoàn tất'), findsNothing);

    // The checkout page was replaced, so Back returns to the product.
    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();
    expect(find.text('Mua ngay'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('An unpaid order expires and can be recreated', (tester) async {
    var now = _start;
    await _pump(
      tester,
      RouteNames.checkoutPath('a2'),
      orders: OrdersPreview(clock: () => now),
    );
    await tester.tap(find.text('Tạo mã thanh toán'));
    await tester.pumpAndSettle();
    now = now.add(const Duration(minutes: 3, seconds: 8));
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('11:52'), findsOneWidget);

    now = now.add(const Duration(minutes: 13));
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('Đơn đã hết hạn thanh toán'), findsOneWidget);
    await tester.tap(find.text('Tạo đơn mới'));
    await tester.pumpAndSettle();
    expect(find.byType(SampleQr), findsOneWidget);

    await tester.scrollUntilVisible(
      find.text('Huỷ đơn'),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('Huỷ đơn'));
    await tester.pumpAndSettle();
    expect(find.text('Bạn đã huỷ đơn này'), findsOneWidget);
  });

  testWidgets(
    'Reopening checkout resumes the same payment and reference code',
    (tester) async {
      final orders = OrdersPreview(clock: () => _start);
      final order = await orders.create(_asset('a1'));
      await _pump(tester, RouteNames.checkoutPath('a1'), orders: orders);
      expect(tester.widget<SampleQr>(find.byType(SampleQr)).seed, order.code);
      expect(find.text(order.code), findsWidgets);
      expect(find.text('Tạo mã thanh toán'), findsNothing);
      expect(find.text('Tôi đã chuyển khoản'), findsOneWidget);
      expect(orders.openFor(_asset('a1')), same(order));
    },
  );

  testWidgets('Buyer disputes with a reason of at least 10 characters', (
    tester,
  ) async {
    final router = await _pump(tester, RouteNames.orderDetailPath('o1'));
    expect(
      find.text('Dashboard Admin Template (React + Tailwind)'),
      findsOneWidget,
    );
    expect(find.textContaining('xác nhận hoàn tất trước'), findsOneWidget);
    await tester.tap(find.text('Báo vấn đề'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('problem-category-missing_files')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('problem-next')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('problem-reason')), 'Thiếu');
    await tester.pump();
    FilledButton next() => tester.widget(find.byKey(const Key('problem-next')));
    expect(next().onPressed, isNull);
    await tester.enterText(
      find.byKey(const Key('problem-reason')),
      'Thiếu thư mục backend trong gói',
    );
    await tester.pump();
    expect(next().onPressed, isNotNull);
    await tester.tap(find.byKey(const Key('problem-next')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('problem-understood')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('problem-submit')));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.casePath('DSP-7K2Q9'));
    router.pop();
    await tester.pumpAndSettle();
    expect(find.text('Đang khiếu nại'), findsWidgets);
    expect(find.textContaining('DSP-7K2Q9'), findsWidgets);
  });

  testWidgets(
    'Order detail shows the timeline and copies the order reference',
    (tester) async {
      String? copied;
      final messenger = tester.binding.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
        if (call.method == 'Clipboard.setData') {
          copied = (call.arguments as Map)['text'] as String;
        }
        return null;
      });
      addTearDown(
        () => messenger.setMockMethodCallHandler(SystemChannels.platform, null),
      );
      final orders = OrdersPreview(clock: () => _start);
      final order = orders.find('o1')!;
      await _pump(tester, RouteNames.orderDetailPath(order.id), orders: orders);
      expect(find.byType(ProvaWordmark), findsOneWidget);
      expect(find.text('Kết thúc'), findsOneWidget);
      expect(
        find.textContaining(formatDate(order.claimWindowEndsAt!)),
        findsOneWidget,
      );
      final copy = find.byTooltip('Sao chép mã đơn');
      expect(copy, findsNWidgets(2));
      await tester.tap(copy.first);
      await tester.pumpAndSettle();
      expect(copied, order.code);
      final paid = find.text('Đã thanh toán').hitTestable();
      await tester.scrollUntilVisible(
        paid,
        180,
        scrollable: find.byType(Scrollable).first,
      );
      expect(paid, findsOneWidget);
    },
  );

  testWidgets('Order chat opens the actual seller and keeps the local thread', (
    tester,
  ) async {
    await _pump(tester, RouteNames.orderDetailPath('o1'));
    await tester.tap(find.byTooltip('Nhắn người bán'));
    await tester.pumpAndSettle();
    expect(find.text('Pixel Hub'), findsOneWidget);
    expect(
      find.text('Dashboard Admin Template (React + Tailwind)'),
      findsOneWidget,
    );

    const message = 'Bạn gửi giúp mình hướng dẫn cài đặt nhé';
    await tester.enterText(find.byType(TextField), message);
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Gửi tin nhắn'));
    await tester.pumpAndSettle();
    expect(find.text(message), findsOneWidget);
    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Nhắn người bán'));
    await tester.pumpAndSettle();
    expect(find.text(message), findsOneWidget);
  });

  testWidgets('Profile lists orders by role and opens a sale', (tester) async {
    final router = await _pump(tester, RouteNames.profile);
    await tester.scrollUntilVisible(
      find.text('Đơn hàng'),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('Đơn hàng'));
    await tester.pumpAndSettle();
    expect(find.text('Đơn hàng của tôi'), findsOneWidget);
    expect(find.byType(ProvaWordmark), findsOneWidget);
    expect(find.byTooltip('Quay lại'), findsOneWidget);
    expect(find.byIcon(Icons.verified_user_outlined), findsOneWidget);
    expect(find.text('Người bán: Pixel Hub'), findsOneWidget);
    expect(find.text('Chờ xác nhận'), findsOneWidget);

    await tester.tap(find.text('Đã bán'));
    await tester.pumpAndSettle();
    expect(find.text('Người mua: Lê Hoàng Yến'), findsOneWidget);
    await tester.tap(find.text('Người mua: Lê Hoàng Yến'));
    await tester.pumpAndSettle();
    expect(find.text('Chi tiết đơn'), findsOneWidget);
    expect(find.text('Xác nhận hoàn tất'), findsNothing);
    expect(find.byTooltip('Nhắn người mua'), findsOneWidget);
    expect(find.textContaining('Bạn nhận tiền khi người mua'), findsOneWidget);

    await tester.tap(find.byTooltip('Nhắn người mua'));
    await tester.pumpAndSettle();
    expect(find.text('Lê Hoàng Yến'), findsOneWidget);
    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();

    router.pop();
    await tester.pumpAndSettle();
    expect(find.text('Người mua: Lê Hoàng Yến'), findsOneWidget);
    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.profile);
  });

  testWidgets('Order list updates its badge and keeps the order detail link', (
    tester,
  ) async {
    final orders = OrdersPreview(clock: () => _start);
    final router = await _pump(tester, RouteNames.orders, orders: orders);
    orders.confirm(orders.find('o1')!);
    await tester.pumpAndSettle();
    expect(find.text('Chờ xác nhận'), findsNothing);
    final first = find.byKey(const ValueKey('o1'));
    expect(
      find.descendant(of: first, matching: find.text('Hoàn thành')),
      findsOneWidget,
    );
    expect(
      find.descendant(of: first, matching: find.text('890.000đ')),
      findsOneWidget,
    );
    await tester.tap(first);
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.orderDetailPath('o1'));
  });

  testWidgets(
    'Empty orders show the relevant message and link to Marketplace',
    (tester) async {
      final router = await _pump(
        tester,
        RouteNames.orders,
        orders: _EmptyOrders(),
      );
      expect(find.text('Chưa có đơn mua nào'), findsOneWidget);
      await tester.tap(find.text('Đã bán'));
      await tester.pumpAndSettle();
      expect(find.text('Chưa có đơn bán nào'), findsOneWidget);
      expect(find.text('Mở Marketplace'), findsNothing);
      await tester.tap(find.text('Đã mua'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Mở Marketplace'));
      await tester.pumpAndSettle();
      expect(router.state.uri.path, RouteNames.marketplace);
    },
  );

  testWidgets('A paid on-chain asset links to its NFT ownership', (
    tester,
  ) async {
    final router = await _pump(tester, RouteNames.orderDetailPath('o1'));
    await tester.scrollUntilVisible(
      find.text('Xem quyền sở hữu NFT').hitTestable(),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('Xem quyền sở hữu NFT'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, startsWith('${RouteNames.nftOwnership}/'));
    expect(find.text('Chứng nhận NFT'), findsOneWidget);
  });

  testWidgets('Unknown asset or order says so', (tester) async {
    final router = await _pump(tester, RouteNames.checkoutPath('nope'));
    expect(find.text('Không tìm thấy dữ liệu.'), findsOneWidget);
    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.marketplace);
    router.go(RouteNames.orderDetailPath('nope'));
    await tester.pumpAndSettle();
    expect(find.text('Không tìm thấy dữ liệu.'), findsOneWidget);
  });

  for (final location in [
    RouteNames.checkoutPath('a6'),
    RouteNames.orderDetailPath('o1'),
    RouteNames.orderDetailPath('o3'),
    RouteNames.orders,
  ]) {
    testWidgets('No overflow on $location at 320×568 with 1.5× text', (
      tester,
    ) async {
      await _pump(tester, location, size: const Size(320, 568), text: 1.5);
      tester.view.padding = const FakeViewPadding(top: 47, bottom: 34);
      await tester.pump();
      if (location.startsWith('/checkout')) {
        await tester.tap(find.text('Tạo mã thanh toán'));
        await tester.pumpAndSettle();
        final qr = find.byType(SampleQr);
        expect(
          tester.getBottomLeft(qr).dy,
          lessThan(tester.getTopLeft(find.text('Số tiền')).dy),
        );
        await tester.scrollUntilVisible(
          find.byTooltip('Sao chép nội dung chuyển khoản').hitTestable(),
          150,
          scrollable: find.byType(Scrollable).first,
        );
      }
      await tester.drag(find.byType(Scrollable).first, const Offset(0, -3000));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  }
}
