import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/bottom_nav_bar.dart';
import 'package:freelance_digital_mobile/features/orders/data/orders_preview.dart';
import 'package:freelance_digital_mobile/features/orders/providers/orders_providers.dart';

Future<GoRouter> _open(
  WidgetTester tester, {
  String path = '/more',
  Size size = const Size(393, 852),
  double textScale = 1,
  OrdersPreview? orders,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.view.padding = const FakeViewPadding(top: 47, bottom: 34);
  tester.platformDispatcher.textScaleFactorTestValue = textScale;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final router = createAppRouter(initialLocation: path);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        if (orders != null) ordersStoreProvider.overrideWithValue(orders),
      ],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return router;
}

Finder _navLabel(String label) =>
    find.descendant(of: find.byType(HomeBottomNav), matching: find.text(label));
Finder _entry(String id) => find.byKey(ValueKey('more-$id'));

Future<void> _tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'More opens function search in the header and keeps its actions',
    (tester) async {
      final router = await _open(tester, path: RouteNames.home);
      await _tap(tester, _navLabel('Thêm'));
      for (final label in [
        'Tìm kiếm',
        'Đơn hàng của tôi',
        'Thông báo',
        'Menu Trang chủ',
      ]) {
        expect(find.byTooltip(label), findsOneWidget);
      }

      expect(find.byType(TextField), findsNothing);
      await _tap(tester, find.byTooltip('Tìm kiếm'));
      await tester.enterText(
        find.byKey(const Key('more-header-search')),
        'AI Matching',
      );
      await tester.pumpAndSettle();
      expect(find.byType(BottomSheet), findsNothing);
      expect(_entry('matching'), findsOneWidget);
      expect(_entry('marketplace'), findsNothing);

      for (final (label, path) in [
        ('Đơn hàng của tôi', RouteNames.orders),
        ('Thông báo', RouteNames.notifications),
      ]) {
        await _tap(tester, find.byTooltip(label));
        expect(router.state.uri.path, path);
        router.pop();
        await tester.pumpAndSettle();
        expect(router.state.uri.path, RouteNames.more);
      }
      // T7: contracts are one tap away.
      await tester.enterText(
        find.byKey(const Key('more-header-search')),
        'Hợp đồng',
      );
      await tester.pumpAndSettle();
      await _tap(tester, _entry('contracts'));
      expect(router.state.uri.path, RouteNames.jobContracts);
      router.go(RouteNames.more);
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const Key('more-header-search')),
        'AI Matching',
      );
      await tester.pumpAndSettle();
      await _tap(tester, find.byTooltip('Menu Trang chủ'));
      expect(find.byType(Drawer), findsOneWidget);
      await _tap(tester, find.byTooltip('Đóng menu'));
      expect(_entry('matching'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('Bottom tabs follow the requested order and open More', (
    tester,
  ) async {
    final router = await _open(tester, path: RouteNames.home);
    final labels = find.descendant(
      of: find.byType(HomeBottomNav),
      matching: find.byType(Text),
    );
    expect(
      tester
          .widgetList<Text>(labels)
          .map((text) => text.data)
          .where((value) => int.tryParse(value ?? '') == null),
      ['Trang chủ', 'Khám phá', 'Tin nhắn', 'Tài khoản', 'Thêm'],
    );
    for (final (label, path, index) in [
      ('Khám phá', RouteNames.jobs, 1),
      ('Tin nhắn', RouteNames.inbox, 2),
      ('Tài khoản', RouteNames.profile, 3),
      ('Thêm', '/more', 4),
    ]) {
      await _tap(tester, _navLabel(label));
      expect(router.state.uri.path, path);
      expect(
        tester.widget<HomeBottomNav>(find.byType(HomeBottomNav)).currentIndex,
        index,
      );
    }
    expect(find.text('Truy cập nhanh'), findsOneWidget);
    expect(find.text('Quản lý & tiện ích'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('More entries open their existing screens and return', (
    tester,
  ) async {
    final router = await _open(tester);
    for (final (id, path) in [
      ('marketplace', RouteNames.marketplace),
      ('post-job', RouteNames.jobCreate),
      ('applications', RouteNames.jobApplications),
      ('orders', RouteNames.orders),
      ('matching', RouteNames.jobMatching),
      ('escrow', RouteNames.orders),
      ('nft', RouteNames.nftOwnership),
      ('portfolio', RouteNames.portfolio),
      ('manage-jobs', RouteNames.jobManage),
      ('history', RouteNames.walletHistory),
      ('security', RouteNames.profileTotp),
      ('settings', RouteNames.settings),
      ('wallet', RouteNames.wallet),
    ]) {
      await _tap(tester, _entry(id));
      expect(router.state.uri.path, path);
      router.pop();
      await tester.pumpAndSettle();
      expect(router.state.uri.path, '/more');
    }
    await _tap(tester, _entry('wallet'));
    await _tap(tester, _navLabel('Trang chủ'));
    await _tap(tester, _navLabel('Thêm'));
    expect(router.state.uri.path, '/more');
    expect(tester.takeException(), isNull);
  });

  testWidgets('More searches Vietnamese labels and handles an empty result', (
    tester,
  ) async {
    final router = await _open(tester);
    await _tap(tester, find.byTooltip('Tìm kiếm'));
    final input = find.byType(TextField);
    await tester.enterText(input, 'vi cua toi');
    await tester.pumpAndSettle();
    expect(_entry('wallet'), findsOneWidget);
    expect(_entry('marketplace'), findsNothing);
    await _tap(tester, _entry('wallet'));
    expect(router.state.uri.path, RouteNames.wallet);
    router.pop();
    await tester.pumpAndSettle();
    await tester.enterText(input, 'khong-co-chuc-nang-nay');
    await tester.pumpAndSettle();
    expect(find.text('Không tìm thấy chức năng'), findsOneWidget);
    await _tap(tester, find.byTooltip('Xóa tìm kiếm'));
    expect(_entry('marketplace'), findsOneWidget);
  });

  testWidgets('Quick access customization keeps hidden actions searchable', (
    tester,
  ) async {
    await _open(tester);
    await _tap(tester, find.text('Tùy chỉnh'));
    final sheet = find.byType(BottomSheet);
    await _tap(
      tester,
      find.descendant(
        of: sheet,
        matching: find.widgetWithText(CheckboxListTile, 'AI Matching'),
      ),
    );
    await _tap(tester, find.text('Lưu thay đổi'));
    expect(_entry('matching'), findsNothing);
    await _tap(tester, _navLabel('Tài khoản'));
    await _tap(tester, _navLabel('Thêm'));
    expect(_entry('matching'), findsNothing);
    await _tap(tester, _entry('wallet'));
    await _tap(tester, _navLabel('Thêm'));
    expect(_entry('matching'), findsNothing);
    await _tap(tester, find.byTooltip('Tìm kiếm'));
    await tester.enterText(find.byType(TextField), 'AI Matching');
    await tester.pumpAndSettle();
    expect(_entry('matching'), findsOneWidget);
    await _tap(tester, find.byTooltip('Xóa tìm kiếm'));
    expect(_entry('matching'), findsNothing);
  });

  testWidgets('More shows shared disputes, language and support actions', (
    tester,
  ) async {
    final orders = OrdersPreview();
    final router = await _open(tester, orders: orders);
    final disputed = orders
        .mine(OrderRole.buyer)
        .firstWhere((order) => order.status == OrderStatus.disputed);
    await _tap(tester, _entry('disputes'));
    await _tap(tester, find.text(disputed.code));
    expect(router.state.uri.path, RouteNames.orderDetailPath(disputed.id));
    router.pop();
    await tester.pumpAndSettle();
    await _tap(tester, _entry('language'));
    expect(
      find.descendant(
        of: find.byType(BottomSheet),
        matching: find.text('Tiếng Việt'),
      ),
      findsOneWidget,
    );
    router.pop();
    await tester.pumpAndSettle();
    await _tap(tester, _entry('support'));
    expect(
      find.descendant(
        of: find.byType(BottomSheet),
        matching: find.text('Trung tâm trợ giúp'),
      ),
      findsOneWidget,
    );
    expect(find.text('Hướng dẫn mua tài sản số'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  for (final (size, textScale) in [
    (const Size(320, 568), 1.5),
    (const Size(393, 852), 1.0),
    (const Size(800, 1280), 1.0),
  ]) {
    testWidgets('More remains readable and scrollable at $size x$textScale', (
      tester,
    ) async {
      await _open(tester, size: size, textScale: textScale);
      final navIcons = find.descendant(
        of: find.byType(HomeBottomNav),
        matching: find.byType(Icon),
      );
      expect({
        for (var i = 0; i < 5; i++) tester.getTopLeft(navIcons.at(i)).dy,
      }, hasLength(1));
      await _tap(tester, _entry('language'));
      expect(tester.takeException(), isNull);
    });
  }
}
