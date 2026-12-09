import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_shadows.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/config/theme/ref_tokens.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/store_purchase_notice.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/app_text.dart';
import '../../../shared/widgets/async_view.dart';
import '../../../shared/widgets/ref_widgets.dart';
import '../data/orders_preview.dart';
import '../data/orders_store.dart';
import '../providers/orders_providers.dart';
import 'widgets/order_ref_ui.dart';
import '../../../core/config/app_prefs.dart';

/// Purchases and sales with their current escrow state.
class MyOrdersScreen extends ConsumerStatefulWidget {
  const MyOrdersScreen({super.key});

  @override
  ConsumerState<MyOrdersScreen> createState() => _MyOrdersScreenState();
}

class _MyOrdersScreenState extends ConsumerState<MyOrdersScreen> {
  OrderRole _role = OrderRole.buyer;
  Future<void>? _loading;

  OrdersStore get _orders => ref.read(ordersStoreProvider);

  @override
  void initState() {
    super.initState();
    _loading = _orders.refresh(_role);
  }

  void _load() {
    final loading = _orders.refresh(_role);
    setState(() {
      _loading = loading;
    });
  }

  @override
  Widget build(BuildContext context) {
    final s = RefTokens.scale(context, frame: 424);
    return Scaffold(
      backgroundColor: AppColors.surfaceSecondary,
      body: SafeArea(
        child: Align(
          alignment: Alignment.topCenter,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: RefTokens.maxWidth),
            child: ListenableBuilder(
              listenable: ref.watch(ordersStoreProvider),
              builder: (context, _) {
                final list = _orders.mine(_role);
                return ListView(
                  padding: EdgeInsets.fromLTRB(18 * s, 2 * s, 18 * s, 16 * s),
                  children: [
                    OrderPageHeader(
                      title: tr('Đơn hàng của tôi', 'My orders'),
                      scale: s,
                      fallback: RouteNames.profile,
                    ),
                    SizedBox(height: 13 * s),
                    FractionallySizedBox(
                      widthFactor: .74,
                      alignment: Alignment.centerLeft,
                      child: Row(
                        children: [
                          Expanded(
                            child: _roleTab(
                              OrderRole.buyer,
                              tr('Đã mua', 'Bought'),
                            ),
                          ),
                          SizedBox(width: 6 * s),
                          Expanded(
                            child: _roleTab(
                              OrderRole.seller,
                              tr('Đã bán', 'Sold'),
                            ),
                          ),
                        ],
                      ),
                    ),
                    SizedBox(height: 13 * s),
                    if (list.isEmpty)
                      FutureBuilder(
                        future: _loading,
                        builder: (context, snap) => switch (snap) {
                          AsyncSnapshot(
                            connectionState: ConnectionState.waiting,
                          ) =>
                            const Padding(
                              padding: EdgeInsets.all(24),
                              child: Center(child: CircularProgressIndicator()),
                            ),
                          AsyncSnapshot(:final error?) => Column(
                            children: [
                              AppText.body(errorText(error)),
                              TextButton(
                                onPressed: _load,
                                child: Text(tr('Thử lại', 'Try again')),
                              ),
                            ],
                          ),
                          _ => _Empty(_role, scale: s),
                        },
                      )
                    else ...[
                      const _EscrowNotice(),
                      SizedBox(height: 14 * s),
                      for (final (i, order) in list.indexed) ...[
                        if (i > 0) SizedBox(height: 7 * s),
                        _OrderCard(order, scale: s, key: ValueKey(order.id)),
                      ],
                    ],
                  ],
                );
              },
            ),
          ),
        ),
      ),
    );
  }

  Widget _roleTab(OrderRole role, String label) {
    final selected = _role == role;
    return Semantics(
      selected: selected,
      child: TextButton(
        onPressed: () {
          _role = role;
          _load();
        },
        style: TextButton.styleFrom(
          backgroundColor: selected ? AppColors.primary : RefTokens.tagBg,
          foregroundColor: selected ? AppColors.surface : RefTokens.ink,
          minimumSize: const Size(0, 44),
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
          textStyle: AppTypography.labelLG.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
        child: Text(label, textAlign: TextAlign.center),
      ),
    );
  }
}

class _EscrowNotice extends StatelessWidget {
  const _EscrowNotice();

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: RefTokens.panelBg,
      borderRadius: AppRadius.cardMD,
    ),
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
      child: Row(
        children: [
          const Icon(
            Icons.verified_user_outlined,
            size: 28,
            color: AppColors.primary,
          ),
          const SizedBox(width: 12),
          Expanded(
            child: AppText.body(
              tr(
                'Tiền được giữ trung gian đến khi người mua xác nhận hoặc hết hạn khiếu nại.',
                'The money is held until the buyer confirms or the claim period ends.',
              ),
              color: RefTokens.ink,
            ),
          ),
        ],
      ),
    ),
  );
}

