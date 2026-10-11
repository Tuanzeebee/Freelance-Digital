import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/features/home/presentation/home_screen.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/onboarding_screen.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/widgets/pagination_dots.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/nft/presentation/nft_ownership_screen.dart';
import 'package:freelance_digital_mobile/features/project/presentation/project_detail_screen.dart';

Widget _harness(Widget screen) {
  return MaterialApp.router(
    theme: AppTheme.light(),
    routerConfig: GoRouter(
      initialLocation: '/',
      routes: <RouteBase>[GoRoute(path: '/', builder: (_, __) => screen)],
    ),
  );
}

void main() {
  testWidgets('Welcome matches reference content and opens home',
      (WidgetTester tester) async {
    tester.view.physicalSize = const Size(359, 817);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final GoRouter router = GoRouter(
      initialLocation: RouteNames.onboarding,
      routes: <RouteBase>[
        GoRoute(
          path: RouteNames.onboarding,
          builder: (_, __) => const OnboardingScreen(),
        ),
        GoRoute(
          path: RouteNames.home,
          builder: (_, __) => const Scaffold(body: Text('Home destination')),
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(MaterialApp.router(
      theme: AppTheme.light(),
      routerConfig: router,
    ));
    await tester.pumpAndSettle();

    expect(find.text('Prova'), findsOneWidget);
    expect(find.text('Nơi tài sản số\ncủa bạn có giá trị\nthật sự'),
        findsOneWidget);
    expect(find.text('Bắt đầu'), findsOneWidget);
    expect(find.text('Đăng nhập'), findsNothing);
    final Image background = tester.widget<Image>(find.byType(Image));
    expect((background.image as AssetImage).assetName,
        'assets/images/backgroundwelcome.png');
    expect(tester.widget<PaginationDots>(find.byType(PaginationDots)).count, 4);
    expect(tester.getTopLeft(find.byType(FilledButton)).dx, 26);
    expect(tester.getSize(find.byType(FilledButton)), const Size(319, 52));
    expect(tester.takeException(), isNull);

    await tester.ensureVisible(find.byType(FilledButton));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Bắt đầu'));
    await tester.pumpAndSettle();
    expect(find.text('Home destination'), findsOneWidget);
  });

  for (final Size size in <Size>[
    const Size(320, 568),
    const Size(393, 852),
    const Size(430, 932),
  ]) {
    testWidgets('Welcome stays usable at $size with large text and safe inset',
        (WidgetTester tester) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(MaterialApp(
        theme: AppTheme.light(),
        home: const MediaQuery(
          data: MediaQueryData(
            textScaler: TextScaler.linear(1.5),
            padding: EdgeInsets.only(top: 44, bottom: 34),
          ),
          child: OnboardingScreen(),
        ),
      ));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byType(FilledButton));
      await tester.pumpAndSettle();
      final Rect button = tester.getRect(find.byType(FilledButton));
      expect(button.top, greaterThanOrEqualTo(0));
      expect(button.bottom, lessThanOrEqualTo(size.height - 34));
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('Home screen renders hero, features, sections, bottom nav',
      (WidgetTester tester) async {
    tester.view.physicalSize = const Size(412 * 2, 900 * 2);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(_harness(const HomeScreen()));
    await tester.pumpAndSettle();

    expect(find.text('AI kết nối đúng người'), findsOneWidget);
    expect(find.text('Smart Contract bảo vệ'), findsOneWidget);
    expect(find.text('NFT xác thực quyền sở hữu'), findsOneWidget);
    expect(find.text('Khám phá ngay'), findsOneWidget);
    expect(find.text('AI Matching'), findsOneWidget);
    expect(find.text('Dự án nổi bật'), findsOneWidget);
    expect(find.text('Freelancer nổi bật'), findsOneWidget);
    expect(find.text('Trang chủ'), findsOneWidget);
    expect(find.text('Ví'), findsOneWidget);
  });

  testWidgets('Project Detail renders title, budget, skills, CTAs',
      (WidgetTester tester) async {
    tester.view.physicalSize = const Size(412 * 2, 1000 * 2);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(_harness(const ProjectDetailScreen()));
    await tester.pumpAndSettle();

    expect(find.text('Chi tiết dự án'), findsOneWidget);
    expect(find.text('800 USDC'), findsOneWidget);
    expect(find.text('25/05/2024'), findsOneWidget);
    expect(find.text('Trung cấp'), findsOneWidget);
    expect(find.text('Figma'), findsOneWidget);
    expect(find.text('UI/UX Design'), findsOneWidget);
    expect(find.text('Tiếp tục với Smart Contract'), findsOneWidget);
    expect(find.text('Lưu dự án'), findsOneWidget);
  });

  testWidgets('NFT Ownership renders banner, info, timeline, explorer button',
      (WidgetTester tester) async {
    tester.view.physicalSize = const Size(412 * 2, 1100 * 2);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(_harness(const NftOwnershipScreen()));
    await tester.pumpAndSettle();

    expect(find.text('NFT Ownership'), findsOneWidget);
    expect(find.text('Tên tài sản'), findsOneWidget);
    expect(find.text('Token ID'), findsOneWidget);
    expect(find.text('Avalanche'), findsOneWidget);
    expect(find.text('Lịch sử chuyển nhượng'), findsOneWidget);
    expect(find.text('Xem trên Explorer'), findsOneWidget);
  });
}
