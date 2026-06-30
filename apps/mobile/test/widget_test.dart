import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import 'package:freelance_digital_mobile/app.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/features/home/presentation/home_screen.dart';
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
  testWidgets('Onboarding renders title, description, CTAs',
      (WidgetTester tester) async {
    await tester.pumpWidget(const FdaSmartApp());
    await tester.pumpAndSettle(const Duration(seconds: 1));

    expect(find.text('Bắt đầu ngay'), findsOneWidget);
    expect(find.text('Đăng nhập'), findsOneWidget);
    expect(
      find.textContaining('Freelance Digital Assets'),
      findsOneWidget,
    );
  });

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
