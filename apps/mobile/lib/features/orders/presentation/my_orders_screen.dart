import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_typography.dart';
import '../../../core/config/theme/ref_tokens.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/ref_widgets.dart';
import '../../marketplace/presentation/widgets/asset_thumb.dart';
import '../data/orders_preview.dart';
import 'widgets/order_ref_ui.dart';

/// Purchases and sales with their escrow state (web: MyOrdersView), on the
/// Home template: category chips as the Đã mua / Đã bán tabs, cards in the
/// product card frame.
class MyOrdersScreen extends StatefulWidget {
  const MyOrdersScreen({super.key, required this.orders});
  final OrdersPreview orders;

  @override
  State<MyOrdersScreen> createState() => _MyOrdersScreenState();
}

class _MyOrdersScreenState extends State<MyOrdersScreen> {
  OrderRole _role = OrderRole.buyer;

  @override
  Widget build(BuildContext context) {
    final s = RefTokens.scale(context);
    return ListenableBuilder(
      listenable: widget.orders,
      builder: (context, _) {
        final list = widget.orders.mine(_role);
        return RefOrderScaffold(
          scale: s,
          title: 'Đơn hàng của tôi',
          fallback: RouteNames.profile,
          children: [
            Row(children: [
              for (final (i, (role, label, width)) in const [
                (OrderRole.buyer, 'Đã mua', 86.0),
                (OrderRole.seller, 'Đã bán', 83.0),
              ].indexed) ...[
                if (i > 0) SizedBox(width: 8 * s),
                RefChip(
                    label: label,
                    width: width,
                    selected: _role == role,
                    scale: s,
                    onTap: () => setState(() => _role = role)),
              ],
            ]),
            SizedBox(height: 17 * s),
            if (list.isEmpty)
              _Empty(_role, scale: s)
            else ...[
              Text(
                  'Tiền được giữ trung gian đến khi người mua xác nhận hoặc '
                  'hết hạn khiếu nại.',
                  style:
                      RefTokens.text(12, color: RefTokens.muted, height: 1.5)),
              SizedBox(height: 13 * s),
              for (final (i, order) in list.indexed) ...[
                if (i > 0) SizedBox(height: 10 * s),
                _OrderCard(order, scale: s, key: ValueKey(order.id)),
              ],
            ],
          ],
        );
      },
    );
  }
}

/// One order in the product card frame (border, radius 11, no shadow).
class _OrderCard extends StatelessWidget {
  const _OrderCard(this.order, {super.key, required this.scale});
  final Order order;
  final double scale;

  @override
  Widget build(BuildContext context) {
    final s = scale;
    final asset = order.asset;
    final radius = BorderRadius.circular(11 * s);
    return Material(
      color: Colors.white,
      shape: RoundedRectangleBorder(
          borderRadius: radius,
          side: const BorderSide(color: RefTokens.cardBorder)),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => context.push(RouteNames.orderDetailPath(order.id)),
        child: Padding(
          padding: EdgeInsets.fromLTRB(10 * s, 10 * s, 4 * s, 10 * s),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            ClipRRect(
              borderRadius: radius,
              child: SizedBox(
                  width: 44 * s,
                  height: 44 * s,
                  child: AssetThumb(asset.kind, scale: s * .7)),
            ),
            SizedBox(width: 11 * s),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(asset.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: RefTokens.text(12.5,
                          weight: FontWeight.w600, height: 1.35)),
                  SizedBox(height: 4 * s),
                  Text(
                      '${order.role == OrderRole.buyer ? 'Người bán' : 'Người mua'}: '
                      '${order.counterpart}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: RefTokens.text(12, color: RefTokens.cardMeta)),
                  SizedBox(height: 7 * s),
                  Wrap(
                    spacing: 8 * s,
                    runSpacing: 6 * s,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      Text(formatVnd(order.amountVnd),
                          style: AppTypography.sized(15,
                                  base: AppTypography.price)
                              .copyWith(color: RefTokens.blue, height: 1.4)),
                      OrderBadge(order.status, scale: s),
                    ],
                  ),
                ],
              ),
            ),
            Padding(
              padding: EdgeInsets.only(top: 13 * s),
              child: Icon(Icons.chevron_right_rounded,
                  size: 17 * s, color: RefTokens.muted),
            ),
          ]),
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
      child: Column(children: [
        Icon(Icons.receipt_long_outlined, size: 40 * s, color: RefTokens.hint),
        SizedBox(height: 13 * s),
        Text(buyer ? 'Chưa có đơn mua nào' : 'Chưa có đơn bán nào',
            textAlign: TextAlign.center,
            style: RefTokens.text(14, weight: FontWeight.w700)),
        SizedBox(height: 5 * s),
        Text(
            buyer
                ? 'Mua tài sản trên Marketplace, đơn sẽ hiện ở đây ngay khi tạo.'
                : 'Khi có người mua tài sản của bạn, đơn sẽ hiện ở đây.',
            textAlign: TextAlign.center,
            style: RefTokens.text(12.5, color: RefTokens.muted, height: 1.5)),
        if (buyer) ...[
          SizedBox(height: 17 * s),
          RefOutlinedButton(
              label: 'Mở Marketplace',
              scale: s,
              onPressed: () => context.push(RouteNames.marketplace)),
        ],
      ]),
    );
  }
}
