import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/project/presentation/project_detail_screen.dart';
import 'package:freelance_digital_mobile/features/project/presentation/widgets/product_media.dart';

GoRouter _router() => GoRouter(
  initialLocation: RouteNames.projectDetail,
  routes: <RouteBase>[
    GoRoute(
      path: RouteNames.home,
      builder: (_, __) => const Scaffold(body: Text('Home destination')),
    ),
    GoRoute(
      path: RouteNames.projectDetail,
      builder: (_, __) => const ProjectDetailScreen(),
    ),
    GoRoute(
      path: RouteNames.chatThread,
      builder: (_, state) => Scaffold(
        body: Text('Chat ${state.pathParameters['conversationId']}'),
      ),
    ),
    GoRoute(
      path: RouteNames.checkout,
      builder: (_, state) =>
          Scaffold(body: Text('Checkout ${state.pathParameters['assetId']}')),
    ),
  ],
);

Future<void> _pump(WidgetTester tester, GoRouter router) async {
  tester.view.physicalSize = const Size(353, 817);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'Product detail renders gallery, price, seller and trust information',
    (tester) async {
      await _pump(tester, _router());
      expect(
        find.text('Bộ mã nguồn website bán hàng\nhiện đại (Laravel + Vue.js)'),
        findsOneWidget,
      );
      for (final label in [
        '1.490.000đ',
        '2.000.000đ',
        '−26%',
        'DevStudio',
        'Theo dõi',
        '1 / 6',
        'Laravel',
        'Vue.js',
        'MySQL',
        'E-commerce',
        'Responsive',
        'Đã đăng ký trên blockchain',
        'Đã kiểm tra trùng lặp bằng AI',
        'Mua ngay',
      ]) {
        expect(find.text(label), findsOneWidget);
      }
      expect(find.text('Chi tiết dự án'), findsNothing);
      final button = tester.getRect(
        find.widgetWithText(FilledButton, 'Mua ngay'),
      );
      expect(button.bottom, lessThanOrEqualTo(817));
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('Product gallery, favourite, following and description respond', (
    tester,
  ) async {
    await _pump(tester, _router());
    await tester.tap(find.bySemanticsLabel('Xem ảnh 3'));
    await tester.pumpAndSettle();
    expect(find.text('3 / 6'), findsOneWidget);
    await tester.drag(find.byType(PageView), const Offset(-245, 0));
    await tester.pumpAndSettle();
    expect(find.text('4 / 6'), findsOneWidget);
    expect(
      tester.widget<ProductMedia>(find.byType(ProductMedia).first).name,
      'dashboard',
    );
    await tester.tap(find.byTooltip('Yêu thích'));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Bỏ yêu thích'), findsOneWidget);
    await tester.ensureVisible(find.text('Theo dõi'));
    await tester.tap(find.text('Theo dõi'));
    await tester.pumpAndSettle();
    expect(find.text('Đang theo dõi'), findsOneWidget);
    await tester.ensureVisible(find.text('Xem thêm'));
    await tester.tap(find.text('Xem thêm'));
    await tester.pumpAndSettle();
    expect(find.text('Thu gọn'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Back and purchase retain existing routes', (tester) async {
    final router = _router();
    await _pump(tester, router);
    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();
    expect(find.text('Home destination'), findsOneWidget);
    router.push(RouteNames.projectDetail);
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();
    expect(find.text('Home destination'), findsOneWidget);
    router.go(RouteNames.projectDetail);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Mua ngay'));
    await tester.pumpAndSettle();
    expect(find.text('Checkout a1'), findsOneWidget);
    router.pop();
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Nhắn tin'));
    await tester.pumpAndSettle();
    expect(find.text('Chat devstudio'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  for (final size in [const Size(320, 568), const Size(393, 852)]) {
    testWidgets('Product detail stays usable at $size with large text', (
      tester,
    ) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light(),
          home: MediaQuery(
            data: MediaQueryData(
              size: size,
              textScaler: const TextScaler.linear(1.5),
              padding: const EdgeInsets.only(top: 44, bottom: 34),
            ),
            child: const ProjectDetailScreen(),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Mô tả sản phẩm'));
      await tester.pumpAndSettle();
      expect(
        tester.getRect(find.widgetWithText(FilledButton, 'Mua ngay')).bottom,
        lessThanOrEqualTo(size.height - 34),
      );
      expect(tester.takeException(), isNull);
    });
  }
}
