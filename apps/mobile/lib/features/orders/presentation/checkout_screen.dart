import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_typography.dart';
import '../../../core/config/theme/ref_tokens.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/ref_widgets.dart';
import '../../marketplace/data/marketplace_preview.dart';
import '../../marketplace/presentation/widgets/asset_thumb.dart';
import '../data/orders_preview.dart';
import 'widgets/order_ref_ui.dart';
import 'widgets/sample_qr.dart';

/// Pay for an asset by VietQR (web: CheckoutPanel), on the Product detail
/// template. The Fuji wallet rail is off where real users pay (ADR-011).
class CheckoutScreen extends StatefulWidget {
  const CheckoutScreen({super.key, required this.orders, required this.asset});
  final OrdersPreview orders;
  final MarketAsset asset;

  @override
  State<CheckoutScreen> createState() => _CheckoutScreenState();
}

class _CheckoutScreenState extends State<CheckoutScreen> {
  late Order? _order = widget.orders.openFor(widget.asset);
  Timer? _tick;

  OrdersPreview get _orders => widget.orders;

  @override
  void initState() {
    super.initState();
    _watch();
  }

  @override
  void dispose() {
    _tick?.cancel();
    super.dispose();
  }

  /// Ticks the countdown while the order waits for the transfer.
  void _watch() {
    _tick?.cancel();
    if (_order?.status != OrderStatus.awaitingPayment) return;
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      if (_orders.expireIfDue(_order!)) _tick?.cancel();
      setState(() {});
    });
  }

  void _create() {
    setState(() => _order = _orders.create(widget.asset));
    _watch();
  }

  void _cancel() {
    _orders.cancel(_order!);
    _tick?.cancel();
    setState(() {});
  }

  void _paid() {
    _orders.simulatePaid(_order!);
    _tick?.cancel();
    context.pushReplacement(RouteNames.orderDetailPath(_order!.id));
  }

  @override
  Widget build(BuildContext context) {
    final s = RefTokens.scale(context, frame: 353);
    final order = _order;
    final status = order?.status;
    return RefOrderScaffold(
      scale: s,
      title: 'Thanh toán',
      fallback: RouteNames.marketplace,
      bottom: switch (status) {
        null => Row(children: [
            ConstrainedBox(
              constraints: BoxConstraints(maxWidth: 130 * s),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Tổng thanh toán',
                      style: RefTokens.text(12, color: RefTokens.muted)),
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerLeft,
                    child: Text(formatVnd(widget.asset.priceVnd),
                        maxLines: 1,
                        style:
                            AppTypography.sized(20, base: AppTypography.price)
                                .copyWith(color: RefTokens.blue)),
                  ),
                ],
              ),
            ),
            SizedBox(width: 12 * s),
            Expanded(
              child: RefCtaButton(
                  label: 'Tạo mã thanh toán',
                  icon: Icons.qr_code_2_rounded,
                  scale: s,
                  onPressed: _create),
            ),
          ]),
        OrderStatus.awaitingPayment => RefCtaButton(
            label: 'Giả lập đã chuyển khoản', scale: s, onPressed: _paid),
        _ => RefCtaButton(label: 'Tạo đơn mới', scale: s, onPressed: _create),
      },
      children: [
        _AssetRow(widget.asset, scale: s),
        SizedBox(height: 17 * s),
        ...switch (status) {
          null => _method(s),
          OrderStatus.awaitingPayment => _transfer(order!, s),
          _ => [_Ended(order!, scale: s)],
        },
      ],
    );
  }

  List<Widget> _method(double s) => [
        RefSectionTitle('Cách thanh toán', scale: s),
        Semantics(
          selected: true,
          child: RefPanel(scale: s, children: [
            RefPanelRow(
              icon: Icons.qr_code_2_rounded,
              title: 'Chuyển khoản VietQR',
              subtitle: 'Quét bằng app ngân hàng bất kỳ',
              scale: s,
              trailing: Icon(Icons.radio_button_checked_rounded,
                  size: 20 * s, color: RefTokens.blue),
            ),
            RefPanelRow(
              icon: Icons.lock_outline_rounded,
              title: 'Tiền được giữ trung gian',
              subtitle: 'Đến khi bạn xác nhận, tối đa '
                  '${Order.claimWindowDays} ngày',
              scale: s,
              trailing: const SizedBox.shrink(),
            ),
          ]),
        ),
      ];

  List<Widget> _transfer(Order order, double s) {
    final p = order.payment!;
    final left = p.expiresAt.difference(_orders.now);
    return [
      RefNote(
          'Bản xem trước: chưa nối cổng thanh toán. Mã QR là mẫu, tiền '
          'được giả lập.',
          icon: Icons.science_outlined,
          scale: s),
      SizedBox(height: 13 * s),
      Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 12 * s,
        runSpacing: 8 * s,
        children: [
          OrderBadge(OrderStatus.awaitingPayment,
              scale: s, label: 'Chờ chuyển khoản'),
          Semantics(
            label: 'Hết hạn sau ${formatRemaining(left)}',
            child: ExcludeSemantics(
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(Icons.schedule_outlined,
                    size: 13 * s, color: RefTokens.muted),
                SizedBox(width: 4 * s),
                Flexible(
                  child: Text.rich(TextSpan(children: [
                    TextSpan(
                        text: 'Hết hạn sau ',
                        style: RefTokens.text(11.5, color: RefTokens.muted)),
                    TextSpan(
                        text: formatCountdown(left),
                        style: RefTokens.text(11.5, weight: FontWeight.w600)
                            .copyWith(fontFeatures: const [
                          FontFeature.tabularFigures()
                        ])),
                  ])),
                ),
              ]),
            ),
          ),
        ],
      ),
      SizedBox(height: 13 * s),
      Center(child: SampleQr(order.code, scale: s)),
      SizedBox(height: 9 * s),
      Text(
          'Quét bằng app ngân hàng, hoặc chuyển khoản theo thông tin dưới đây.',
          textAlign: TextAlign.center,
          style: RefTokens.text(12.5, color: RefTokens.muted, height: 1.5)),
      SizedBox(height: 13 * s),
      RefInfoCard(scale: s, rows: [
        RefInfoRow('Ngân hàng', p.bank, scale: s),
        RefInfoRow('Số tài khoản', p.accountNo,
            scale: s, copy: p.accountNo.replaceAll(' ', ''), mono: true),
        RefInfoRow('Chủ tài khoản', p.accountName, scale: s),
        RefInfoRow('Số tiền', formatVnd(p.amountVnd),
            scale: s, copy: '${p.amountVnd}'),
        RefInfoRow('Nội dung', p.content,
            scale: s, copy: p.content, mono: true),
      ]),
      SizedBox(height: 13 * s),
      RefNote(
          'Giữ nguyên nội dung ${p.content} và đúng số tiền, đơn được xác nhận '
          'tự động khi tiền về.',
          icon: Icons.warning_amber_rounded,
          scale: s,
          warn: true),
      SizedBox(height: 4 * s),
      Center(
        child: RefTextAction(
            label: 'Huỷ đơn',
            color: RefTokens.danger,
            scale: s,
            onPressed: _cancel),
      ),
    ];
  }
}

