import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/marketplace_preview.dart';
import 'package:freelance_digital_mobile/features/orders/data/orders_preview.dart';
import 'package:freelance_digital_mobile/features/orders/presentation/widgets/confirm_completion_sheet.dart';

class _Orders extends OrdersPreview {
  int confirms = 0;

  @override
  Future<void> confirm(Order order) {
    confirms++;
    return super.confirm(order);
  }
}

Order _order({int days = 14, String rail = 'FIAT_QR', bool claims = true}) =>
    Order(
      id: 'o9',
      code: 'FDA12345678',
      asset: MarketplacePreview.assets.first,
      role: OrderRole.buyer,
      counterpart: 'Pixel Hub',
      createdAt: DateTime(2026, 11, 1),
      status: OrderStatus.claimWindow,
      paymentRail: rail,
      postReleaseClaims: claims,
      postReleaseClaimDays: days,
    );

Future<void> _pump(
  WidgetTester tester,
  Order order,
  _Orders orders, {
  Size size = const Size(393, 852),
  double text = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.light(),
      home: Scaffold(
        body: Builder(
          builder: (context) => TextButton(
            onPressed: () => showConfirmCompletionSheet(
              context,
              order: order,
              orders: orders,
              onChat: () {},
            ),
            child: const Text('open'),
          ),
        ),
      ),
    ),
  );
  await tester.tap(find.text('open'));
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 400));
}

void main() {
  testWidgets('confirmButton_disabledUntilCheckedAndThreeSeconds', (
    tester,
  ) async {
    final orders = _Orders();
    await _pump(tester, _order(), orders);
    final submit = find.byKey(const Key('confirm-completion-submit'));
    bool enabled() => tester.widget<FilledButton>(submit).onPressed != null;

    expect(find.textContaining('Xác nhận ('), findsOneWidget);
    expect(enabled(), isFalse);
    await tester.tap(find.byKey(const Key('confirm-completion-check')));
    await tester.pump();
    expect(enabled(), isFalse, reason: 'ticked, but still waiting');

    await tester.pump(const Duration(seconds: 3));
    expect(find.text('Xác nhận hoàn tất'), findsOneWidget);
    expect(enabled(), isTrue);

    await tester.tap(find.byKey(const Key('confirm-completion-check')));
    await tester.pump();
    expect(enabled(), isFalse, reason: 'waited, but no longer ticked');
    expect(orders.confirms, 0);

    await tester.tap(find.byKey(const Key('confirm-completion-check')));
    await tester.pump();
    await tester.tap(submit);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(orders.confirms, 1);
  });

  testWidgets('sheet_statesFundsReleaseAndClaimLimit', (tester) async {
    await _pump(tester, _order(days: 21), _Orders());
    expect(find.textContaining('Tiền sẽ chuyển cho người bán'), findsOneWidget);
    expect(find.textContaining('21 ngày'), findsOneWidget);
    expect(find.textContaining('phần Prova đang giữ lại'), findsOneWidget);
    expect(find.textContaining('không khiếu nại'), findsNothing);
    await tester.pump(const Duration(seconds: 3));
  });

  testWidgets('walletOrder_saysNoReportAfterConfirm', (tester) async {
    await _pump(
      tester,
      _order(rail: 'ONCHAIN_WALLET', claims: false),
      _Orders(),
    );
    expect(
      find.text('Đơn này không báo lỗi được sau khi xác nhận.'),
      findsOneWidget,
    );
    expect(find.textContaining('phần Prova đang giữ lại'), findsNothing);
    await tester.pump(const Duration(seconds: 3));
  });

  for (final (size, text) in [
    (const Size(393, 852), 1.0),
    (const Size(320, 640), 1.0),
    (const Size(393, 852), 1.3),
    (const Size(320, 640), 1.3),
  ]) {
    testWidgets('sheet_fits_${size.width}_$text', (tester) async {
      await _pump(tester, _order(), _Orders(), size: size, text: text);
      expect(tester.takeException(), isNull);
      expect(
        tester
            .getBottomLeft(find.byKey(const Key('confirm-completion-submit')))
            .dy,
        lessThanOrEqualTo(size.height),
      );
      await tester.pump(const Duration(seconds: 3));
    });
  }
}
