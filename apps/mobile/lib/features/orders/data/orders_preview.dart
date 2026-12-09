// vi-only-file: enums are translated (label getters); the rest is preview demo data.
import 'package:flutter/material.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../marketplace/data/marketplace_preview.dart';
import '../../../core/network/api_exception.dart';
import 'orders_store.dart';
import '../../../core/config/app_prefs.dart';

/// `Order.status` of escrow-service.
enum OrderStatus {
  awaitingPayment('Chờ thanh toán', OrderTone.progress, 0),
  claimWindow('Đã thanh toán, đang bảo chứng', OrderTone.info, 1),
  disputed('Đang khiếu nại', OrderTone.warn, 1),
  completed('Hoàn tất', OrderTone.success, 2),
  refundPending('Đang hoàn tiền', OrderTone.warn, 2),
  refunded('Đã hoàn tiền', OrderTone.neutral, 2),
  expired('Hết hạn thanh toán', OrderTone.neutral, 0),
  cancelled('Đã huỷ', OrderTone.neutral, 0);

  const OrderStatus(this._label, this.tone, this.step);
  final String _label;
  String get label => tr(_label, switch (this) {
    awaitingPayment => 'Awaiting payment',
    claimWindow => 'Paid, money held',
    disputed => 'In dispute',
    completed => 'Completed',
    refundPending => 'Refund pending',
    refunded => 'Refunded',
    expired => 'Payment expired',
    cancelled => 'Cancelled',
  });
  final OrderTone tone;

  /// 0 payment · 1 in escrow (download open) · 2 settled.
  final int step;

  bool get ended => this == expired || this == cancelled;
}

enum OrderTone {
  progress,
  info,
  warn,
  success,
  neutral;

  // Getters: the neutral tone follows light/dark mode.
  Color get foreground => switch (this) {
    progress => AppColors.primary,
    info => AppColors.sky,
    warn => AppColors.tone(const Color(0xFF8A5300), const Color(0xFFFBBF24)),
    success => AppColors.tone(const Color(0xFF08734B), const Color(0xFF34D399)),
    neutral => AppColors.textSecondary,
  };

  Color get background => switch (this) {
    progress => AppColors.tone(
      const Color(0xFFEAF1FF),
      const Color(0xFF10204A),
    ),
    info => AppColors.tone(const Color(0xFFE6F4FB), const Color(0xFF0B2A3A)),
    warn => AppColors.tone(const Color(0xFFFFF4DC), const Color(0xFF3A2A0A)),
    success => AppColors.verifiedBg,
    neutral => AppColors.surfaceSecondary,
  };
}

enum OrderRole { buyer, seller }

/// VietQR transfer the buyer makes (`QRPayment`).
class QrPayment {
  const QrPayment({
    required this.bank,
    required this.accountNo,
    required this.accountName,
    required this.amountVnd,
    required this.content,
    required this.expiresAt,
    this.qrUrl,
  });
  final String bank;
  final String accountNo;
  final String accountName;
  final int amountVnd;

  /// Transfer note; the order code, matched automatically.
  final String content;
  final DateTime expiresAt;

  /// The provider's VietQR image; the demo draws a sample code.
  final String? qrUrl;
}

/// One hash-chained status change (`OrderTimeline.events`).
class OrderEvent {
  const OrderEvent(this.to, this.actor, this.at, {this.anchorTx});
  final OrderStatus to;
  final String actor;
  final DateTime at;

  /// Avalanche tx that anchors the chain; null until the next anchor batch.
  final String? anchorTx;
}

/// A post-release claim on a completed order (ADR-053).
class OrderClaim {
  const OrderClaim({
    required this.status,
    required this.requestedVnd,
    required this.createdAt,
    this.approvedVnd,
  });

  /// OPEN, UPHELD, REJECTED or WITHDRAWN.
  final String status;
  final int requestedVnd;
  final int? approvedVnd;
  final DateTime createdAt;
}

