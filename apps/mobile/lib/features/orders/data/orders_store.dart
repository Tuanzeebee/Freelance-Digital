import 'package:flutter/foundation.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../cases/data/cases_repository.dart' show caseClosed;
import '../../jobs/data/jobs_repository.dart';
import '../../marketplace/data/market_repository.dart';
import '../../marketplace/data/marketplace_preview.dart';
import 'orders_preview.dart';
import '../../../core/config/app_prefs.dart';

/// The buyer's and seller's orders (escrow-service, ADR-004/011): the
/// screens read the cached lists and await the writes. VietQR is the only
/// rail on mobile (real money); the crypto rail stays a web demo.
abstract class OrdersStore extends ChangeNotifier {
  DateTime get now;

  /// The payment provider is in test mode: show "simulate payment".
  bool get sandbox;

  List<Order> mine(OrderRole role);

  /// Reads [role]'s orders again (the first read of a list too).
  Future<void> refresh(OrderRole role);
  Order? find(String? id);

  /// The order as the server has it now, with its timeline.
  Future<Order> load(String id);

  /// An unpaid order the buyer still has on [asset], so Buy resumes it.
  Order? openFor(MarketAsset asset);
  Future<Order> create(MarketAsset asset);

  /// An unpaid order whose window passed; true when it changed.
  bool expireIfDue(Order order);
  Future<void> cancel(Order order);
  Future<void> simulatePaid(Order order);
  Future<void> confirm(Order order);
  Future<void> dispute(
    Order order, {
    required String category,
    required String reason,
  });

  /// A problem reported after completion (ADR-053).
  Future<void> claim(
    Order order, {
    required String category,
    required String reason,
    required int requestedVnd,
  });

  /// The open case of [kind] on [order], once escrow's event has opened it.
  Future<String?> openCaseNo(Order order, String kind);

  /// A one-off download link for a bought asset; null in the demo.
  Future<Uri?> downloadLink(Order order);
}

/// VietQR bank BINs → the name a buyer looks for in their banking app.
const vietQrBanks = {
  '970422': 'MB Bank',
  '970436': 'Vietcombank',
  '970415': 'VietinBank',
  '970418': 'BIDV',
  '970407': 'Techcombank',
  '970416': 'ACB',
  '970432': 'VPBank',
  '970423': 'TPBank',
  '970403': 'Sacombank',
  '970405': 'Agribank',
};

OrderStatus orderStatusFromApi(String v) => switch (v) {
  'CLAIM_WINDOW' => OrderStatus.claimWindow,
  'DISPUTED' => OrderStatus.disputed,
  'COMPLETED' => OrderStatus.completed,
  'REFUND_PENDING' => OrderStatus.refundPending,
  'REFUNDED' => OrderStatus.refunded,
  'EXPIRED' => OrderStatus.expired,
  'CANCELLED' => OrderStatus.cancelled,
  _ => OrderStatus.awaitingPayment,
};

Map<String, Object?> _map(Object? v) =>
    v is Map ? v.cast<String, Object?>() : const {};
String _s(Object? v) => v is String ? v : '';
int _i(Object? v) => v is num ? v.toInt() : int.tryParse('$v') ?? 0;
DateTime? _t(Object? v) => v is String ? DateTime.tryParse(v)?.toLocal() : null;

class ApiOrdersStore extends OrdersStore {
  ApiOrdersStore(
    this._api, {
    required this.accountId,
    DateTime Function()? clock,
  }) : _clock = clock ?? DateTime.now;

  final ApiClient _api;

  /// The signed-in account: decides buyer or seller on an order.
  final String accountId;
  final DateTime Function() _clock;
  final _orders = <String, Order>{};
  final _lists = <OrderRole, List<String>>{};
  final _assets = <String, MarketAsset>{};
  final _names = <String, String>{};
  final _cases = <String, String>{};
  bool _sandbox = false;
  bool _methodsRead = false;

  @override
  DateTime get now => _clock();

  @override
  bool get sandbox => _sandbox;

  @override
  List<Order> mine(OrderRole role) => [
    for (final id in _lists[role] ?? const <String>[]) ?_orders[id],
  ];

  @override
  Order? find(String? id) => _orders[id];

  Future<void> _readMethods() async {
    if (_methodsRead) return;
    _methodsRead = true;
    try {
      _sandbox = await _api.get(
        '/orders/payment-methods',
        decode: (d) => _map(d)['sandbox'] == true,
      );
    } on ApiException {
      _sandbox = false;
    }
  }

