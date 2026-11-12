import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/app.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/shared/widgets/prova_logo.dart';

Future<void> open(
  WidgetTester tester,
  String route, {
  Size size = const Size(384, 892),
  double textScale = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  tester.platformDispatcher.textScaleFactorTestValue = textScale;
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  appRouter.go(route);
  await tester.pumpWidget(const ProvaApp());
  await tester.pumpAndSettle();
}

void main() {
  for (final route in ['/jobs/new', '/jobs/matching', '/jobs/apply']) {
    testWidgets(
      '$route displays the shared Prova logo centered in its header',
      (tester) async {
        await open(tester, route);
        final logo = find.byType(ProvaWordmark);
        expect(logo, findsOneWidget);
        final bounds = tester.getRect(logo);
        expect(bounds.center.dx, closeTo(192, 0.01));
        expect(bounds.top, greaterThanOrEqualTo(48));
        expect(bounds.bottom, lessThanOrEqualTo(96));
        expect(tester.takeException(), isNull);
      },
    );
  }

  testWidgets(
    'Long custom skill stays removable on a small screen with large text',
    (tester) async {
      await open(
        tester,
        '/jobs/new',
        size: const Size(320, 568),
        textScale: 1.5,
      );
      final input = find.widgetWithText(TextField, 'Tìm hoặc chọn kỹ năng...');
      await tester.ensureVisible(input);
      await tester.enterText(input, 'AvalancheSmartContractSecurityEngineer');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pumpAndSettle();
      expect(
        find.text('AvalancheSmartContractSecurityEngineer'),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
      await tester.ensureVisible(
        find.byTooltip('Xóa AvalancheSmartContractSecurityEngineer'),
      );
      await tester.tap(
        find.byTooltip('Xóa AvalancheSmartContractSecurityEngineer'),
      );
      await tester.pumpAndSettle();
      expect(find.text('AvalancheSmartContractSecurityEngineer'), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('Job search and category filter change visible jobs', (
    tester,
  ) async {
    await open(tester, '/jobs/list');
    expect(find.text('Danh sách Job'), findsOneWidget);
    expect(find.text('Xây dựng dApp staking\ntrên Ethereum'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('job-search')), 'NFT');
    await tester.pumpAndSettle();
    expect(
      find.text('NFT Marketplace\n(Frontend + Smart Contract)'),
      findsOneWidget,
    );
    expect(find.text('Xây dựng dApp staking\ntrên Ethereum'), findsNothing);
    await tester.enterText(
      find.byKey(const Key('job-search')),
      'không tồn tại',
    );
    await tester.pumpAndSettle();
    expect(find.text('Không tìm thấy job phù hợp.'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('job-search')), '');
    await tester.ensureVisible(find.text('UI/UX').first);
    await tester.tap(find.text('UI/UX').first);
    await tester.pumpAndSettle();
    expect(find.text('Thiết kế UI/UX cho DeFi Dashboard'), findsOneWidget);
    expect(find.text('Web3 Mobile App'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'Posting validates budget and opens matching with entered title',
    (tester) async {
      await open(tester, '/jobs/new');
      await tester.enterText(
        find.byKey(const Key('job-title')),
        'Thiết kế ví Avalanche',
      );
      await tester.enterText(find.byKey(const Key('budget-min')), '50000000');
      await tester.tap(find.text('Đăng job'));
      await tester.pumpAndSettle();
      expect(
        find.text('Ngân sách tối đa phải lớn hơn hoặc bằng tối thiểu.'),
        findsOneWidget,
      );
      await tester.ensureVisible(find.byKey(const Key('budget-min')));
      await tester.enterText(find.byKey(const Key('budget-min')), '30000000');
      await tester.tap(find.text('Đăng job'));
      await tester.pumpAndSettle();
      expect(find.text('AI Matching Engine'), findsOneWidget);
      expect(find.text('Thiết kế ví Avalanche'), findsOneWidget);
      await tester.tap(find.text('Mời ứng tuyển').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Đã mời (1)'));
      await tester.pumpAndSettle();
      expect(find.text('Nguyễn Minh Đức'), findsOneWidget);
      expect(find.text('Trần Mai Anh'), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('Selected job reaches application and proposal is validated', (
    tester,
  ) async {
    await open(tester, '/jobs/list');
    await tester.ensureVisible(find.text('Web3 Mobile App'));
    await tester.tap(find.text('Web3 Mobile App'));
    await tester.pumpAndSettle();
    expect(find.text('Ứng tuyển'), findsOneWidget);
    expect(find.text('ChainTech'), findsOneWidget);
    await tester.ensureVisible(find.byKey(const Key('proposal-amount')));
    await tester.enterText(find.byKey(const Key('proposal-amount')), '-1');
    await tester.tap(find.text('Gửi ứng tuyển'));
    await tester.pumpAndSettle();
    expect(find.text('Nhập mức phí lớn hơn 0.'), findsOneWidget);
    await tester.ensureVisible(find.byKey(const Key('proposal-amount')));
    await tester.enterText(find.byKey(const Key('proposal-amount')), '2500');
    await tester.tap(find.text('Gửi ứng tuyển'));
    await tester.pumpAndSettle();
    expect(find.text('Đã tạo bản xem trước hồ sơ ứng tuyển.'), findsOneWidget);
    await tester.tap(find.text('Gửi ứng tuyển'));
    await tester.pumpAndSettle();
    expect(find.text('Bạn đã ứng tuyển job này.'), findsOneWidget);
    await tester.tap(find.text('Xem danh sách'));
    await tester.pumpAndSettle();
    expect(find.text('Tất cả (4)'), findsOneWidget);
    expect(find.text('ChainTech'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  for (final size in [const Size(320, 568), const Size(430, 932)]) {
    for (final route in [
      '/jobs/new',
      '/jobs/matching',
      '/jobs',
      '/jobs/apply',
    ]) {
      testWidgets(
        '$route has no overflow at $size with safe insets and large text',
        (tester) async {
          tester.view.padding = const FakeViewPadding(top: 44, bottom: 34);
          tester.platformDispatcher.textScaleFactorTestValue = 1.5;
          addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
          await open(tester, route, size: size, textScale: 1.5);
          final scroll = find.byType(Scrollable).first;
          await tester.drag(scroll, const Offset(0, -900));
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
          if (route == '/jobs/new' || route == '/jobs/apply') {
            final button = tester.getRect(
              find.byKey(const Key('job-primary-action')),
            );
            expect(button.bottom, lessThanOrEqualTo(size.height - 34));
            expect(button.height, greaterThanOrEqualTo(44));
          }
        },
      );
    }
  }
}
