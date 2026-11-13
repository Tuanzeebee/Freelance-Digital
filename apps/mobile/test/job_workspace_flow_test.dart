import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/shared/widgets/prova_logo.dart';

Future<void> _open(
  WidgetTester tester,
  String path, {
  bool narrow = false,
}) async {
  tester.view.physicalSize = narrow
      ? const Size(320, 568)
      : const Size(384, 852);
  tester.view.devicePixelRatio = 1;
  tester.view.padding = const FakeViewPadding(top: 24, bottom: 20);
  addTearDown(tester.view.reset);
  final router = createAppRouter(initialLocation: path);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      child: MaterialApp.router(
        routerConfig: router,
        theme: AppTheme.light(),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(narrow ? 1.5 : 1)),
          child: child!,
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('Client accepts a proposal and previews the selected escrow', (
    tester,
  ) async {
    await _open(tester, '/jobs/manage');
    expect(find.text('Quản lý Job đã đăng'), findsOneWidget);
    await _tap(tester, find.text('Chấp nhận').first);
    expect(find.text('Đã chấp nhận'), findsOneWidget);
    await _tap(tester, find.text('Tạo escrow'));
    expect(find.text('Xem trước Smart Escrow'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Client closes and archives a job, then confirms deletion', (
    tester,
  ) async {
    await _open(tester, '/jobs/manage');
    await _tap(tester, find.byTooltip('Quản lý trạng thái'));
    await _tap(tester, find.text('Đóng job'));
    await _tap(tester, find.text('Xác nhận đóng'));
    expect(find.text('Nhập lý do đóng job.'), findsOneWidget);
    await tester.enterText(
      find.byKey(const Key('close-job-reason')),
      'Đã tuyển',
    );
    await _tap(tester, find.text('Xác nhận đóng'));
    expect(find.text('Job đã được đóng'), findsOneWidget);
    await _tap(tester, find.byTooltip('Quay lại'));
    expect(find.text('Đã đóng (2)'), findsOneWidget);
    expect(find.text('Xây dựng marketplace NFT').hitTestable(), findsWidgets);
    await _tap(tester, find.byTooltip('Quản lý trạng thái'));
    await _tap(tester, find.text('Proposal (3)'));
    expect(find.text('Nguyễn Minh Khoa'), findsOneWidget);
    await _tap(tester, find.text('Xóa job'));
    await _tap(tester, find.text('Hủy'));
    expect(find.text('Quản lý trạng thái Job'), findsOneWidget);
    await _tap(tester, find.text('Xóa job'));
    await _tap(tester, find.text('Xác nhận xóa'));
    expect(find.text('Quản lý Job đã đăng'), findsOneWidget);
    expect(find.text('Xây dựng marketplace NFT'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'AI budget applies to the draft and the published job is managed',
    (tester) async {
      await _open(tester, '/jobs/new');
      await tester.enterText(
        find.byKey(const Key('job-title')),
        'Thiết kế ví Prova',
      );
      await _tap(tester, find.text('AI gợi ý giá'));
      expect(find.text('AI Suggest giá cho Job'), findsOneWidget);
      expect(find.text('30–45 triệu ₫'), findsOneWidget);
      await _tap(tester, find.text('Áp dụng ngân sách'));
      expect(find.text('Đăng job mới'), findsOneWidget);
      final minimum = tester.widget<TextFormField>(
        find.byKey(const Key('budget-min')),
      );
      expect(minimum.controller!.text, '30,000,000');
      expect(find.text('VND'), findsOneWidget);
      await _tap(tester, find.text('Đăng job'));
      expect(find.text('AI Matching Engine'), findsOneWidget);
      await _tap(tester, find.text('Quản lý Job đã đăng'));
      expect(find.text('Thiết kế ví Prova').hitTestable(), findsWidgets);
    },
  );

  testWidgets('Job screens show Back and return to where they came from', (
    tester,
  ) async {
    await _open(tester, '/jobs/list');
    await _tap(tester, find.text('Job gợi ý'));
    expect(find.byIcon(Icons.menu_rounded), findsNothing);
    await _tap(tester, find.byTooltip('Quay lại'));
    expect(find.text('Danh sách Job'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Back on a job screen opened directly falls back to Explore', (
    tester,
  ) async {
    await _open(tester, '/jobs/recommendations');
    expect(find.byIcon(Icons.menu_rounded), findsNothing);
    await _tap(tester, find.byTooltip('Quay lại'));
    expect(find.byKey(const Key('explore-work')), findsOneWidget);
  });

  testWidgets('Freelancer filters recommendations and opens application', (
    tester,
  ) async {
    await _open(tester, '/jobs/recommendations');
    // The demo profile has React, Next.js, Solidity…: the staking job
    // matches React and Next.js.
    expect(find.text('2/4'), findsOneWidget);
    await _tap(tester, find.widgetWithText(ChoiceChip, 'Thiết kế'));
    expect(find.text('Xây dựng dApp staking trên Ethereum'), findsNothing);
    await _tap(tester, find.text('Phù hợp nhất'));
    await _tap(tester, find.text('Xem job').first);
    expect(find.text('Gửi ứng tuyển'), findsOneWidget);
  });

  for (final route in [
    '/jobs/manage',
    '/jobs/price-suggestion',
    '/jobs/recommendations',
    '/jobs/status/nft-marketplace',
  ]) {
    testWidgets('$route fits a narrow screen with large text', (tester) async {
      await _open(tester, route, narrow: true);
      expect(find.byType(ProvaWordmark), findsOneWidget);
      await tester.drag(find.byType(Scrollable).first, const Offset(0, -460));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  }
}