  /// Asset details (kind, cover) and the other side's name; a listing that
  /// is gone keeps the order's title.
  Future<void> _fill(Iterable<Map<String, Object?>> raws) async {
    final assetIds = {
      for (final r in raws) _s(r['asset_id']),
    }.where((id) => id.isNotEmpty && !_assets.containsKey(id));
    await Future.wait([
      for (final id in assetIds)
        _api
            .get(
              '/assets/${Uri.encodeComponent(id)}',
              decode: (d) => marketAssetFromApi(_map(d), origin: _api.origin),
            )
            .then((a) => _assets[id] = a)
            .catchError(
              (Object _) => MarketAsset(
                id: id,
                title: '',
                kind: AssetKind.sourceCode,
                license: AssetLicense.personal,
                priceVnd: 0,
                tags: const [],
                seller: '',
                listedAt: DateTime.fromMillisecondsSinceEpoch(0),
              ),
            ),
    ]);
    final people =
        {
          for (final r in raws) ...[_s(r['buyer_id']), _s(r['seller_id'])],
        }.where(
          (id) => id.isNotEmpty && id != accountId && !_names.containsKey(id),
        );
    if (people.isNotEmpty) {
      final cards = await fetchProfileCards(
        _api,
        people.toList(),
      ).catchError((Object _) => const <String, Never>{});
      for (final c in cards.values) {
        _names[c.accountId] = c.displayName ?? c.username;
      }
    }
  }

  Order _order(
    Map<String, Object?> j, {
    String title = '',
    List<OrderEvent>? events,
  }) {
    final id = _s(j['order_id']);
    final buyer = _s(j['buyer_id']) == accountId;
    final assetId = _s(j['asset_id']);
    final known = _assets[assetId];
    final amount = _i(j['amount_vnd']);
    final asset = MarketAsset(
      id: assetId,
      title: known != null && known.title.isNotEmpty ? known.title : title,
      kind: known?.kind ?? AssetKind.sourceCode,
      license: known?.license ?? AssetLicense.personal,
      priceVnd: amount,
      tags: known?.tags ?? const [],
      seller: known?.seller ?? '',
      sellerId: _s(j['seller_id']),
      listedAt: known?.listedAt ?? DateTime.fromMillisecondsSinceEpoch(0),
      onchain: known?.onchain ?? false,
      imageUrls: known?.imageUrls ?? const [],
    );
    final other = buyer ? _s(j['seller_id']) : _s(j['buyer_id']);
    final p = _map(j['payment']);
    final previous = _orders[id];
    final order = Order(
      id: id,
      code: _s(j['order_code']),
      asset: asset,
      role: buyer ? OrderRole.buyer : OrderRole.seller,
      counterpart:
          _names[other] ??
          (buyer ? tr('Người bán', 'Seller') : tr('Người mua', 'Buyer')),
      createdAt: _t(j['created_at']) ?? now,
      status: orderStatusFromApi(_s(j['status'])),
      payment: p['qr_url'] is String
          ? QrPayment(
              bank:
                  vietQrBanks[_s(p['bank_bin'])] ??
                  tr(
                    'Ngân hàng ${_s(p['bank_bin'])}',
                    'Bank ${_s(p['bank_bin'])}',
                  ),
              accountNo: _s(p['account_no']),
              accountName: _s(p['account_name']),
              amountVnd: _i(p['amount_vnd']),
              content: _s(p['content']),
              expiresAt: _t(p['expires_at']) ?? now,
              qrUrl: _s(p['qr_url']),
            )
          : previous?.payment,
      fundedAt: _t(j['funded_at']),
      completedAt: _t(j['completed_at']),
      claimWindowEnds: _t(j['claim_window_ends_at']),
      caseNo: _cases[id] ?? previous?.caseNo,
      events: events ?? previous?.events,
      paymentRail: _s(j['payment_rail']).isEmpty
          ? 'FIAT_QR'
          : _s(j['payment_rail']),
      licenseTier: _s(j['license_tier']).isEmpty ? null : _s(j['license_tier']),
      projectName: _s(j['project_name']).isEmpty ? null : _s(j['project_name']),
      postRelease: _postRelease(j['post_release']),
      postReleaseClaimDays: _i(j['post_release_claim_days']),
      postReleaseClaims: j['post_release_claims'] == true,
    );
    return _orders[id] = order;
  }

  PostRelease? _postRelease(Object? raw) {
    if (raw is! Map) return null;
    final p = _map(raw);
    final c = p['claim'] is Map ? _map(p['claim']) : null;
    return PostRelease(
      available: p['available'] == true,
      blocked: _s(p['blocked']),
      deadline: _t(p['deadline']) ?? now,
      claimDays: _i(p['claim_days']),
      maxAmountVnd: _i(p['max_amount']),
      claim: c == null
          ? null
          : OrderClaim(
              status: _s(c['status']),
              requestedVnd: _i(c['requested_amount']),
              approvedVnd: c['approved_amount'] == null
                  ? null
                  : _i(c['approved_amount']),
              createdAt: _t(c['created_at']) ?? now,
            ),
    );
  }

  @override
  Future<void> refresh(OrderRole role) async {
    await _readMethods();
    final items = await _api.get(
      '/me/orders',
      query: {'role': role.name},
      decode: (d) => [
        for (final it in _map(d)['items'] as List? ?? const []) _map(it),
      ],
    );
    await _fill([for (final it in items) _map(it['order'])]);
    _lists[role] = [
      for (final it in items)
        _order(_map(it['order']), title: _s(it['asset_title'])).id,
    ];
    notifyListeners();
  }