/// What the buyer of a completed order may still claim (ADR-053).
class PostRelease {
  const PostRelease({
    required this.available,
    required this.deadline,
    required this.claimDays,
    required this.maxAmountVnd,
    this.blocked = '',
    this.claim,
  });

  final bool available;

  /// RAIL, EXPIRED, NO_HOLDBACK, or empty.
  final String blocked;
  final DateTime deadline;
  final int claimDays, maxAmountVnd;
  final OrderClaim? claim;
}

class Order {
  Order({
    required this.id,
    required this.code,
    required this.asset,
    required this.role,
    required this.counterpart,
    required this.createdAt,
    required this.status,
    this.payment,
    this.fundedAt,
    this.completedAt,
    this.caseNo,
    this.chatId,
    this.claimWindowEnds,
    this.paymentRail = 'FIAT_QR',
    this.licenseTier,
    this.projectName,
    this.postRelease,
    this.postReleaseClaimDays = 0,
    this.postReleaseClaims = false,
    List<OrderEvent>? events,
  }) : events = events ?? [];

  final String id;
  final String code;
  final MarketAsset asset;
  final OrderRole role;

  /// Seller for a purchase, buyer for a sale.
  final String counterpart;
  final DateTime createdAt;
  OrderStatus status;
  QrPayment? payment;
  DateTime? fundedAt;
  DateTime? completedAt;
  String? caseNo;

  /// Existing conversation with [counterpart], when one is seeded.
  final String? chatId;
  final List<OrderEvent> events;

  /// The server's end of the claim window; the demo counts 7 days.
  final DateTime? claimWindowEnds;

  final String paymentRail;

  /// The license bought (ADR-050); null on an order from before tiers.
  final String? licenseTier;
  final String? projectName;

  /// Only for the buyer of a completed order.
  PostRelease? postRelease;

  /// Days after completion a problem can be reported (server config).
  final int postReleaseClaimDays;
  final bool postReleaseClaims;

  /// Whether a problem can still be reported after confirming.
  bool get claimsAfterRelease => postReleaseClaims || paymentRail == 'FIAT_QR';

  String get licenseLabel => switch (licenseTier) {
    'personal' => AssetLicense.personal.label,
    'commercial' => AssetLicense.commercial.label,
    'extended' => AssetLicense.extended.label,
    _ => asset.license.label,
  };

  static const claimWindowDays = 7;
  int get amountVnd => asset.priceVnd;
  DateTime? get claimWindowEndsAt =>
      claimWindowEnds ?? fundedAt?.add(const Duration(days: claimWindowDays));
}

/// The demo's orders, kept on this device (no backend configured).
class OrdersPreview extends OrdersStore {
  OrdersPreview({DateTime Function()? clock}) : _clock = clock ?? DateTime.now {
    _orders.addAll(_samples(now));
  }

  final DateTime Function() _clock;
  final _orders = <Order>[];
  int _next = 0;

  @override
  DateTime get now => _clock();

  /// The demo always offers the simulated transfer.
  @override
  bool get sandbox => true;

  @override
  Future<void> refresh(OrderRole role) async {}

  @override
  Future<Order> load(String id) async =>
      find(id) ?? (throw ApiException.of(404, 'NOT_FOUND'));

  @override
  Future<Uri?> downloadLink(Order order) async => null;

  /// Payment window of a new VietQR order.
  static const paymentWindow = Duration(minutes: 15);

  @override
  List<Order> mine(OrderRole role) => [
    for (final o in _orders)
      if (o.role == role) o,
  ]..sort((a, b) => b.createdAt.compareTo(a.createdAt));

  @override
  Order? find(String? id) => _orders.where((o) => o.id == id).firstOrNull;

  /// Open order the buyer still has on [asset], so Buy resumes it.
  @override
  Order? openFor(MarketAsset asset) => _orders
      .where(
        (o) =>
            o.role == OrderRole.buyer &&
            o.asset.id == asset.id &&
            o.status == OrderStatus.awaitingPayment,
      )
      .firstOrNull;

