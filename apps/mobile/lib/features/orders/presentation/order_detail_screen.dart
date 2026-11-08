import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/app_text.dart';
import '../../../shared/widgets/primary_button.dart';
import '../../../shared/widgets/secondary_button.dart';
import '../data/orders_preview.dart';
import 'widgets/order_ui.dart';

/// One order's escrow as the buyer or seller sees it (web: OrderEscrowDetail).
class OrderDetailScreen extends StatelessWidget {
  const OrderDetailScreen(
      {super.key, required this.orders, required this.order});
  final OrdersPreview orders;
  final Order order;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: orders,
        builder: (context, _) {
          final buyer = order.role == OrderRole.buyer;
          final status = order.status;
          final open = buyer && status == OrderStatus.claimWindow;
          return OrderFrame(
            title: 'Chi tiết đơn',
            fallback: RouteNames.orders,
            actions: [
              IconButton(
                tooltip: buyer ? 'Nhắn người bán' : 'Nhắn người mua',
                icon: const Icon(Icons.chat_bubble_outline_rounded),
                onPressed: () =>
                    context.push(RouteNames.chatThreadPath(order.chatId)),
              ),
              const SizedBox(width: 4),
            ],
            bottom: open
                ? Row(children: [
                    Expanded(
                      child: SecondaryButton(
                          label: 'Khiếu nại',
                          height: 48,
                          fontSize: 15,
                          onPressed: () => _dispute(context)),
                    ),
                    const SizedBox(width: AppSpacing.md),
                    Expanded(
                      flex: 2,
                      child: PrimaryButton(
                          label: 'Xác nhận đã nhận',
                          height: 48,
                          fontSize: 15,
                          onPressed: () => _confirm(context)),
                    ),
                  ])
                : buyer && status == OrderStatus.awaitingPayment
                    ? PrimaryButton(
                        label: 'Tiếp tục thanh toán',
                        height: 48,
                        fontSize: 15,
                        onPressed: () => context
                            .push(RouteNames.checkoutPath(order.asset.id)))
                    : null,
            children: [
              Text(order.asset.title, style: AppTypography.headingMD),
              const SizedBox(height: AppSpacing.sm),
              Wrap(
                spacing: 8,
                runSpacing: 6,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  OrderStatusChip(status),
                  Text(order.code, style: AppTypography.monoSM),
                ],
              ),
              const SizedBox(height: AppSpacing.xl),
              OrderProgress(status),
              const SizedBox(height: AppSpacing.xl),
              ..._state(context, buyer),
              const SizedBox(height: AppSpacing.lg),
              InfoPanel(rows: [
                InfoRow('Số tiền', formatVnd(order.amountVnd), strong: true),
                const InfoRow('Thanh toán qua', 'VietQR'),
                InfoRow(buyer ? 'Người bán' : 'Người mua', order.counterpart),
                InfoRow('Ngày tạo', formatDayTime(order.createdAt)),
                InfoRow('Mã đơn', order.code, copy: order.code, mono: true),
              ]),
              const SizedBox(height: AppSpacing.xxl),
              const AppText.headingSM('Lịch sử đơn'),
              const SizedBox(height: 2),
              const AppText.bodySM(
                  'Mỗi bước được nối thành chuỗi hash và neo lên Avalanche theo đợt.'),
              const SizedBox(height: AppSpacing.md),
              _History(order.events.reversed.toList()),
            ],
          );
        },
      );

  /// What the order needs or says now, by status and role.
  List<Widget> _state(BuildContext context, bool buyer) {
    final ends = order.claimWindowEndsAt;
    return switch (order.status) {
      OrderStatus.claimWindow when ends != null => [
          _Deadline('Hết hạn khiếu nại', ends, orders.now),
          const SizedBox(height: AppSpacing.md),
          OrderNote(
            buyer
                ? 'Tải gói về và kiểm tra. Nếu có vấn đề, khiếu nại trước '
                    '${formatDate(ends)}; sau đó đơn tự hoàn tất và tiền chuyển '
                    'cho người bán.'
                : 'Tiền đang được giữ trung gian. Bạn nhận tiền khi người mua '
                    'xác nhận hoặc hết hạn khiếu nại ngày ${formatDate(ends)}.',
            icon: Icons.lock_outline_rounded,
          ),
          if (buyer) ...[
            const SizedBox(height: AppSpacing.md),
            _DownloadButton(order),
          ],
        ],
      OrderStatus.awaitingPayment => [
          const OrderNote('Đơn chưa nhận được tiền chuyển khoản.',
              icon: Icons.hourglass_empty_rounded),
        ],
      OrderStatus.disputed => [
          OrderNote(
            'Khiếu nại ${order.caseNo ?? ''} đang được quản trị viên xem xét. '
            'Tiền vẫn được giữ trung gian.',
            icon: Icons.gavel_rounded,
            tone: OrderTone.warn,
          ),
          if (buyer) ...[
            const SizedBox(height: AppSpacing.md),
            _DownloadButton(order),
          ],
        ],
      OrderStatus.completed => [
          OrderNote(
            buyer
                ? 'Hoàn tất ${formatDate(order.completedAt ?? orders.now)}. '
                    'Bạn có thể đánh giá người bán.'
                : 'Hoàn tất ${formatDate(order.completedAt ?? orders.now)}. '
                    'Tiền đã chuyển về tài khoản nhận của bạn.',
            icon: Icons.check_circle_outline_rounded,
            tone: OrderTone.success,
          ),
          if (buyer) ...[
            const SizedBox(height: AppSpacing.md),
            _DownloadButton(order),
          ],
        ],
      OrderStatus.refundPending => [
          const OrderNote(
              'Khiếu nại được chấp nhận. Tiền sẽ hoàn về đúng tài khoản đã thanh toán.',
              tone: OrderTone.warn),
        ],
      OrderStatus.expired || OrderStatus.cancelled => [
          OrderNote(
              order.status == OrderStatus.expired
                  ? 'Đơn hết hạn vì không nhận được tiền trong 15 phút.'
                  : 'Đơn đã huỷ trước khi thanh toán.',
              icon: Icons.do_not_disturb_on_outlined),
        ],
      _ => const [],
    };
  }

  Future<void> _confirm(BuildContext context) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Xác nhận đã nhận gói?'),
        content: const Text(
            'Tiền sẽ chuyển cho người bán và bạn không khiếu nại đơn này được nữa.'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Để sau')),
          FilledButton(
              onPressed: () => Navigator.pop(context, true),
              style: FilledButton.styleFrom(backgroundColor: AppColors.primary),
              child: const Text('Xác nhận')),
        ],
      ),
    );
    if (ok != true || !context.mounted) return;
    orders.confirm(order);
    ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Đã xác nhận. Đơn hoàn tất.')));
  }

  Future<void> _dispute(BuildContext context) async {
    final reason = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      backgroundColor: AppColors.surface,
      builder: (_) => const _DisputeSheet(),
    );
    if (reason == null || !context.mounted) return;
    orders.dispute(order, reason);
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text('Đã gửi khiếu nại ${order.caseNo}. Tiền được giữ lại.')));
  }
}

