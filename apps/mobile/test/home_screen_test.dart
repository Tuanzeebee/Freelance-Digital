import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/home/presentation/home_screen.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/bottom_nav_bar.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/project_card.dart';

GoRouter _router() =>
    GoRouter(initialLocation: RouteNames.home, routes: <RouteBase>[
      GoRoute(path: RouteNames.home, builder: (_, __) => const HomeScreen()),
      GoRoute(
          path: RouteNames.projectDetail,
          builder: (_, __) =>
              const Scaffold(body: Text('Product destination'))),
      GoRoute(
          path: RouteNames.nftOwnership,
          builder: (_, __) => const Scaffold(body: Text('NFT destination'))),
    ]);

Future<void> _pumpHome(WidgetTester tester, GoRouter router) async {
  tester.view.physicalSize = const Size(354, 817);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  addTearDown(router.dispose);
  await tester.pumpWidget(
      MaterialApp.router(theme: AppTheme.light(), routerConfig: router));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('Home renders marketplace reference content', (tester) async {
    await _pumpHome(tester, _router());
    expect(find.text('Xin chào!'), findsOneWidget);
    expect(find.byType(TextField), findsOneWidget);
    expect(
        find.text('AI Matching\nSmart Escrow\nNFT Ownership'), findsOneWidget);
    expect(find.text('Sản phẩm nổi bật'), findsOneWidget);
    expect(find.byType(ProjectCard), findsNWidgets(3));
    expect(find.text('1.490.000đ'), findsOneWidget);
    expect(find.text('4.8 (124)'), findsOneWidget);
    for (final label in [
      'Trang chủ',
      'Khám phá',
      'Đăng bán',
      'Tin nhắn',
      'Tài khoản'
    ]) {
      expect(find.text(label), findsOneWidget);
    }
    expect(find.text('Dự án nổi bật'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Home search, categories and favourites respond to input',
      (tester) async {
    await _pumpHome(tester, _router());
    await tester.tap(find.text('Template'));
    await tester.pumpAndSettle();
    final category =
        tester.widget<TextButton>(find.widgetWithText(TextButton, 'Template'));
    expect(category.style!.backgroundColor!.resolve(<WidgetState>{}),
        const Color(0xFF0067FF));
    await tester.ensureVisible(find.byTooltip('Yêu thích').first);
    await tester.tap(find.byTooltip('Yêu thích').first);
    await tester.pumpAndSettle();
    expect(find.byTooltip('Bỏ yêu thích'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'dashboard');
    await tester.pumpAndSettle();
    expect(find.byType(ProjectCard), findsOneWidget);
    expect(find.text('Dashboard Admin\nTemplate'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'does not exist');
    await tester.pumpAndSettle();
    expect(find.text('Không tìm thấy sản phẩm.'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Home retains product and posting navigation', (tester) async {
    final router = _router();
    await _pumpHome(tester, router);
    await tester.ensureVisible(find.byTooltip('Khám phá ngay'));
    await tester.tap(find.byTooltip('Khám phá ngay'));
    await tester.pumpAndSettle();
    expect(find.text('Product destination'), findsOneWidget);
    router.go(RouteNames.home);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Tin nhắn'));
    await tester.pumpAndSettle();
    expect(
        tester.widget<HomeBottomNav>(find.byType(HomeBottomNav)).currentIndex,
        3);
    await tester.tap(find.text('Đăng bán'));
    await tester.pumpAndSettle();
    expect(find.text('NFT destination'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  for (final size in [const Size(320, 568), const Size(393, 852)]) {
    testWidgets('Home scrolls without overflow at $size with large text',
        (tester) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(MaterialApp(
          theme: AppTheme.light(),
          home: MediaQuery(
            data: MediaQueryData(
                size: size,
                textScaler: const TextScaler.linear(1.5),
                padding: const EdgeInsets.only(top: 44, bottom: 34)),
            child: const HomeScreen(),
          )));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byType(ProjectCard).first);
      await tester.pumpAndSettle();
      expect(tester.getRect(find.byType(HomeBottomNav)).bottom,
          lessThanOrEqualTo(size.height));
      expect(tester.takeException(), isNull);
    });
  }
}
