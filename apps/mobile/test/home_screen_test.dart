import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/bottom_nav_bar.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/project_card.dart';

GoRouter _router() => createAppRouter(initialLocation: RouteNames.home);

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
      'Ví',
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
    final router = _router();
    await _pumpHome(tester, router);
    await tester.tap(find.text('Template'));
    await tester.pumpAndSettle();
    expect(router.state.uri.toString(),
        RouteNames.marketplacePath(type: 'template_web'));
    router.pop();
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

  testWidgets('Submitting the Home search opens the Marketplace on it',
      (tester) async {
    final router = _router();
    await _pumpHome(tester, router);
    await tester.enterText(find.byType(TextField), 'dashboard');
    await tester.testTextInput.receiveAction(TextInputAction.search);
    await tester.pumpAndSettle();
    expect(router.state.uri.toString(),
        RouteNames.marketplacePath(query: 'dashboard'));
    expect(find.text('Dashboard Admin Template (React + Tailwind)'),
        findsOneWidget);
  });

  testWidgets('Bottom nav switches tabs and keeps each tab state',
      (tester) async {
    final router = _router();
    await _pumpHome(tester, router);
    HomeBottomNav nav() => tester.widget(find.byType(HomeBottomNav));

    await tester.ensureVisible(find.byTooltip('Khám phá ngay'));
    await tester.tap(find.byTooltip('Khám phá ngay'));
    await tester.pumpAndSettle();
    expect(find.text('Mua ngay'), findsOneWidget);
    router.go(RouteNames.home);
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField), 'dashboard');
    await tester.tap(find.text('Khám phá'));
    await tester.pumpAndSettle();
    expect(find.text('Danh sách Job'), findsOneWidget);
    expect(find.byTooltip('Quay lại'), findsNothing);
    expect(nav().currentIndex, 1);

    await tester.tap(find.text('Tin nhắn'));
    await tester.pumpAndSettle();
    expect(find.text('Hộp thư'), findsOneWidget);
    expect(nav().currentIndex, 3);

    await tester.tap(find.text('Tài khoản'));
    await tester.pumpAndSettle();
    expect(find.text('Hồ sơ cá nhân'), findsOneWidget);
    expect(nav().currentIndex, 4);

    await tester.tap(find.text('Trang chủ'));
    await tester.pumpAndSettle();
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text,
        'dashboard');
    expect(tester.takeException(), isNull);
  });

  testWidgets('Explore opens the posting sheet and its entry navigates',
      (tester) async {
    await _pumpHome(tester, _router());
    await tester.tap(find.text('Khám phá'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Đăng và quản lý job'));
    await tester.pumpAndSettle();
    expect(find.text('AI gợi ý giá'), findsOneWidget);
    expect(find.text('Job đã đăng'), findsOneWidget);
    await tester.tap(find.descendant(
      of: find.byType(BottomSheet),
      matching: find.text('Đăng job mới'),
    ));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('job-title')), findsOneWidget);
    expect(find.byType(HomeBottomNav), findsNothing);
    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();
    expect(find.text('Danh sách Job'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Explore tab links to recommendations and AI matching',
      (tester) async {
    final router = createAppRouter(initialLocation: RouteNames.jobs);
    await _pumpHome(tester, router);
    await tester.tap(find.text('Job gợi ý'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.jobRecommendations);
    router.pop();
    await tester.pumpAndSettle();
    await tester.tap(find.text('AI Matching'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.jobMatching);
    expect(tester.takeException(), isNull);
  });

  for (final size in [const Size(320, 568), const Size(393, 852)]) {
    testWidgets('Home scrolls without overflow at $size with large text',
        (tester) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final router = _router();
      addTearDown(router.dispose);
      await tester.pumpWidget(MaterialApp.router(
          theme: AppTheme.light(),
          routerConfig: router,
          builder: (context, child) => MediaQuery(
                data: MediaQuery.of(context).copyWith(
                    textScaler: const TextScaler.linear(1.5),
                    padding: const EdgeInsets.only(top: 44, bottom: 34)),
                child: child!,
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
