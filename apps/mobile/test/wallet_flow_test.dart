import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/bottom_nav_bar.dart';
import 'package:freelance_digital_mobile/shared/widgets/prova_logo.dart';

Future<void> _open(
  WidgetTester tester,
  String route, {
  bool narrow = false,
}) async {
  tester.view.physicalSize = narrow
      ? const Size(320, 568)
      : const Size(365, 820);
  tester.view.devicePixelRatio = 1;
  tester.view.padding = const FakeViewPadding(top: 24, bottom: 20);
  addTearDown(tester.view.reset);
  final router = createAppRouter(initialLocation: route);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      child: MaterialApp.router(
        theme: AppTheme.light(),
        routerConfig: router,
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

Future<void> _tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('More opens wallet balance and its sales history', (
    tester,
  ) async {
    await _open(tester, '/home');
    await _tap(tester, find.text('Thêm'));
    await _tap(tester, find.byKey(const ValueKey('more-wallet')));
    expect(find.text('Ví của bạn'), findsOneWidget);
    expect(find.textContaining('Fuji'), findsWidgets);
    expect(find.text('245.8000 AVAX'), findsOneWidget);
    await _tap(tester, find.text('Đang bảo chứng'));
    expect(find.text('Lịch sử giao dịch'), findsWidgets);
    expect(find.text('Bán sản phẩm số'), findsWidgets);
    expect(find.text('Mua sản phẩm số'), findsNothing);
    final nav = tester.widget<HomeBottomNav>(find.byType(HomeBottomNav));
    expect(nav.currentIndex, 4);
    await _tap(tester, find.widgetWithText(ChoiceChip, 'Chi tiêu'));
    expect(find.text('Mua sản phẩm số'), findsWidgets);
    expect(find.text('Bán sản phẩm số'), findsNothing);
    await _tap(tester, find.byTooltip('Quay lại ví'));
    expect(find.text('Ví của bạn'), findsOneWidget);
  });

  testWidgets('Wallet shows escrow in VND, no deposit or stake (X15)', (
    tester,
  ) async {
    await _open(tester, '/wallet');
    for (final gone in ['Nạp tiền', 'Rút tiền', 'Chuyển tiền', 'Đã stake']) {
      expect(find.text(gone), findsNothing);
    }
    expect(find.text('2.850.000đ'), findsOneWidget);
    expect(find.text('12.650.000đ'), findsOneWidget);
    expect(find.text('Testnet · Demo'), findsOneWidget);
  });

  testWidgets(
    'Earnings date range updates VND metrics and opens recent income',
    (tester) async {
      await _open(tester, '/wallet');
      await _tap(tester, find.text('Thu nhập'));
      expect(find.text('Biểu đồ thu nhập'), findsOneWidget);
      final total = find.byKey(const Key('wallet-dashboard-total'));
      final initial = tester.widget<Text>(total).data!;
      expect(initial, endsWith('đ'));
      await _tap(tester, find.text('30 ngày'));
      await _tap(tester, find.text('7 ngày'));
      expect(tester.widget<Text>(total).data, isNot(initial));
      await _tap(tester, find.text('Xem tất cả'));
      expect(find.text('Giao dịch thu nhập'), findsOneWidget);
    },
  );

  testWidgets(
    'Spending dashboard uses VND and recalculates its category breakdown',
    (tester) async {
      await _open(tester, '/wallet/spending');
      expect(find.text('Biểu đồ chi tiêu'), findsOneWidget);
      expect(find.text('Chi tiêu theo loại'), findsOneWidget);
      final total = find.byKey(const Key('wallet-dashboard-total'));
      final initial = tester.widget<Text>(total).data!;
      expect(initial, endsWith('đ'));
      await _tap(tester, find.text('30 ngày'));
      await _tap(tester, find.text('7 ngày'));
      expect(tester.widget<Text>(total).data, isNot(initial));
      expect(find.text('Mua sản phẩm số'), findsOneWidget);
      expect(find.text('Dịch vụ freelance'), findsNothing);
      await _tap(tester, find.text('7 ngày'));
      await _tap(tester, find.text('30 ngày'));
      await _tap(tester, find.byKey(const Key('wallet-chart-plot')));
      final plot = tester.getSemantics(
        find.bySemanticsLabel('Biểu đồ cột chi tiêu'),
      );
      expect(plot.getSemanticsData().value, contains('đ'));
    },
  );

  for (final route in [
    '/wallet',
    '/wallet/history',
    '/wallet/earnings',
    '/wallet/spending',
  ]) {
    testWidgets('$route supports narrow screens, safe area and large text', (
      tester,
    ) async {
      await _open(tester, route, narrow: true);
      expect(find.byType(ProvaWordmark), findsOneWidget);
      expect(find.byType(HomeBottomNav), findsOneWidget);
      await tester.drag(find.byType(Scrollable).first, const Offset(0, -530));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  }
}