  @override
  Future<Order> load(String id) async {
    await _readMethods();
    final path = '/orders/${Uri.encodeComponent(id)}';
    final raw = await _api.get(path, decode: _map);
    await _fill([raw]);
    final timeline = await _api
        .get(
          '$path/timeline',
          decode: (d) => [
            for (final e in _map(d)['events'] as List? ?? const [])
              OrderEvent(
                orderStatusFromApi(_s(_map(e)['to_status'])),
                _actor(_s(_map(e)['actor'])),
                _t(_map(e)['at']) ?? now,
                anchorTx: _s(_map(e)['anchor_tx']).isEmpty
                    ? null
                    : _s(_map(e)['anchor_tx']),
              ),
          ],
        )
        .catchError((Object _) => <OrderEvent>[]);
    final order = _order(raw, events: timeline);
    if (order.status == OrderStatus.disputed && order.caseNo == null) {
      await _readCase(order);
    }
    notifyListeners();
    return order;
  }

  String _actor(String a) {
    if (a == accountId) return tr('Bạn', 'You');
    return switch (a) {
      'system' || 'scheduler' => tr('Hệ thống', 'System'),
      'bank' || 'webhook' || 'sepay' => tr('Ngân hàng', 'Bank'),
      'staff' || 'moderator' => tr('Quản trị viên', 'Admin'),
      _ => _names[a] ?? tr('Bên kia', 'Other party'),
    };
  }

  Future<void> _readCase(Order order) async {
    final no = await _api
        .get(
          '/me/cases',
          query: {'order_id': order.id},
          decode: (d) => [
            for (final c in _map(d)['cases'] as List? ?? const [])
              _s(_map(c)['case_no']),
          ].firstOrNull,
        )
        .catchError((Object _) => null);
    if (no != null && no.isNotEmpty) {
      _cases[order.id] = no;
      order.caseNo = no;
    }
  }

  @override
  Order? openFor(MarketAsset asset) => mine(OrderRole.buyer)
      .where(
        (o) =>
            o.asset.id == asset.id && o.status == OrderStatus.awaitingPayment,
      )
      .firstOrNull;

  Future<Order> _write(String path, {Object? body}) async {
    final raw = await _api.post(path, body: body, decode: _map);
    await _fill([raw]);
    final order = _order(raw);
    notifyListeners();
    return order;
  }

  @override
  Future<Order> create(MarketAsset asset) async {
    _assets[asset.id] = asset;
    final order = await _write(
      '/orders',
      body: {'asset_id': asset.id, 'payment_method': 'vietqr'},
    );
    _lists[OrderRole.buyer] = [order.id, ...?_lists[OrderRole.buyer]];
    notifyListeners();
    return order;
  }

  @override
  bool expireIfDue(Order order) {
    final due = order.payment?.expiresAt;
    if (order.status != OrderStatus.awaitingPayment ||
        due == null ||
        now.isBefore(due)) {
      return false;
    }
    // The server expires it too; the next read confirms.
    order.status = OrderStatus.expired;
    notifyListeners();
    return true;
  }

  String _o(Order order) => '/orders/${Uri.encodeComponent(order.id)}';

  @override
  Future<void> cancel(Order order) => _write('${_o(order)}/cancel');

  @override
  Future<void> simulatePaid(Order order) async {
    await _api.post(
      '/dev/simulate-payment',
      body: {'order_id': order.id},
      decode: (_) {},
    );
    await load(order.id);
  }

  @override
  Future<void> confirm(Order order) => _write('${_o(order)}/confirm');

  @override
  Future<void> dispute(
    Order order, {
    required String category,
    required String reason,
  }) async {
    final o = await _write(
      '${_o(order)}/dispute',
      body: {'category': category, 'reason': reason},
    );
    await _readCase(o);
    notifyListeners();
  }

  @override
  Future<void> claim(
    Order order, {
    required String category,
    required String reason,
    required int requestedVnd,
  }) async {
    await _write(
      '${_o(order)}/claims',
      body: {
        'category': category,
        'reason': reason,
        'requested_amount': '$requestedVnd',
      },
    );
    await load(order.id);
  }

  @override
  Future<String?> openCaseNo(Order order, String kind) => _api.get(
    '/me/cases',
    query: {'order_id': order.id},
    decode: (d) {
      for (final raw in _map(d)['cases'] as List? ?? const []) {
        final c = _map(raw);
        if (_s(c['kind']) == kind && !caseClosed(_s(c['status']))) {
          return _s(c['case_no']);
        }
      }
      return null;
    },
  );

  @override
  Future<Uri?> downloadLink(Order order) => _api.post(
    '/assets/${Uri.encodeComponent(order.asset.id)}/download',
    decode: (d) => Uri.parse(_s(_map(d)['url'])),
  );
}
