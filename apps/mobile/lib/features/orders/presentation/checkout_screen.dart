import 'dart:async';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_shadows.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/config/theme/ref_tokens.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/app_text.dart';
import '../../../shared/widgets/async_view.dart';
import '../../marketplace/data/marketplace_preview.dart';
import '../data/orders_preview.dart';
import '../data/orders_store.dart';
import '../providers/orders_providers.dart';
import 'widgets/order_ref_ui.dart';
import 'widgets/sample_qr.dart';
import '../../../core/config/app_prefs.dart';

/// Buy an asset by VietQR (the only real-money rail, ADR-011): the server
/// makes the order and the QR; the screen waits for the bank's webhook.
class CheckoutScreen extends ConsumerStatefulWidget {
  const CheckoutScreen({super.key, required this.asset});
  final MarketAsset asset;

  @override
  ConsumerState<CheckoutScreen> createState() => _CheckoutScreenState();
}

class _CheckoutScreenState extends ConsumerState<CheckoutScreen> {
  Order? _order;
  Timer? _tick;
  bool _busy = false;
  int _seconds = 0;

  OrdersStore get _orders => ref.read(ordersStoreProvider);

  @override
  void initState() {
    super.initState();
    _order = _orders.openFor(widget.asset);
    _watch();
    // An unpaid order made earlier (or on web) is resumed.
    _orders.refresh(OrderRole.buyer).then((_) {
      if (mounted && _order == null) {
        setState(() => _order = _orders.openFor(widget.asset));
        _watch();
      }
    }, onError: (Object _) {});
  }

  @override
  void dispose() {
    _tick?.cancel();
    super.dispose();
  }