/// Asset line in the shape of the template's seller row (44 avatar slot).
class _AssetRow extends StatelessWidget {
  const _AssetRow(this.asset, {required this.scale});
  final MarketAsset asset;
  final double scale;

  @override
  Widget build(BuildContext context) {
    final s = scale;
    return Row(children: [
      ClipRRect(
        borderRadius: BorderRadius.circular(11 * s),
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
                style: RefTokens.text(14, weight: FontWeight.w600)),
            SizedBox(height: 4 * s),
            Text(
                '${asset.seller} • Giấy phép ${asset.license.label.toLowerCase()}',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: RefTokens.text(12, color: RefTokens.muted)),
          ],
        ),
      ),
    ]);
  }
}

class _Ended extends StatelessWidget {
  const _Ended(this.order, {required this.scale});
  final Order order;
  final double scale;

  @override
  Widget build(BuildContext context) {
    final s = scale;
    final expired = order.status == OrderStatus.expired;
    return Padding(
      padding: EdgeInsets.symmetric(vertical: 32 * s, horizontal: 12 * s),
      child: Column(children: [
        Icon(expired ? Icons.timer_off_outlined : Icons.cancel_outlined,
            size: 40 * s, color: RefTokens.hint),
        SizedBox(height: 13 * s),
        Text(expired ? 'Đơn đã hết hạn thanh toán' : 'Bạn đã huỷ đơn này',
            textAlign: TextAlign.center,
            style: RefTokens.text(14, weight: FontWeight.w700)),
        SizedBox(height: 5 * s),
        Text(
            'Mã ${order.code} không còn nhận tiền. Tạo đơn mới để lấy mã QR khác.',
            textAlign: TextAlign.center,
            style: RefTokens.text(12.5, color: RefTokens.muted, height: 1.5)),
      ]),
    );
  }
}
