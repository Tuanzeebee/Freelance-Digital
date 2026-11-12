enum WalletActivityType {
  escrow('Ký quỹ'),
  staking('Staking'),
  fee('Phí'),
  transfer('Chuyển tiền');

  const WalletActivityType(this.label);
  final String label;
}

enum WalletMovement {
  escrowIn('Escrow In', 'Nhận ký quỹ từ client', WalletActivityType.escrow),
  escrowOut(
    'Escrow Out',
    'Thanh toán cho freelancer',
    WalletActivityType.escrow,
  ),
  stake('Stake', 'Stake vào mạng lưới Prova', WalletActivityType.staking),
  unstake('Unstake', 'Rút stake từ mạng lưới', WalletActivityType.staking),
  slash('Slash', 'Bị phạt do vi phạm', WalletActivityType.staking),
  platformFee('Platform Fee', 'Phí nền tảng', WalletActivityType.fee),
  transfer('Chuyển AVAX', 'Chuyển tới ví demo', WalletActivityType.transfer);

  const WalletMovement(this.title, this.description, this.type);
  final String title, description;
  final WalletActivityType type;
}

typedef WalletActivity = ({WalletMovement movement, int amount, DateTime date});

// Integer hundredths of an AVAX for fixture amounts, separate from VND.
String formatDemoAvax(int amount, {bool signed = false}) {
  final absolute = amount.abs();
  final sign = amount < 0
      ? '−'
      : signed
      ? '+'
      : '';
  return '$sign${absolute ~/ 100}.${(absolute % 100).toString().padLeft(2, '0')} AVAX';
}

abstract final class WalletPreview {
  // An illustrative, deliberately incomplete address for the UI preview.
  static const shortAddress = '0x3a7F…9D2c';
  static const available = 12050;
  static const escrow = 10000;
  static const staked = 2530;
  static const balance = available + escrow + staked;

  static final activity = <WalletActivity>[
    (
      movement: WalletMovement.escrowIn,
      amount: 10000,
      date: DateTime(2025, 5, 12, 14, 32),
    ),
    (
      movement: WalletMovement.escrowOut,
      amount: -8000,
      date: DateTime(2025, 5, 10, 16, 20),
    ),
    (
      movement: WalletMovement.stake,
      amount: -2530,
      date: DateTime(2025, 5, 8, 9, 15),
    ),
    (
      movement: WalletMovement.unstake,
      amount: 1000,
      date: DateTime(2025, 5, 5, 11, 3),
    ),
    (
      movement: WalletMovement.slash,
      amount: -200,
      date: DateTime(2025, 5, 3, 18, 47),
    ),
    (
      movement: WalletMovement.platformFee,
      amount: -400,
      date: DateTime(2025, 5, 1, 12, 10),
    ),
    (
      movement: WalletMovement.transfer,
      amount: -500,
      date: DateTime(2025, 4, 28, 10, 18),
    ),
  ];
}

enum FinanceCategory {
  asset('Mua sản phẩm số', 'Template, source code, ứng dụng'),
  service('Dịch vụ freelance', 'Thuê freelancer, ký quỹ dự án');

  const FinanceCategory(this.label, this.description);
  final String label, description;
}

class FinanceEntry {
  const FinanceEntry(
    this.title,
    this.category,
    this.amount,
    this.date, {
    this.held = false,
  });

  final String title;
  final FinanceCategory category;
  final int amount;
  final DateTime date;
  final bool held;
}

typedef FinancePoint = ({DateTime date, int value});

abstract final class WalletFinancePreview {
  static final end = DateTime(2025, 5, 30);

  static DateTime _daysAgo(int days) =>
      DateTime(end.year, end.month, end.day - days);