  void _say(String m) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(m)));

  /// Ticks the countdown while the order waits for the transfer, and asks
  /// the server every 5 s whether the money came in.
  void _watch() {
    _tick?.cancel();
    if (_order?.status != OrderStatus.awaitingPayment) return;
    _tick = Timer.periodic(const Duration(seconds: 1), (_) async {
      if (!mounted) return;
      final order = _order!;
      if (_orders.expireIfDue(order)) _tick?.cancel();
      setState(() {});
      if (++_seconds % 5 == 0) await _check(quiet: true);
    });
  }

  /// Reads the order again; a paid one opens its detail.
  Future<void> _check({bool quiet = false}) async {
    final id = _order?.id;
    if (id == null) return;
    try {
      final order = await _orders.load(id);
      if (!mounted) return;
      setState(() => _order = order);
      if (order.status == OrderStatus.claimWindow) {
        _tick?.cancel();
        context.pushReplacement(RouteNames.orderDetailPath(order.id));
      } else if (!quiet && order.status == OrderStatus.awaitingPayment) {
        _say(
          tr(
            'Chưa nhận được tiền. Ngân hàng có thể mất vài phút để báo.',
            'Payment not received yet. The bank can take a few minutes to report it.',
          ),
        );
      }
    } catch (e) {
      if (mounted && !quiet) _say(errorText(e));
    }
  }

  Future<void> _busyDo(Future<void> Function() f) async {
    setState(() => _busy = true);
    try {
      await f();
    } catch (e) {
      if (mounted) _say(errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _create() => _busyDo(() async {
    final order = await _orders.create(widget.asset);
    if (!mounted) return;
    setState(() => _order = order);
    _watch();
  });

  void _cancel() => _busyDo(() async {
    await _orders.cancel(_order!);
    _tick?.cancel();
    if (mounted) setState(() => _order = _orders.find(_order!.id) ?? _order);
  });

  /// Test mode: simulate the bank's webhook. Otherwise: check now.
  void _paid() => _busyDo(() async {
    if (_orders.sandbox) {
      await _orders.simulatePaid(_order!);
      _tick?.cancel();
      if (mounted) {
        context.pushReplacement(RouteNames.orderDetailPath(_order!.id));
      }
    } else {
      await _check();
    }
  });

  @override
  Widget build(BuildContext context) {
    final s = RefTokens.scale(context, frame: 424);
    final order = _order;
    final status = order?.status;
    return Scaffold(
      backgroundColor: AppColors.surfaceSecondary,
      body: SafeArea(
        bottom: false,
        child: Align(
          alignment: Alignment.topCenter,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: RefTokens.maxWidth),
            child: ListView(
              padding: EdgeInsets.fromLTRB(18 * s, 2 * s, 18 * s, 12 * s),
              children: [
                OrderPageHeader(
                  title: tr('Thanh toán', 'Payment'),
                  scale: s,
                  fallback: RouteNames.marketplace,
                ),
                SizedBox(height: 8 * s),
                _AssetRow(widget.asset, scale: s),
                SizedBox(height: 10 * s),
                if (order == null)
                  _PaymentPanel(scale: s)
                else if (status == OrderStatus.awaitingPayment) ...[
                  _PaymentPanel(
                    scale: s,
                    order: order,
                    left: order.payment!.expiresAt.difference(_orders.now),
                  ),
                  _BankDetails(
                    key: ValueKey(order.id),
                    payment: order.payment!,
                    scale: s,
                  ),
                  Center(
                    child: RefTextAction(
                      label: tr('Huỷ đơn', 'Cancel order'),
                      color: RefTokens.danger,
                      scale: s,
                      onPressed: _cancel,
                    ),
                  ),
                ] else
                  _Ended(order, scale: s),
              ],
            ),
          ),
        ),
      ),
      bottomNavigationBar: SafeArea(
        top: false,
        child: Center(
          heightFactor: 1,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: RefTokens.maxWidth),
            child: Padding(
              padding: EdgeInsets.fromLTRB(18 * s, 8 * s, 18 * s, 16 * s),
              child: switch (status) {
                null => Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Wrap(
                      alignment: WrapAlignment.spaceBetween,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 8,
                      children: [
                        AppText.body(
                          tr('Tổng thanh toán', 'Total'),
                          color: RefTokens.cardMeta,
                        ),
                        AppText.price(formatVnd(widget.asset.priceVnd)),
                      ],
                    ),
                    const SizedBox(height: 8),
                    _checkoutButton(
                      label: tr('Tạo mã thanh toán', 'Create payment code'),
                      icon: Icons.qr_code_2_rounded,
                      onPressed: _busy ? null : _create,
                    ),
                  ],
                ),
                OrderStatus.awaitingPayment => Semantics(
                  hint: _orders.sandbox
                      ? tr(
                          'Xác nhận chuyển khoản mô phỏng',
                          'Confirm simulated transfer',
                        )
                      : tr(
                          'Kiểm tra trạng thái thanh toán',
                          'Check payment status',
                        ),
                  child: _checkoutButton(
                    label: tr('Tôi đã chuyển khoản', 'I have transferred'),
                    icon: Icons.check_circle_outline_rounded,
                    onPressed: _busy ? null : _paid,
                  ),
                ),
                _ => _checkoutButton(
                  label: tr('Tạo đơn mới', 'Create new order'),
                  onPressed: _busy ? null : _create,
                ),
              },
            ),
          ),
        ),
      ),
    );
  }

  Widget _checkoutButton({
    required String label,
    required VoidCallback? onPressed,
    IconData? icon,
  }) {
    return SizedBox(
      width: double.infinity,
      child: FilledButton(
        onPressed: onPressed,
        style: FilledButton.styleFrom(
          backgroundColor: AppColors.primary,
          minimumSize: const Size.fromHeight(50),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          shape: RoundedRectangleBorder(borderRadius: AppRadius.cardLG),
          textStyle: AppTypography.sized(
            16,
            base: AppTypography.labelLG,
          ).copyWith(fontWeight: FontWeight.w700),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (icon != null) ...[
              Icon(icon, size: 24),
              const SizedBox(width: 8),
            ],
            Flexible(child: Text(label, textAlign: TextAlign.center)),
          ],
        ),
      ),
    );
  }
}

class _AssetRow extends StatelessWidget {
  const _AssetRow(this.asset, {required this.scale});
  final MarketAsset asset;
  final double scale;

  @override
  Widget build(BuildContext context) => _CheckoutPanel(
    padding: EdgeInsets.symmetric(horizontal: 12 * scale, vertical: 10 * scale),
    child: Row(
      children: [
        KindTile(asset.kind.icon, asset.kind.accent, size: 60 * scale),
        SizedBox(width: 21 * scale),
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
                ).copyWith(height: 1.2),
              ),
              const SizedBox(height: 3),
              Tooltip(
                message: tr(
                  'Giấy phép ${asset.license.label.toLowerCase()}',
                  '${asset.license.label} license',
                ),
                child: AppText.body(
                  tr('Người bán: ${asset.seller}', 'Seller: ${asset.seller}'),
                  color: RefTokens.cardMeta,
                ),
              ),
            ],
          ),
        ),
      ],
    ),
  );
}

