import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/config/theme/ref_tokens.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/app_text.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/orders_preview.dart';
import 'widgets/order_ref_ui.dart';

/// One order's escrow as the buyer or seller sees it (web: OrderEscrowDetail).
class OrderDetailScreen extends StatelessWidget {
  const OrderDetailScreen({
    super.key,
    required this.orders,
    required this.order,
    required this.inbox,
  });
  final OrdersPreview orders;
  final Order order;
  final InboxPreview inbox;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: orders,
    builder: (context, _) {
      final buyer = order.role == OrderRole.buyer;
      final status = order.status;
      final scale = RefTokens.scale(context, frame: 424);
      final counterpartLabel = buyer ? 'Người bán' : 'Người mua';
      final ends = order.claimWindowEndsAt;
      final canDownload =
          buyer &&
          (status == OrderStatus.completed ||
              status == OrderStatus.disputed ||
              (status == OrderStatus.claimWindow && ends != null));

      return Scaffold(
        backgroundColor: AppColors.surfaceSecondary,
        body: SafeArea(
          bottom: false,
          child: Align(
            alignment: Alignment.topCenter,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: RefTokens.maxWidth),
              child: ListView(
                padding: EdgeInsets.fromLTRB(18 * scale, 0, 18 * scale, 16),
                children: [
                  OrderPageHeader(
                    title: 'Chi tiết đơn',
                    scale: scale,
                    fallback: RouteNames.orders,
                    titleStyle: AppTypography.headingXL.copyWith(
                      fontWeight: FontWeight.w800,
                    ),
                    trailing: IconButton(
                      tooltip: buyer ? 'Nhắn người bán' : 'Nhắn người mua',
                      icon: const Icon(Icons.chat_bubble_outline_rounded),
                      style: IconButton.styleFrom(
                        minimumSize: const Size.square(44),
                        backgroundColor: RefTokens.panelBg,
                        foregroundColor: RefTokens.ink,
                        shape: RoundedRectangleBorder(
                          borderRadius: AppRadius.cardSM,
                        ),
                      ),
                      onPressed: () => _openChat(context),
                    ),
                  ),
                  SizedBox(height: 9 * scale),
                  _OrderSummary(
                    order,
                    counterpartLabel: counterpartLabel,
                    scale: scale,
                  ),
                  SizedBox(height: 11 * scale),
                  _OrderProgress(status),
                  SizedBox(height: 14 * scale),
                  if (_notice(buyer, ends) case final notice?) ...[
                    notice,
                    SizedBox(height: 8 * scale),
                  ],
                  _OrderFacts(order, counterpartLabel: counterpartLabel),
                  SizedBox(height: 14 * scale),
                  const AppText.headingLG(
                    'Lịch sử đơn',
                    color: RefTokens.ink,
                    weight: FontWeight.w800,
                  ),
                  const SizedBox(height: 3),
                  const AppText.bodySM(
                    'Mỗi bước được nối thành chuỗi hash và neo lên Avalanche.',
                    color: RefTokens.cardMeta,
                  ),
                  const SizedBox(height: 12),
                  _History(order.events.reversed.toList()),
                  if (canDownload) _DownloadButton(order),
                ],
              ),
            ),
          ),
        ),
        bottomNavigationBar: _bottomBar(context, buyer, scale),
      );
    },
  );

  void _openChat(BuildContext context) {
    final thread =
        inbox.conversation(order.chatId) ??
        inbox.openConversation(
          id: 'order-${order.id}',
          name: order.counterpart,
          subject: order.asset.title,
        );
    context.push(RouteNames.chatThreadPath(thread.id));
  }

  Widget? _bottomBar(BuildContext context, bool buyer, double scale) {
    if (!buyer) return null;
    final Widget action;
    switch (order.status) {
      case OrderStatus.claimWindow:
        action = Row(
          children: [
            Expanded(
              flex: 4,
              child: OutlinedButton(
                style: OutlinedButton.styleFrom(
                  foregroundColor: RefTokens.ink,
                  side: const BorderSide(color: RefTokens.searchBorder),
                  minimumSize: const Size.fromHeight(46),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 8,
                  ),
                  shape: RoundedRectangleBorder(borderRadius: AppRadius.cardMD),
                  textStyle: AppTypography.labelLG,
                ),
                onPressed: () => _dispute(context),
                child: const Text('Khiếu nại', textAlign: TextAlign.center),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              flex: 5,
              child: _action('Xác nhận đã nhận', () => _confirm(context)),
            ),
          ],
        );
      case OrderStatus.awaitingPayment:
        action = _action(
          'Tiếp tục thanh toán',
          () => context.push(RouteNames.checkoutPath(order.asset.id)),
        );
      default:
        return null;
    }
    return DecoratedBox(
      decoration: const BoxDecoration(
        color: AppColors.surface,
        border: Border(top: BorderSide(color: RefTokens.cardBorder)),
      ),
      child: SafeArea(
        top: false,
        child: Center(
          heightFactor: 1,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: RefTokens.maxWidth),
            child: Padding(
              padding: EdgeInsets.fromLTRB(
                18 * scale,
                12 * scale,
                18 * scale,
                7 * scale,
              ),
              child: action,
            ),
          ),
        ),
      ),
    );
  }

  Widget _action(String label, VoidCallback onPressed) => SizedBox(
    width: double.infinity,
    child: FilledButton(
      onPressed: onPressed,
      style: FilledButton.styleFrom(
        backgroundColor: AppColors.primary,
        minimumSize: const Size.fromHeight(46),
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
        shape: RoundedRectangleBorder(borderRadius: AppRadius.cardMD),
        textStyle: AppTypography.labelLG,
      ),
      child: Text(label, textAlign: TextAlign.center),
    ),
  );

  Widget? _notice(bool buyer, DateTime? ends) => switch (order.status) {
    OrderStatus.claimWindow when ends != null => _OrderNotice(
      buyer
          ? 'Tiền đang được giữ trung gian. Hãy kiểm tra sản phẩm và xác nhận đã nhận trước '
          : 'Tiền đang được giữ trung gian. Bạn nhận tiền khi người mua xác nhận hoặc hết hạn khiếu nại ngày ',
      emphasis: '${formatDate(ends)}.',
      icon: Icons.verified_user_outlined,
      tone: OrderTone.info,
    ),
    OrderStatus.awaitingPayment => const _OrderNotice(
      'Đơn chưa nhận được tiền chuyển khoản.',
      icon: Icons.hourglass_empty_rounded,
    ),
    OrderStatus.disputed => _OrderNotice(
      'Khiếu nại ${order.caseNo ?? ''} đang được quản trị viên xem xét. Tiền vẫn được giữ trung gian.',
      icon: Icons.gavel_rounded,
      tone: OrderTone.warn,
    ),
    OrderStatus.completed => _OrderNotice(
      buyer
          ? 'Hoàn tất ${formatDate(order.completedAt ?? orders.now)}. Bạn có thể đánh giá người bán.'
          : 'Hoàn tất ${formatDate(order.completedAt ?? orders.now)}. Tiền đã chuyển về tài khoản nhận của bạn.',
      icon: Icons.check_circle_outline_rounded,
      tone: OrderTone.success,
    ),
    OrderStatus.refundPending => const _OrderNotice(
      'Khiếu nại được chấp nhận. Tiền sẽ hoàn về đúng tài khoản đã thanh toán.',
      tone: OrderTone.warn,
    ),
    OrderStatus.expired => const _OrderNotice(
      'Đơn hết hạn vì không nhận được tiền trong 15 phút.',
      icon: Icons.do_not_disturb_on_outlined,
    ),
    OrderStatus.cancelled => const _OrderNotice(
      'Đơn đã huỷ trước khi thanh toán.',
      icon: Icons.do_not_disturb_on_outlined,
    ),
    _ => null,
  };
  Future<void> _confirm(BuildContext context) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Xác nhận đã nhận gói?'),
        content: const Text(
          'Tiền sẽ chuyển cho người bán và bạn không khiếu nại đơn này được nữa.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Để sau'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            style: FilledButton.styleFrom(backgroundColor: AppColors.primary),
            child: const Text('Xác nhận'),
          ),
        ],
      ),
    );
    if (ok != true || !context.mounted) return;
    orders.confirm(order);
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(const SnackBar(content: Text('Đã xác nhận. Đơn hoàn tất.')));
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
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('Đã gửi khiếu nại ${order.caseNo}. Tiền được giữ lại.'),
      ),
    );
  }
}