  static final income = <FinanceEntry>[
    FinanceEntry(
      'Website Dashboard Template',
      FinanceCategory.asset,
      5200000,
      _daysAgo(0),
    ),
    FinanceEntry(
      'SaaS Landing Page',
      FinanceCategory.asset,
      2850000,
      _daysAgo(2),
    ),
    FinanceEntry(
      'Tùy chỉnh ứng dụng',
      FinanceCategory.service,
      12000000,
      _daysAgo(4),
    ),
    FinanceEntry(
      'Giao diện quản trị',
      FinanceCategory.service,
      4600000,
      _daysAgo(7),
    ),
    FinanceEntry(
      'Design System Prova',
      FinanceCategory.asset,
      6240000,
      _daysAgo(10),
    ),
    FinanceEntry(
      'Ứng dụng bán hàng',
      FinanceCategory.service,
      12000000,
      _daysAgo(12),
      held: true,
    ),
    FinanceEntry(
      'Landing Page Kit',
      FinanceCategory.asset,
      3570000,
      _daysAgo(15),
    ),
    FinanceEntry(
      'Tích hợp API',
      FinanceCategory.service,
      3700000,
      _daysAgo(18),
    ),
    FinanceEntry('Portfolio UI', FinanceCategory.asset, 1900000, _daysAgo(21)),
    FinanceEntry('Bộ icon Web3', FinanceCategory.asset, 2210000, _daysAgo(24)),
    FinanceEntry(
      'Tối ưu hiệu năng',
      FinanceCategory.service,
      2300000,
      _daysAgo(26),
    ),
    FinanceEntry('Starter Kit', FinanceCategory.asset, 750000, _daysAgo(29)),
    FinanceEntry(
      'Dashboard tháng trước',
      FinanceCategory.service,
      7600000,
      _daysAgo(43),
    ),
    FinanceEntry(
      'UI Kit thương mại',
      FinanceCategory.asset,
      2900000,
      _daysAgo(72),
    ),
  ];

  static const _dailySpending = [
    6,
    12,
    10,
    32,
    20,
    9,
    3,
    8,
    16,
    13,
    11,
    20,
    32,
    40,
    20,
    6,
    4,
    8,
    26,
    12,
    27,
    40,
    20,
    15,
    40,
    80,
    60,
    21,
    19,
    39,
  ];

  static final spending = <FinanceEntry>[
    for (final (day, value) in _dailySpending.indexed)
      FinanceEntry(
        day % 3 == 1 ? 'Dịch vụ freelance' : 'Sản phẩm số',
        day % 3 == 1 ? FinanceCategory.service : FinanceCategory.asset,
        value * 100000,
        _daysAgo(29 - day),
      ),
    FinanceEntry(
      'Ký quỹ thiết kế',
      FinanceCategory.service,
      11000000,
      _daysAgo(5),
      held: true,
    ),
    FinanceEntry(
      'Ký quỹ tích hợp',
      FinanceCategory.service,
      7000000,
      _daysAgo(21),
      held: true,
    ),
    FinanceEntry(
      'Bộ thiết kế ứng dụng',
      FinanceCategory.asset,
      4100000,
      _daysAgo(41),
    ),
    FinanceEntry(
      'Phát triển API',
      FinanceCategory.service,
      9300000,
      _daysAgo(64),
    ),
  ];

  static List<FinanceEntry> inPeriod(List<FinanceEntry> entries, int days) {
    final start = _daysAgo(days - 1);
    return entries
        .where(
          (entry) => !entry.date.isBefore(start) && !entry.date.isAfter(end),
        )
        .toList()
      ..sort((a, b) => b.date.compareTo(a.date));
  }

  static int sum(Iterable<FinanceEntry> entries) =>
      entries.fold(0, (total, entry) => total + entry.amount);

  static List<FinancePoint> series(
    List<FinanceEntry> entries,
    int days, {
    required int bucketSize,
  }) {
    final totals = <DateTime, int>{};
    for (final entry in entries) {
      totals.update(
        entry.date,
        (value) => value + entry.amount,
        ifAbsent: () => entry.amount,
      );
    }
    return [
      for (int oldest = days - 1; oldest >= 0; oldest -= bucketSize)
        (
          date: _daysAgo((oldest - bucketSize + 1).clamp(0, oldest)),
          value: [
            for (
              int offset = 0;
              offset < bucketSize && offset <= oldest;
              offset++
            )
              totals[_daysAgo(oldest - offset)] ?? 0,
          ].fold(0, (sum, value) => sum + value),
        ),
    ];
  }
}
