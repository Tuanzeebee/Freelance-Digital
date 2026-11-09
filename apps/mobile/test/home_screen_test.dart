import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_typography.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/bottom_nav_bar.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/feature_shortcuts.dart';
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
  testWidgets('Home renders the new reference with the supplied background',
      (tester) async {
    await _pumpHome(tester, _router());
    expect(find.byType(TextField), findsNothing);
    expect(find.byWidgetPredicate((widget) {
      return widget is Image &&
          widget.image is AssetImage &&
          (widget.image as AssetImage).assetName ==
              'assets/images/home/background.png';
    }), findsOneWidget);
    expect(
        find.text('AI Matching\nSmart Escrow\nNFT Ownership'), findsOneWidget);
    final shortcuts = find.byType(FeatureShortcuts);
    expect(find.descendant(of: shortcuts, matching: find.byType(InkWell)),
        findsNWidgets(4));
    final smartContract =
        find.descendant(of: shortcuts, matching: find.text('Smart Contract'));
    expect(tester.widget<Text>(smartContract).style!.fontFamily,
        AppTypography.sans);
    expect(
        find.descendant(
            of: shortcuts, matching: find.textContaining('Portfolio')),
        findsNothing);
    expect(find.text('Thuê Freelancer'), findsOneWidget);
    expect(find.text('Mua tài sản số'), findsOneWidget);
    expect(find.text('Tài sản số nổi bật'), findsOneWidget);
    expect(find.byType(ProjectCard), findsNWidgets(3));
    expect(find.text('890.000đ'), findsOneWidget);
    expect(find.text('4.7 (86)'), findsOneWidget);
    expect(find.text('On-chain'), findsNWidgets(2));
    expect(find.text('Freelancer nổi bật'), findsOneWidget);
    expect(find.text('Ngọc Anh'), findsOneWidget);
    final nav = tester.widget<HomeBottomNav>(find.byType(HomeBottomNav));
    expect(nav.unreadMessages, 3);
    for (final label in [
      'Trang chủ',
      'Khám phá',
      'Ví',
      'Tin nhắn',
      'Tài khoản'
    ]) {
      expect(find.text(label), findsOneWidget);
    }
    expect(tester.takeException(), isNull);
  });

  testWidgets('Home categories open Marketplace and assets open their detail',
      (tester) async {
    final router = _router();
    await _pumpHome(tester, router);
    await tester.tap(find.byTooltip('Tìm kiếm'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Template'));
    await tester.pumpAndSettle();
    expect(router.state.uri.toString(),
        RouteNames.marketplacePath(type: 'template_web'));
    router.pop();
    await tester.pumpAndSettle();

    final card = find.byType(ProjectCard).first;
    await tester.ensureVisible(card);
    await tester.pumpAndSettle();
    await tester
        .tap(find.descendant(of: card, matching: find.byTooltip('Yêu thích')));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Bỏ yêu thích'), findsOneWidget);
    expect(router.state.uri.path, RouteNames.home);
    await tester.tap(find.text('Landing page SaaS\n(Next.js 14)'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.projectDetailPath('a4'));
    expect(find.text('Landing page SaaS (Next.js 14)'), findsOneWidget);
    expect(find.text('Linh Đào'), findsOneWidget);
    expect(find.text('450.000đ'), findsOneWidget);
    expect(find.text('Đã đăng ký trên blockchain'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Submitting the Home search opens the Marketplace on it',
      (tester) async {
    final router = _router();
    await _pumpHome(tester, router);
    await tester.tap(find.byTooltip('Tìm kiếm'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'dashboard');
    await tester.testTextInput.receiveAction(TextInputAction.search);
    await tester.pumpAndSettle();
    expect(router.state.uri.toString(),
        RouteNames.marketplacePath(query: 'dashboard'));
    expect(find.text('Dashboard Admin Template (React + Tailwind)'),
        findsOneWidget);
  });

  testWidgets('Home carousel and header open their existing destinations',
      (tester) async {
    final router = _router();
    await _pumpHome(tester, router);
    await tester.tap(find.text('Khám phá ngay'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.marketplace);
    router.pop();
    await tester.pumpAndSettle();

    await tester.drag(find.byType(PageView), const Offset(-300, 0));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Xem AI Matching'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.jobMatching);
    router.pop();
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('Đơn hàng của tôi'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.orders);
    router.pop();
    await tester.pumpAndSettle();

    await tester.tap(find.text('Thuê Freelancer'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.jobCreate);
  });

  testWidgets('Bottom nav switches tabs and keeps each tab state',
      (tester) async {
    final router = _router();
    await _pumpHome(tester, router);
    HomeBottomNav nav() => tester.widget(find.byType(HomeBottomNav));

    await tester.tap(find.byTooltip('Tìm kiếm'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'dashboard');
    router.pop();
    await tester.pumpAndSettle();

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
    await tester.tap(find.byTooltip('Tìm kiếm'));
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