class _PaymentPanel extends StatelessWidget {
  const _PaymentPanel({required this.scale, this.order, this.left});

  final double scale;
  final Order? order;
  final Duration? left;

  @override
  Widget build(BuildContext context) {
    final order = this.order;
    return _CheckoutPanel(
      padding: EdgeInsets.all(9 * scale),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            selected: true,
            child: Padding(
              padding: EdgeInsets.fromLTRB(3 * scale, 4 * scale, 0, 2 * scale),
              child: Row(
                children: [
                  const Icon(
                    Icons.qr_code_2_rounded,
                    color: AppColors.primary,
                    size: 34,
                  ),
                  SizedBox(width: 10 * scale),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        AppText(
                          tr('Chuyển khoản VietQR', 'VietQR transfer'),
                          style: AppTypography.labelLG,
                          color: RefTokens.ink,
                          weight: FontWeight.w700,
                        ),
                        const SizedBox(height: 3),
                        AppText.bodySM(
                          order == null
                              ? tr(
                                  'Phương thức thanh toán mẫu',
                                  'Sample payment method',
                                )
                              : tr(
                                  'Mã QR mẫu · Mô phỏng thanh toán',
                                  'Sample QR · Simulated payment',
                                ),
                          color: RefTokens.cardMeta,
                        ),
                      ],
                    ),
                  ),
                  SizedBox(width: 6 * scale),
                  DecoratedBox(
                    decoration: BoxDecoration(
                      color: RefTokens.panelBg,
                      borderRadius: AppRadius.badge,
                    ),
                    child: const Padding(
                      padding: EdgeInsets.symmetric(horizontal: 9, vertical: 6),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.shield_outlined,
                            color: AppColors.primary,
                            size: 17,
                          ),
                          SizedBox(width: 5),
                          AppText.label('Escrow', color: AppColors.primary),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          if (order != null) ...[
            SizedBox(height: 13 * scale),
            _TransferSummary(order, scale: scale),
            SizedBox(height: 10 * scale),
            _Countdown(left!),
          ],
          SizedBox(height: 12 * scale),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 8),
            child: Row(
              children: [
                const Icon(
                  Icons.verified_user_outlined,
                  color: AppColors.primary,
                  size: 28,
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: AppText.body(
                    tr(
                      'Tiền được giữ trung gian đến khi bạn xác nhận hoặc hết hạn khiếu nại (tối đa ${Order.claimWindowDays} ngày).',
                      'The money is held until you confirm or the claim period ends (up to ${Order.claimWindowDays} days).',
                    ),
                    color: RefTokens.ink,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _TransferSummary extends StatelessWidget {
  const _TransferSummary(this.order, {required this.scale});
  final Order order;
  final double scale;

  @override
  Widget build(BuildContext context) {
    final payment = order.payment!;
    final fields = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        AppText.bodySM(tr('Số tiền', 'Amount'), color: RefTokens.cardMeta),
        AppText.price(formatVnd(payment.amountVnd)),
        const SizedBox(height: 9),
        AppText.bodySM(
          tr('Nội dung chuyển khoản', 'Transfer note'),
          color: RefTokens.cardMeta,
        ),
        Row(
          children: [
            Flexible(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: RefTokens.tagBg,
                  borderRadius: AppRadius.cardSM,
                ),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 9,
                  ),
                  child: AppText.mono(payment.content, color: RefTokens.ink),
                ),
              ),
            ),
            const SizedBox(width: 3),
            OrderCopyButton(
              label: tr('Nội dung chuyển khoản', 'Transfer note'),
              value: payment.content,
              backgroundColor: RefTokens.tagBg,
            ),
          ],
        ),
        const SizedBox(height: 8),
        AppText.bodySM(tr('Đơn hàng', 'Order'), color: RefTokens.cardMeta),
        AppText.mono(order.code, color: RefTokens.ink, weight: FontWeight.w700),
      ],
    );
    return LayoutBuilder(
      builder: (context, constraints) {
        final available = constraints.maxWidth;
        final textScale = MediaQuery.textScalerOf(context).scale(1);
        final gap = 16 * scale;
        if (available / textScale >= 325) {
          return Row(
            children: [
              _qr(order, (available - gap) * .52),
              SizedBox(width: gap),
              Expanded(child: fields),
            ],
          );
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Center(child: _qr(order, available.clamp(0, 220).toDouble())),
            SizedBox(height: gap),
            fields,
          ],
        );
      },
    );
  }
}