  @override
  Future<Order> create(MarketAsset asset) async {
    final code = _codes[_next % _codes.length];
    final order = Order(
      id: 'new-${_next++}',
      code: code,
      asset: asset,
      role: OrderRole.buyer,
      counterpart: asset.seller,
      createdAt: now,
      status: OrderStatus.awaitingPayment,
      chatId: asset.id == 'a1' ? 'devstudio' : null,
      payment: QrPayment(
        bank: 'MB Bank',
        accountNo: '0801 2846 1937',
        accountName: 'CONG TY TNHH PROVA',
        amountVnd: asset.priceVnd,
        content: code,
        expiresAt: now.add(paymentWindow),
      ),
      events: [OrderEvent(OrderStatus.awaitingPayment, 'Bạn', now)],
    );
    _orders.add(order);
    notifyListeners();
    return order;
  }

  /// Expires an unpaid order whose window has passed; true when it changed.
  @override
  bool expireIfDue(Order order) {
    final due = order.payment?.expiresAt;
    if (order.status != OrderStatus.awaitingPayment ||
        due == null ||
        now.isBefore(due)) {
      return false;
    }
    _move(order, OrderStatus.expired, 'Hệ thống');
    return true;
  }

  @override
  Future<void> cancel(Order order) async =>
      _move(order, OrderStatus.cancelled, 'Bạn');

  /// Sandbox only: what the bank webhook does when the transfer lands.
  @override
  Future<void> simulatePaid(Order order) async {
    order.fundedAt = now;
    _move(order, OrderStatus.claimWindow, 'Ngân hàng (giả lập)');
  }

  @override
  Future<void> confirm(Order order) async {
    order.completedAt = now;
    order.postRelease = PostRelease(
      available: true,
      deadline: now.add(const Duration(days: 14)),
      claimDays: 14,
      maxAmountVnd: order.amountVnd ~/ 10,
    );
    _move(order, OrderStatus.completed, 'Bạn');
  }

  @override
  Future<void> dispute(
    Order order, {
    required String category,
    required String reason,
  }) async {
    assert(reason.trim().length >= 10);
    order.caseNo = 'DSP-${order.code.substring(3, 8)}';
    _move(order, OrderStatus.disputed, 'Bạn');
  }

  @override
  Future<void> claim(
    Order order, {
    required String category,
    required String reason,
    required int requestedVnd,
  }) async {
    final current = order.postRelease!;
    order
      ..caseNo = 'DSP-${order.code.substring(3, 8)}'
      ..postRelease = PostRelease(
        available: false,
        deadline: current.deadline,
        claimDays: current.claimDays,
        maxAmountVnd: current.maxAmountVnd,
        claim: OrderClaim(
          status: 'OPEN',
          requestedVnd: requestedVnd,
          createdAt: now,
        ),
      );
    notifyListeners();
  }

  @override
  Future<String?> openCaseNo(Order order, String kind) async => order.caseNo;

  void _move(Order order, OrderStatus to, String actor) {
    order.status = to;
    order.events.add(OrderEvent(to, actor, now));
    notifyListeners();
  }

  static const _codes = ['FDA4HQ7XNV', 'FDAM3T8KPW', 'FDA9RZC2LE'];