class _Deadline extends StatelessWidget {
  const _Deadline(this.label, this.at, this.now);
  final String label;
  final DateTime at;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final left = at.difference(now);
    return Row(children: [
      const Icon(Icons.event_outlined,
          size: 18, color: AppColors.textSecondary),
      const SizedBox(width: 8),
      Expanded(
        flex: 3,
        child: AppText.body('$label ${formatDate(at)}',
            color: AppColors.textPrimary),
      ),
      const SizedBox(width: 8),
      Flexible(
        flex: 2,
        child: AppText.label(
            left.isNegative ? 'đã hết hạn' : 'còn ${formatRemaining(left)}',
            color: AppColors.primary,
            align: TextAlign.end),
      ),
    ]);
  }
}

class _DownloadButton extends StatelessWidget {
  const _DownloadButton(this.order);
  final Order order;

  @override
  Widget build(BuildContext context) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _download(context),
          if (order.asset.onchain)
            TextButton.icon(
              onPressed: () => context.push(RouteNames.nftOwnership),
              icon: const Icon(Icons.verified_outlined),
              label: const Text('Xem quyền sở hữu NFT'),
              style: TextButton.styleFrom(
                minimumSize: const Size.fromHeight(48),
                foregroundColor: AppColors.primary,
                textStyle: AppTypography.labelLG,
              ),
            ),
        ],
      );

  Widget _download(BuildContext context) => OutlinedButton.icon(
        onPressed: () => ScaffoldMessenger.of(context).showSnackBar(SnackBar(
            content: Text(
                'Bản xem trước: gói "${order.asset.title}" sẽ tải khi nối API.'))),
        icon: const Icon(Icons.download_rounded),
        label: const Text('Tải gói đã mua'),
        style: OutlinedButton.styleFrom(
          minimumSize: const Size.fromHeight(48),
          foregroundColor: AppColors.primary,
          side: const BorderSide(color: AppColors.border),
          textStyle: AppTypography.labelLG,
          shape: const StadiumBorder(),
        ),
      );
}