class _Countdown extends StatelessWidget {
  const _Countdown(this.left);
  final Duration left;

  @override
  Widget build(BuildContext context) => Semantics(
    label: tr(
      'Hết hạn sau ${formatRemaining(left)}',
      'Expires in ${formatRemaining(left)}',
    ),
    excludeSemantics: true,
    child: DecoratedBox(
      decoration: BoxDecoration(
        color: RefTokens.panelBg,
        borderRadius: AppRadius.cardMD,
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
        child: Wrap(
          alignment: WrapAlignment.spaceAround,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 8,
          runSpacing: 4,
          children: [
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(
                  Icons.schedule_outlined,
                  color: AppColors.primary,
                  size: 24,
                ),
                const SizedBox(width: 8),
                Flexible(
                  child: AppText(
                    tr('Vui lòng thanh toán trong', 'Please pay within'),
                    style: AppTypography.labelLG,
                    color: RefTokens.ink,
                  ),
                ),
              ],
            ),
            AppText(
              formatCountdown(left),
              style: AppTypography.headingXL.copyWith(
                fontFeatures: AppTypography.price.fontFeatures,
              ),
              color: AppColors.primary,
            ),
          ],
        ),
      ),
    ),
  );
}

class _BankDetails extends StatelessWidget {
  const _BankDetails({super.key, required this.payment, required this.scale});
  final QrPayment payment;
  final double scale;

  @override
  Widget build(BuildContext context) => ExpansionTile(
    tilePadding: EdgeInsets.symmetric(horizontal: 8 * scale),
    shape: const Border(),
    collapsedShape: const Border(),
    title: AppText.label(
      tr('Thông tin chuyển khoản mẫu', 'Sample transfer details'),
      color: RefTokens.ink,
    ),
    children: [
      RefInfoCard(
        scale: scale,
        rows: [
          RefInfoRow(tr('Ngân hàng', 'Bank'), payment.bank, scale: scale),
          RefInfoRow(
            tr('Số tài khoản', 'Account number'),
            payment.accountNo,
            scale: scale,
            copy: payment.accountNo.replaceAll(' ', ''),
            mono: true,
          ),
          RefInfoRow(
            tr('Chủ tài khoản', 'Account holder'),
            payment.accountName,
            scale: scale,
          ),
          RefInfoRow(
            tr('Số tiền', 'Amount'),
            formatVnd(payment.amountVnd),
            scale: scale,
            copy: '${payment.amountVnd}',
          ),
        ],
      ),
    ],
  );
}

class _CheckoutPanel extends StatelessWidget {
  const _CheckoutPanel({required this.child, required this.padding});
  final Widget child;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: AppColors.surface,
      borderRadius: AppRadius.cardLG,
      boxShadow: AppShadows.card,
    ),
    child: Padding(padding: padding, child: child),
  );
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
      child: Column(
        children: [
          Icon(
            expired ? Icons.timer_off_outlined : Icons.cancel_outlined,
            size: 40 * s,
            color: RefTokens.hint,
          ),
          SizedBox(height: 13 * s),
          Text(
            expired
                ? tr(
                    'Đơn đã hết hạn thanh toán',
                    'The payment time for this order is over',
                  )
                : tr('Bạn đã huỷ đơn này', 'You cancelled this order'),
            textAlign: TextAlign.center,
            style: RefTokens.text(14, weight: FontWeight.w700),
          ),
          SizedBox(height: 5 * s),
          Text(
            tr(
              'Mã ${order.code} không còn nhận tiền. Tạo đơn mới để lấy mã QR khác.',
              'Code ${order.code} no longer takes payments. Create a new order to get another QR code.',
            ),
            textAlign: TextAlign.center,
            style: RefTokens.text(12.5, color: RefTokens.muted, height: 1.5),
          ),
        ],
      ),
    );
  }
}

/// The provider's VietQR image, or the demo's sample code.
Widget _qr(Order order, double size) => switch (order.payment?.qrUrl) {
  final url? => SizedBox.square(
    dimension: size,
    child: CachedNetworkImage(
      imageUrl: url,
      fit: BoxFit.contain,
      placeholder: (_, __) => const Center(child: CircularProgressIndicator()),
      errorWidget: (_, __, ___) => SampleQr(order.code, scale: size / 220),
    ),
  ),
  null => SampleQr(order.code, scale: size / 220),
};