class _OrderCard extends StatelessWidget {
  const _OrderCard(this.order, {super.key, required this.scale});
  final Order order;
  final double scale;

  @override
  Widget build(BuildContext context) {
    final s = scale;
    final asset = order.asset;
    final (label, icon) = switch (order.status) {
      OrderStatus.completed => (
        tr('Hoàn thành', 'Completed'),
        Icons.check_circle_outline_rounded,
      ),
      OrderStatus.claimWindow => (
        tr('Chờ xác nhận', 'Awaiting confirmation'),
        Icons.shield_outlined,
      ),
      OrderStatus.awaitingPayment ||
      OrderStatus.refundPending => (null, Icons.schedule_rounded),
      OrderStatus.disputed => (null, Icons.error_outline_rounded),
      OrderStatus.refunded => (null, Icons.undo_rounded),
      OrderStatus.expired => (null, Icons.timer_off_outlined),
      OrderStatus.cancelled => (null, Icons.cancel_outlined),
    };
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: AppRadius.cardMD,
        boxShadow: AppShadows.card,
      ),
      child: Material(
        color: AppColors.surface,
        shape: RoundedRectangleBorder(
          borderRadius: AppRadius.cardMD,
          side: BorderSide(color: RefTokens.cardBorder),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => context.push(RouteNames.orderDetailPath(order.id)),
          child: Padding(
            padding: EdgeInsets.fromLTRB(12 * s, 9 * s, 9 * s, 9 * s),
            child: Row(
              children: [
                KindTile(asset.kind.icon, asset.kind.accent, size: 54 * s),
                SizedBox(width: 20 * s),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      AppText(
                        asset.title,
                        maxLines: 2,
                        color: RefTokens.ink,
                        weight: FontWeight.w700,
                        style: AppTypography.sized(
                          16,
                          base: AppTypography.labelLG,
                        ).copyWith(height: 1.17),
                      ),
                      SizedBox(height: 3 * s),
                      AppText.body(
                        '${order.role == OrderRole.buyer ? tr('Người bán', 'Seller') : tr('Người mua', 'Buyer')}: '
                        '${order.counterpart}',
                        maxLines: 2,
                        color: RefTokens.cardMeta,
                      ),
                      SizedBox(height: 4 * s),
                      Wrap(
                        spacing: 20 * s,
                        runSpacing: 5 * s,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          AppText.price(formatVnd(order.amountVnd)),
                          OrderStatusChip(
                            order.status,
                            label: label,
                            icon: icon,
                            foregroundColor:
                                order.status == OrderStatus.claimWindow
                                ? AppColors.primary
                                : null,
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                SizedBox(width: 8 * s),
                Icon(
                  Icons.chevron_right_rounded,
                  size: 21,
                  color: RefTokens.ink,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Empty extends StatelessWidget {
  const _Empty(this.role, {required this.scale});
  final OrderRole role;
  final double scale;

  @override
  Widget build(BuildContext context) {
    final s = scale;
    final buyer = role == OrderRole.buyer;
    return Padding(
      padding: EdgeInsets.fromLTRB(4 * s, 24 * s, 4 * s, 48 * s),
      child: Column(
        children: [
          Icon(
            Icons.receipt_long_outlined,
            size: 40 * s,
            color: RefTokens.hint,
          ),
          SizedBox(height: 13 * s),
          Text(
            buyer
                ? tr('Chưa có đơn mua nào', 'No purchases yet')
                : tr('Chưa có đơn bán nào', 'No sales yet'),
            textAlign: TextAlign.center,
            style: RefTokens.text(14, weight: FontWeight.w700),
          ),
          SizedBox(height: 5 * s),
          Text(
            buyer
                ? (storeBuildOf(context)
                      ? tr(
                          'Đơn của bạn sẽ hiện ở đây.',
                          'Your orders will show here.',
                        )
                      : tr(
                          'Mua tài sản trên Marketplace, đơn sẽ hiện ở đây ngay khi tạo.',
                          'Buy an asset on the Marketplace and the order shows here right away.',
                        ))
                : tr(
                    'Khi có người mua tài sản của bạn, đơn sẽ hiện ở đây.',
                    'When someone buys your asset, the order shows here.',
                  ),
            textAlign: TextAlign.center,
            style: RefTokens.text(12.5, color: RefTokens.muted, height: 1.5),
          ),
          if (buyer && !storeBuildOf(context)) ...[
            SizedBox(height: 17 * s),
            RefOutlinedButton(
              label: tr('Mở Marketplace', 'Open Marketplace'),
              scale: s,
              onPressed: () => context.push(RouteNames.marketplace),
            ),
          ],
        ],
      ),
    );
  }
}