class _OrderSummary extends StatelessWidget {
  const _OrderSummary(
    this.order, {
    required this.counterpartLabel,
    required this.scale,
  });
  final Order order;
  final String counterpartLabel;
  final double scale;

  @override
  Widget build(BuildContext context) {
    final asset = order.asset;
    final inEscrow = order.status == OrderStatus.claimWindow;
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 7 * scale),
      child: Column(
        children: [
          Row(
            children: [
              KindTile(asset.kind.icon, asset.kind.accent, size: 64 * scale),
              SizedBox(width: 18 * scale),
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
                    AppText.body(
                      '$counterpartLabel: ${order.counterpart}',
                      color: RefTokens.cardMeta,
                    ),
                  ],
                ),
              ),
            ],
          ),
          SizedBox(height: 2 * scale),
          SizedBox(
            width: double.infinity,
            child: Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 8,
              runSpacing: 5,
              children: [
                OrderStatusChip(
                  order.status,
                  label: inEscrow ? 'Đang bảo chứng' : null,
                  icon: inEscrow ? Icons.verified_user_outlined : null,
                  foregroundColor: inEscrow ? AppColors.primary : null,
                ),
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Flexible(
                      child: DecoratedBox(
                        decoration: BoxDecoration(
                          color: RefTokens.panelBg,
                          borderRadius: AppRadius.cardSM,
                        ),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 8,
                          ),
                          child: AppText.mono(
                            order.code,
                            color: RefTokens.ink,
                            weight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 3),
                    OrderCopyButton(
                      label: 'Mã đơn',
                      value: order.code,
                      backgroundColor: RefTokens.panelBg,
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _OrderProgress extends StatelessWidget {
  const _OrderProgress(this.status);
  final OrderStatus status;

  static const _steps = ['Thanh toán', 'Đang bảo chứng', 'Kết thúc'];

  @override
  Widget build(BuildContext context) {
    final reached = status.ended ? -1 : status.step;
    return Semantics(
      label: 'Tiến trình đơn: ${reached < 0 ? status.label : _steps[reached]}',
      excludeSemantics: true,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (final (i, step) in _steps.indexed)
            Expanded(
              flex: i == 1 ? 8 : 5,
              child: Column(
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: ColoredBox(
                          color: i == 0
                              ? Colors.transparent
                              : i <= reached
                              ? AppColors.primary
                              : RefTokens.searchBorder,
                          child: const SizedBox(height: 4),
                        ),
                      ),
                      _StepDot(
                        done: i < reached || (i == reached && reached == 2),
                        active: i == reached,
                      ),
                      Expanded(
                        child: ColoredBox(
                          color: i == _steps.length - 1
                              ? Colors.transparent
                              : i < reached
                              ? AppColors.primary
                              : RefTokens.searchBorder,
                          child: const SizedBox(height: 4),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 5),
                  AppText.bodySM(
                    step,
                    align: TextAlign.center,
                    weight: i == reached ? FontWeight.w700 : null,
                    color: i == reached
                        ? AppColors.primary
                        : i < reached
                        ? RefTokens.ink
                        : RefTokens.cardMeta,
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

class _StepDot extends StatelessWidget {
  const _StepDot({required this.done, required this.active});
  final bool done;
  final bool active;

  @override
  Widget build(BuildContext context) => Container(
    width: 25,
    height: 25,
    alignment: Alignment.center,
    decoration: BoxDecoration(
      shape: BoxShape.circle,
      color: done ? AppColors.primary : AppColors.surface,
      border: Border.all(
        width: 3,
        color: done || active ? AppColors.primary : RefTokens.searchBorder,
      ),
    ),
    child: done
        ? const Icon(Icons.check_rounded, size: 16, color: Colors.white)
        : active
        ? const DecoratedBox(
            decoration: BoxDecoration(
              color: AppColors.primary,
              shape: BoxShape.circle,
            ),
            child: SizedBox.square(dimension: 12),
          )
        : null,
  );
}

class _OrderNotice extends StatelessWidget {
  const _OrderNotice(
    this.text, {
    this.emphasis,
    this.icon = Icons.info_outline_rounded,
    this.tone,
  });
  final String text;
  final String? emphasis;
  final IconData icon;
  final OrderTone? tone;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: tone?.background ?? RefTokens.tagBg,
      borderRadius: AppRadius.cardMD,
    ),
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
      child: Row(
        children: [
          Icon(
            icon,
            size: 26,
            color: tone == OrderTone.info
                ? AppColors.primary
                : tone?.foreground ?? RefTokens.cardMeta,
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Text.rich(
              TextSpan(
                text: text,
                children: [
                  if (emphasis != null)
                    TextSpan(
                      text: emphasis,
                      style: const TextStyle(fontWeight: FontWeight.w800),
                    ),
                ],
              ),
              style: AppTypography.bodySM.copyWith(color: RefTokens.ink),
            ),
          ),
        ],
      ),
    ),
  );
}

class _OrderFacts extends StatelessWidget {
  const _OrderFacts(this.order, {required this.counterpartLabel});
  final Order order;
  final String counterpartLabel;

  @override
  Widget build(BuildContext context) {
    final facts = [
      ('Số tiền', formatVnd(order.amountVnd), AppTypography.price),
      ('Thanh toán qua', 'VietQR', AppTypography.bodySM),
      (counterpartLabel, order.counterpart, AppTypography.bodySM),
      ('Ngày tạo', formatDateTime(order.createdAt), AppTypography.bodySM),
      ('Mã đơn', order.code, AppTypography.monoSM),
    ];
    return DecoratedBox(
      decoration: BoxDecoration(
        color: AppColors.surface,
        border: Border.all(color: RefTokens.cardBorder),
        borderRadius: AppRadius.cardMD,
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 2),
        child: Column(
          children: [
            for (final (i, (label, value, style)) in facts.indexed) ...[
              if (i > 0)
                const Divider(
                  height: 1,
                  thickness: 1,
                  color: RefTokens.statDivider,
                ),
              ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 24),
                child: Row(
                  children: [
                    Expanded(
                      flex: 2,
                      child: AppText.bodySM(label, color: RefTokens.cardMeta),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      flex: 3,
                      child: Text(
                        value,
                        textAlign: TextAlign.end,
                        style: i == 0
                            ? style
                            : style.copyWith(color: RefTokens.ink),
                      ),
                    ),
                    if (i == facts.length - 1)
                      OrderCopyButton(label: label, value: value, iconSize: 17),
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
    );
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
    onPressed: () => ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          'Bản xem trước: gói "${order.asset.title}" sẽ tải khi nối API.',
        ),
      ),
    ),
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
  Widget build(BuildContext context) => Column(
    children: [
      for (final (i, e) in events.indexed)
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              SizedBox(
                width: 40,
                child: Column(
                  children: [
                    const SizedBox(height: 2),
                    Container(
                      width: 21,
                      height: 21,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: i == 0 ? AppColors.primary : RefTokens.panelBg,
                      ),
                      child: Icon(
                        Icons.check_rounded,
                        size: 14,
                        color: i == 0 ? AppColors.surface : AppColors.primary,
                      ),
                    ),
                    if (i < events.length - 1)
                      Expanded(
                        child: Container(
                          width: 2,
                          color: RefTokens.searchBorder,
                        ),
                      ),
                  ],
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.only(bottom: AppSpacing.lg),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      AppText(
                        e.to == OrderStatus.claimWindow
                            ? 'Đã thanh toán'
                            : e.to.label,
                        style: AppTypography.labelLG,
                        color: RefTokens.ink,
                        weight: FontWeight.w700,
                      ),
                      const SizedBox(height: 2),
                      AppText.bodySM(
                        '${formatDateTime(e.at)} • ${e.actor}',
                        color: RefTokens.cardMeta,
                      ),
                      const SizedBox(height: 2),
                      e.anchorTx == null
                          ? const AppText.bodySM('Chờ neo lên chain')
                          : Text(
                              'Đã neo ${shortHash(e.anchorTx!)}',
                              style: AppTypography.monoSM,
                            ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
    ],
  );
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
                'vấn đề giúp xử lý nhanh hơn.',
              ),
              const SizedBox(height: AppSpacing.lg),
              const AppText.label(
                'Vấn đề với gói đã nhận',
                color: AppColors.textPrimary,
              ),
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
                    borderRadius: BorderRadius.circular(AppRadius.md),
                  ),
                  focusedBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(AppRadius.md),
                    borderSide: const BorderSide(color: AppColors.primary),
                  ),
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
