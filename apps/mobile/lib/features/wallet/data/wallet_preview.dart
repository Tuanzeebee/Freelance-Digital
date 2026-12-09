import '../../orders/data/orders_preview.dart';
import '../../orders/data/orders_store.dart';
import '../../../core/config/app_prefs.dart';

/// Wallet figures (P7, X15/X16): there is no custodial balance. Money is VND
/// in escrow (`/me/escrow-summary`) and the charts come from my orders; the
/// only AVAX shown is the linked wallet's Fuji balance, labelled demo.

/// History filter: money in (sales) or out (purchases).
enum WalletFlow {
  income('Thu nhập', 'Income'),
  spending('Chi tiêu', 'Spending');

  const WalletFlow(this._vi, this._en);
  final String _vi, _en;
  String get label => tr(_vi, _en);
}

/// Contract work is not paid through Prova, so only digital products count.
enum FinanceCategory {
  asset;

  String get label => tr('Mua sản phẩm số', 'Digital product purchases');
  String get description =>
      tr('Template, source code, ứng dụng', 'Templates, source code, apps');
}

class FinanceEntry {
  const FinanceEntry(
    this.title,
    this.category,
    this.amount,
    this.date, {
    this.held = false,
    this.orderId,
  });

  final String title;
  final FinanceCategory category;
  final int amount;
  final DateTime date;

  /// Still in escrow (claim window or dispute).
  final bool held;
  final String? orderId;
}

typedef FinancePoint = ({DateTime date, int value});

/// Paid orders as income (my sales) or spending (my purchases); refunded,
/// expired and unpaid orders moved no money.
List<FinanceEntry> financeFromOrders(OrdersStore orders, WalletFlow flow) => [
  for (final o in orders.mine(
    flow == WalletFlow.income ? OrderRole.seller : OrderRole.buyer,
  ))
    if (o.status == OrderStatus.claimWindow ||
        o.status == OrderStatus.disputed ||
        o.status == OrderStatus.completed)
      FinanceEntry(
        o.asset.title,
        FinanceCategory.asset,
        o.amountVnd,
        o.completedAt ?? o.fundedAt ?? o.createdAt,
        held: o.status != OrderStatus.completed,
        orderId: o.id,
      ),
];

abstract final class FinanceMath {
  static DateTime _day(DateTime t) => DateTime(t.year, t.month, t.day);

  static DateTime _daysAgo(DateTime end, int days) =>
      DateTime(end.year, end.month, end.day - days);

  static List<FinanceEntry> inPeriod(
    List<FinanceEntry> entries,
    int days, {
    required DateTime now,
  }) {
    final start = _daysAgo(now, days - 1);
    return entries.where((e) => !_day(e.date).isBefore(start)).toList()
      ..sort((a, b) => b.date.compareTo(a.date));
  }

  static int sum(Iterable<FinanceEntry> entries) =>
      entries.fold(0, (total, entry) => total + entry.amount);

  static List<FinancePoint> series(
    List<FinanceEntry> entries,
    int days, {
    required int bucketSize,
    required DateTime now,
  }) {
    final totals = <DateTime, int>{};
    for (final entry in entries) {
      totals.update(
        _day(entry.date),
        (value) => value + entry.amount,
        ifAbsent: () => entry.amount,
      );
    }
    return [
      for (int oldest = days - 1; oldest >= 0; oldest -= bucketSize)
        (
          date: _daysAgo(now, (oldest - bucketSize + 1).clamp(0, oldest)),
          value: [
            for (
              int offset = 0;
              offset < bucketSize && offset <= oldest;
              offset++
            )
              totals[_daysAgo(now, oldest - offset)] ?? 0,
          ].fold(0, (sum, value) => sum + value),
        ),
    ];
  }
}
