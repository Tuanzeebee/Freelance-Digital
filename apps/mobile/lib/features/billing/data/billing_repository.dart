import '../../../core/network/api_client.dart';
import '../../marketplace/data/market_repository.dart';

Map<String, Object?> _map(Object? v) =>
    v is Map ? v.cast<String, Object?>() : const {};
String _s(Object? v) => v is String ? v : '';
int _i(Object? v) => v is num ? v.toInt() : 0;
DateTime? _date(Object? v) => DateTime.tryParse(_s(v))?.toLocal();

/// The account's AI Credits in this period.
class CreditWallet {
  const CreditWallet({
    required this.balance,
    this.held = 0,
    this.periodUsed = 0,
    this.periodEnd,
  });

  factory CreditWallet.fromApi(Map<String, Object?> j) => CreditWallet(
    balance: _i(j['balance']),
    held: _i(j['held']),
    periodUsed: _i(j['period_used']),
    periodEnd: _date(j['period_end']),
  );

  final int balance, held, periodUsed;
  final DateTime? periodEnd;
}

/// `GET /billing/me`, without anything about paying: plans are bought on the
/// web (ADR-055).
class BillingMe {
  const BillingMe({
    required this.plan,
    required this.wallet,
    this.status = 'active',
    this.periodEnd,
    this.graceEnd,
  });

  factory BillingMe.fromApi(Map<String, Object?> j) {
    final sub = _map(j['subscription']);
    final wallet = CreditWallet.fromApi(_map(j['wallet']));
    return BillingMe(
      plan: _s(j['plan']),
      wallet: wallet,
      status: sub.isEmpty ? 'active' : _s(sub['status']),
      periodEnd: _date(sub['current_period_end']) ?? wallet.periodEnd,
      graceEnd: _date(sub['grace_ends_at']),
    );
  }

  final String plan, status;
  final CreditWallet wallet;
  final DateTime? periodEnd, graceEnd;
}

/// What one AI action costs (`ai_actions` of `GET /billing/plans`).
class AiPrice {
  const AiPrice({
    required this.action,
    required this.shortCost,
    required this.longCost,
    required this.longThreshold,
    required this.maxChars,
  });

  factory AiPrice.fromApi(Map<String, Object?> j) => AiPrice(
    action: _s(j['code']),
    shortCost: _i(j['short_cost']),
    longCost: _i(j['long_cost']),
    longThreshold: _i(j['long_threshold_chars']),
    maxChars: _i(j['max_input_chars']),
  );

  final String action;
  final int shortCost, longCost, longThreshold, maxChars;

  /// The cost to show first; the server decides the real one.
  int costFor(int chars) => chars > longThreshold ? longCost : shortCost;
}

class CreditTx {
  const CreditTx({
    required this.id,
    required this.kind,
    required this.amount,
    this.reason = '',
    this.createdAt,
  });

  factory CreditTx.fromApi(Map<String, Object?> j) => CreditTx(
    id: '${j['id']}',
    kind: _s(j['kind']),
    amount: _i(j['amount']),
    reason: _s(j['reason']),
    createdAt: _date(j['created_at']),
  );

  final String id, kind, reason;
  final int amount;
  final DateTime? createdAt;
}

abstract interface class BillingRepository {
  Future<BillingMe> me();
  Future<List<AiPrice>> aiPrices();

  /// Newest first; the page's cursor is the next page number.
  Future<MarketPage<CreditTx>> creditTransactions(int page);
}

class ApiBillingRepository implements BillingRepository {
  const ApiBillingRepository(this._api);
  final ApiClient _api;

  static const _pageSize = 20;

  @override
  Future<BillingMe> me() =>
      _api.get('/billing/me', decode: (d) => BillingMe.fromApi(_map(d)));

  @override
  Future<List<AiPrice>> aiPrices() => _api.get(
    '/billing/plans',
    decode: (d) => [
      for (final a in _map(d)['ai_actions'] as List? ?? const [])
        AiPrice.fromApi(_map(a)),
    ],
  );

  @override
  Future<MarketPage<CreditTx>> creditTransactions(int page) => _api.get(
    '/billing/credits/transactions',
    query: {'page': page, 'size': _pageSize, 'order': 'desc'},
    decode: (d) {
      final m = _map(d);
      final items = [
        for (final t in m['items'] as List? ?? const [])
          CreditTx.fromApi(_map(t)),
      ];
      final more = items.isNotEmpty && page * _pageSize < _i(m['total']);
      return MarketPage(items, nextCursor: more ? '${page + 1}' : null);
    },
  );
}

/// Sample data (no backend configured).
class PreviewBillingRepository implements BillingRepository {
  @override
  Future<BillingMe> me() async => BillingMe(
    plan: 'free',
    periodEnd: DateTime(2026, 12, 18),
    wallet: CreditWallet(
      balance: 120,
      periodUsed: 30,
      periodEnd: DateTime(2026, 12, 18),
    ),
  );

  @override
  Future<List<AiPrice>> aiPrices() async => const [
    AiPrice(
      action: 'job_brief_optimize',
      shortCost: 5,
      longCost: 10,
      longThreshold: 2000,
      maxChars: 5000,
    ),
  ];

  @override
  Future<MarketPage<CreditTx>> creditTransactions(int page) async =>
      MarketPage([
        CreditTx(
          id: '2',
          kind: 'hold',
          amount: -5,
          reason: 'job_brief_optimize',
          createdAt: DateTime(2026, 11, 18, 9, 30),
        ),
        CreditTx(
          id: '1',
          kind: 'grant',
          amount: 150,
          createdAt: DateTime(2026, 11, 18, 8),
        ),
      ]);
}