class _History extends StatelessWidget {
  const _History(this.events);
  final List<OrderEvent> events;

  @override
  Widget build(BuildContext context) => Column(children: [
        for (final (i, e) in events.indexed)
          IntrinsicHeight(
            child:
                Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              SizedBox(
                width: 20,
                child: Column(children: [
                  const SizedBox(height: 4),
                  Container(
                    width: 10,
                    height: 10,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: i == 0 ? AppColors.primary : AppColors.border,
                    ),
                  ),
                  if (i < events.length - 1)
                    Expanded(
                        child: Container(width: 2, color: AppColors.divider)),
                ]),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.only(bottom: AppSpacing.lg),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      AppText(e.to.label, style: AppTypography.labelLG),
                      const SizedBox(height: 2),
                      AppText.bodySM('${e.actor}, ${formatDayTime(e.at)}'),
                      const SizedBox(height: 2),
                      e.anchorTx == null
                          ? const AppText.bodySM('Chờ neo lên chain')
                          : Text('Đã neo ${shortHash(e.anchorTx!)}',
                              style: AppTypography.monoSM),
                    ],
                  ),
                ),
              ),
            ]),
          ),
      ]);
}

class _DisputeSheet extends StatefulWidget {
  const _DisputeSheet();

  @override
  State<_DisputeSheet> createState() => _DisputeSheetState();
}

class _DisputeSheetState extends State<_DisputeSheet> {
  final _reason = TextEditingController();

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final valid = _reason.text.trim().length >= 10;
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const AppText.headingSM('Khiếu nại đơn hàng'),
              const SizedBox(height: AppSpacing.xs),
              const AppText.bodySM(
                  'Tiền được giữ lại trong lúc quản trị viên xem xét. Mô tả rõ '
                  'vấn đề giúp xử lý nhanh hơn.'),
              const SizedBox(height: AppSpacing.lg),
              const AppText.label('Vấn đề với gói đã nhận',
                  color: AppColors.textPrimary),
              const SizedBox(height: AppSpacing.sm),
              TextField(
                key: const Key('dispute-reason'),
                controller: _reason,
                autofocus: true,
                minLines: 3,
                maxLines: 6,
                maxLength: 1000,
                onChanged: (_) => setState(() {}),
                decoration: InputDecoration(
                  hintText: 'Ví dụ: thiếu thư mục backend, README không khớp…',
                  helperText: 'Tối thiểu 10 ký tự',
                  border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(AppRadius.md)),
                  focusedBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(AppRadius.md),
                      borderSide: const BorderSide(color: AppColors.primary)),
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              FilledButton(
                onPressed: valid
                    ? () => Navigator.pop(context, _reason.text.trim())
                    : null,
                style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(48),
                  backgroundColor: AppColors.error,
                  textStyle: AppTypography.labelLG,
                  shape: const StadiumBorder(),
                ),
                child: const Text('Gửi khiếu nại'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