  static List<Order> _samples(DateTime now) {
    MarketAsset asset(String id) =>
        MarketplacePreview.assets.firstWhere((a) => a.id == id);
    final paid = now.subtract(const Duration(days: 2, hours: 3, minutes: 41));
    final sold = now.subtract(const Duration(days: 1, hours: 6, minutes: 12));
    return [
      Order(
        id: 'o1',
        code: 'FDA7K2Q9MX',
        asset: asset('a2'),
        role: OrderRole.buyer,
        counterpart: 'Pixel Hub',
        createdAt: paid.subtract(const Duration(minutes: 4)),
        status: OrderStatus.claimWindow,
        fundedAt: paid,
        events: [
          OrderEvent(
            OrderStatus.awaitingPayment,
            'Bạn',
            paid.subtract(const Duration(minutes: 4)),
            anchorTx: '0x9f3c41d27ab08e55c1',
          ),
          OrderEvent(
            OrderStatus.claimWindow,
            'Ngân hàng',
            paid,
            anchorTx: '0x51e8a0b6c94d2f7a03',
          ),
        ],
      ),
      Order(
        id: 'o2',
        code: 'FDAW8N3CJT',
        asset: asset('a5'),
        role: OrderRole.buyer,
        counterpart: 'AutoFlow',
        createdAt: now.subtract(const Duration(days: 11)),
        status: OrderStatus.completed,
        fundedAt: now.subtract(const Duration(days: 11)),
        completedAt: now.subtract(const Duration(days: 9, hours: 2)),
        events: [
          OrderEvent(
            OrderStatus.awaitingPayment,
            'Bạn',
            now.subtract(const Duration(days: 11, minutes: 6)),
            anchorTx: '0x2b7d90ce1f4a6683ed',
          ),
          OrderEvent(
            OrderStatus.claimWindow,
            'Ngân hàng',
            now.subtract(const Duration(days: 11)),
            anchorTx: '0x2b7d90ce1f4a6683ed',
          ),
          OrderEvent(
            OrderStatus.completed,
            'Bạn',
            now.subtract(const Duration(days: 9, hours: 2)),
            anchorTx: '0xc06a3e17b85d94f212',
          ),
        ],
      ),
      Order(
        id: 'o3',
        code: 'FDAE5PL7RB',
        asset: asset('a4'),
        role: OrderRole.buyer,
        counterpart: 'Linh Đào',
        createdAt: now.subtract(const Duration(days: 4)),
        status: OrderStatus.disputed,
        fundedAt: now.subtract(const Duration(days: 4)),
        caseNo: 'DSP-E5PL7',
        chatId: 'linhdao',
        events: [
          OrderEvent(
            OrderStatus.claimWindow,
            'Ngân hàng',
            now.subtract(const Duration(days: 4)),
            anchorTx: '0x7a14fd2093be6c58a1',
          ),
          OrderEvent(
            OrderStatus.disputed,
            'Bạn',
            now.subtract(const Duration(days: 1, hours: 9)),
          ),
        ],
      ),
      Order(
        id: 'o4',
        code: 'FDAJ6V2YQD',
        asset: asset('a9'),
        role: OrderRole.buyer,
        counterpart: 'AutoFlow',
        createdAt: now.subtract(const Duration(days: 17)),
        status: OrderStatus.expired,
        events: [
          OrderEvent(
            OrderStatus.awaitingPayment,
            'Bạn',
            now.subtract(const Duration(days: 17)),
          ),
          OrderEvent(
            OrderStatus.expired,
            'Hệ thống',
            now.subtract(const Duration(days: 17)).add(paymentWindow),
          ),
        ],
      ),
      Order(
        id: 'o5',
        code: 'FDAU4G8MZS',
        asset: asset('a3'),
        role: OrderRole.seller,
        counterpart: 'Lê Hoàng Yến',
        createdAt: sold,
        status: OrderStatus.claimWindow,
        fundedAt: sold,
        events: [
          OrderEvent(
            OrderStatus.claimWindow,
            'Ngân hàng',
            sold,
            anchorTx: '0xe43b9a71d06c25f8b4',
          ),
        ],
      ),
      Order(
        id: 'o6',
        code: 'FDAH2X9TKC',
        asset: asset('a3'),
        role: OrderRole.seller,
        counterpart: 'Phạm Gia Huy',
        createdAt: now.subtract(const Duration(days: 23)),
        status: OrderStatus.completed,
        fundedAt: now.subtract(const Duration(days: 23)),
        completedAt: now.subtract(const Duration(days: 16)),
        events: [
          OrderEvent(
            OrderStatus.claimWindow,
            'Ngân hàng',
            now.subtract(const Duration(days: 23)),
            anchorTx: '0x18cd5e2fa97b30d641',
          ),
          OrderEvent(
            OrderStatus.completed,
            'Hệ thống',
            now.subtract(const Duration(days: 16)),
            anchorTx: '0x6f02b8d34e1ca97520',
          ),
        ],
      ),
    ];
  }
}
