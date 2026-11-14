import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/features/orders/data/orders_preview.dart';
import 'package:freelance_digital_mobile/features/wallet/data/wallet_preview.dart';
import 'package:freelance_digital_mobile/features/wallet/data/wallet_repository.dart';

import 'support/api_fakes.dart';

void main() {
  test('wei hex becomes AVAX with 4 decimals, no floating point', () {
    expect(avaxFromWeiHex('0x0'), '0.0000');
    // 1.25 AVAX
    expect(avaxFromWeiHex('0x1158e460913d0000'), '1.2500');
  });

  test('escrow summary reads the VND rows only', () async {
    final (api, _) = client(
      (_) => json(
        200,
        ok({
          'as_buyer': [
            {'currency': 'AVAX', 'in_escrow': '5'},
            {'currency': 'VND', 'in_escrow': '890000.00', 'refunded': '0'},
          ],
          'as_seller': [
            {
              'currency': 'VND',
              'in_escrow': '500000',
              'holdback_held': '0',
              'payout_scheduled': '120000',
              'paid_out': '3000000',
            },
          ],
        }),
      ),
      FakeTokens('t'),
    );
    final s = await ApiWalletRepository(api).summary();
    expect(s.buyerInEscrow, 890000);
    expect(s.sellerInEscrow, 500000);
    expect(s.sellerScheduled, 120000);
    expect(s.sellerPaidOut, 3000000);
  });

  test('only paid orders count; unfinished ones are held', () {
    final orders = OrdersPreview();
    final spending = financeFromOrders(orders, WalletFlow.spending);
    final bought = orders.mine(OrderRole.buyer);
    final paid = bought.where(
      (o) =>
          o.status == OrderStatus.claimWindow ||
          o.status == OrderStatus.disputed ||
          o.status == OrderStatus.completed,
    );
    expect(spending.length, paid.length);
    expect(spending.length, lessThan(bought.length)); // unpaid, expired out
    expect(
      spending.where((e) => !e.held).length,
      paid.where((o) => o.status == OrderStatus.completed).length,
    );
  });
}
