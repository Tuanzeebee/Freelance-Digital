import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import 'widgets/confirm_completion_sheet.dart';
import 'widgets/post_release_card.dart';
import 'widgets/problem_report_sheet.dart';
import '../data/licenses_repository.dart';
import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/config/theme/ref_tokens.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/media/open_file.dart';
import '../../../shared/widgets/app_text.dart';
import '../../../shared/widgets/async_view.dart';
import '../../../shared/widgets/store_purchase_notice.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/orders_preview.dart';
import '../data/orders_store.dart';
import '../providers/orders_providers.dart';
import 'widgets/order_ref_ui.dart';
import '../../../core/config/app_prefs.dart';

/// One order's escrow as the buyer or seller sees it (web: OrderEscrowDetail),
/// read from the server each time it opens.
class OrderDetailScreen extends ConsumerStatefulWidget {
  const OrderDetailScreen({
    super.key,
    required this.orderId,
    required this.inbox,
  });
  final String orderId;
  final InboxPreview inbox;

  @override
  ConsumerState<OrderDetailScreen> createState() => _OrderDetailScreenState();
}

class _OrderDetailScreenState extends ConsumerState<OrderDetailScreen> {
  late Future<Order> _loading = ref
      .read(ordersStoreProvider)
      .load(widget.orderId);

  @override
  Widget build(BuildContext context) {
    final orders = ref.watch(ordersStoreProvider);
    return ListenableBuilder(
      listenable: orders,
      builder: (context, _) {
        if (orders.find(widget.orderId) case final order?) {
          return _OrderDetailView(
            orders: orders,
            order: order,
            inbox: widget.inbox,
          );
        }
        return Scaffold(
          backgroundColor: AppColors.surfaceSecondary,
          appBar: AppBar(backgroundColor: AppColors.surfaceSecondary),
          body: FutureBuilder(
            future: _loading,
            builder: (context, snap) => snap.hasError
                ? Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      children: [
                        AppText.body(errorText(snap.error!)),
                        TextButton(
                          onPressed: () => setState(
                            () => _loading = orders.load(widget.orderId),
                          ),
                          child: Text(tr('Thử lại', 'Try again')),
                        ),
                      ],
                    ),
                  )
                : const Center(child: CircularProgressIndicator()),
          ),
        );
      },
    );
  }
}

class _OrderDetailView extends StatelessWidget {
  const _OrderDetailView({
    required this.orders,
    required this.order,
    required this.inbox,
  });
  final OrdersStore orders;
  final Order order;
  final InboxPreview inbox;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: orders,
    builder: (context, _) {
      final buyer = order.role == OrderRole.buyer;
      final status = order.status;
      final scale = RefTokens.scale(context, frame: 424);
      final counterpartLabel = buyer
          ? tr('Người bán', 'Seller')
          : tr('Người mua', 'Buyer');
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
                    title: tr('Chi tiết đơn', 'Order details'),
                    scale: scale,
                    fallback: RouteNames.orders,
                    titleStyle: AppTypography.headingXL.copyWith(
                      fontWeight: FontWeight.w800,
                    ),
                    trailing: IconButton(
                      tooltip: buyer
                          ? tr('Nhắn người bán', 'Message seller')
                          : tr('Nhắn người mua', 'Message buyer'),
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
                  if (_notice(context, buyer, ends) case final notice?) ...[
                    notice,
                    SizedBox(height: 8 * scale),
                  ],
                  _OrderFacts(order, counterpartLabel: counterpartLabel),
                  if (canDownload) _LicenseLink(order),
                  SizedBox(height: 14 * scale),
                  AppText.headingLG(
                    tr('Lịch sử đơn', 'Order history'),
                    color: RefTokens.ink,
                    weight: FontWeight.w800,
                  ),
                  const SizedBox(height: 3),
                  AppText.bodySM(
                    storeBuildOf(context)
                        ? tr(
                            'Mỗi bước được nối thành chuỗi hash để đối chiếu.',
                            'Each step is linked into a hash chain you can check.',
                          )
                        : tr(
                            'Mỗi bước được nối thành chuỗi hash và neo lên Avalanche.',
                            'Each step is linked into a hash chain and anchored on Avalanche.',
                          ),
                    color: RefTokens.cardMeta,
                  ),
                  const SizedBox(height: 12),
                  _History(order.events.reversed.toList()),
                  if (canDownload) _DownloadButton(order, orders),
                  if (buyer && status == OrderStatus.completed)
                    if (order.postRelease case final postRelease?) ...[
                      SizedBox(height: 12 * scale),
                      PostReleaseCard(
                        postRelease: postRelease,
                        now: orders.now,
                        onReport: () => _report(context, claim: postRelease),
                        onOpenCase: () => _openClaimCase(context),
                        onOpenAsset: () => context.push(
                          RouteNames.projectDetailPath(order.asset.id),
                        ),
                      ),
                    ],
                ],
              ),
            ),
          ),
        ),
        bottomNavigationBar: _bottomBar(context, buyer, scale),
      );
    },
  );

  Future<void> _openChat(BuildContext context) async {
    if (inbox.remote) {
      // The server opens (or reuses) the chat with the other side about this order.
      try {
        final id = await inbox.openWith(kind: 'order', id: order.id);
        if (id != null && context.mounted) {
          await context.push(RouteNames.chatThreadPath(id));
        }
      } on Object catch (e) {
        if (context.mounted) {
          ScaffoldMessenger.of(context)
            ..hideCurrentSnackBar()
            ..showSnackBar(SnackBar(content: Text(errorText(e))));
        }
      }
      return;
    }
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
        final ends = order.claimWindowEndsAt;
        action = Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (ends != null) ...[
              AppText.bodySM(
                tr(
                  'Còn ${ends.difference(orders.now).inDays + 1} ngày để kiểm tra.',
                  '${ends.difference(orders.now).inDays + 1} days left to check.',
                ),
                color: AppColors.textSecondary,
                align: TextAlign.center,
              ),
              const SizedBox(height: 6),
            ],
            Row(
              children: [
                Expanded(
                  flex: 4,
                  child: OutlinedButton(
                    style: OutlinedButton.styleFrom(
                      foregroundColor: RefTokens.ink,
                      side: BorderSide(color: RefTokens.searchBorder),
                      minimumSize: const Size.fromHeight(46),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 8,
                      ),
                      shape: RoundedRectangleBorder(
                        borderRadius: AppRadius.cardMD,
                      ),
                      textStyle: AppTypography.labelLG,
                    ),
                    onPressed: () => _report(context),
                    child: Text(
                      tr('Báo vấn đề', 'Report a problem'),
                      textAlign: TextAlign.center,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  flex: 5,
                  child: _action(
                    tr('Xác nhận hoàn tất', 'Confirm completion'),
                    () => _confirm(context),
                  ),
                ),
              ],
            ),
          ],
        );
      case OrderStatus.awaitingPayment:
        if (storeBuildOf(context)) return null;
        action = _action(
          tr('Tiếp tục thanh toán', 'Continue payment'),
          () => context.push(RouteNames.checkoutPath(order.asset.id)),
        );
      default:
        return null;
    }
    return DecoratedBox(
      decoration: BoxDecoration(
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

  Widget? _notice(
    BuildContext context,
    bool buyer,
    DateTime? ends,
  ) => switch (order.status) {
    OrderStatus.claimWindow when ends != null => _OrderNotice(
      buyer
          ? tr(
              'Tiền đang được giữ trung gian. Hãy kiểm tra sản phẩm và xác nhận hoàn tất trước ',
              'The money is held. Check the product and confirm completion before ',
            )
          : tr(
              'Tiền đang được giữ trung gian. Bạn nhận tiền khi người mua xác nhận hoặc hết hạn khiếu nại ngày ',
              'The money is held. You get paid when the buyer confirms or the claim period ends on ',
            ),
      emphasis: '${formatDate(ends)}.',
      icon: Icons.verified_user_outlined,
      tone: OrderTone.info,
    ),
    OrderStatus.awaitingPayment => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _OrderNotice(
          tr(
            'Đơn chưa nhận được tiền chuyển khoản.',
            'No transfer has been received for this order.',
          ),
          icon: Icons.hourglass_empty_rounded,
        ),
        if (storeBuildOf(context))
          const Padding(
            padding: EdgeInsets.only(top: 6),
            child: StorePurchaseNotice(),
          ),
      ],
    ),
    OrderStatus.disputed => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _OrderNotice(
          tr(
            'Khiếu nại ${order.caseNo ?? ''} đang được xem xét. Tiền vẫn được giữ trung gian.',
            'Claim ${order.caseNo ?? ''} is under review. The money is still held.',
          ),
          icon: Icons.gavel_rounded,
          tone: OrderTone.warn,
        ),
        if (order.caseNo case final no? when no.isNotEmpty)
          TextButton(
            onPressed: () => context.push(RouteNames.casePath(no)),
            child: Text(tr('Xem khiếu nại', 'View claim')),
          ),
      ],
    ),
    OrderStatus.completed => _OrderNotice(
      buyer
          ? tr(
              'Hoàn tất ${formatDate(order.completedAt ?? orders.now)}. Bạn có thể đánh giá người bán.',
              'Completed ${formatDate(order.completedAt ?? orders.now)}. You can rate the seller.',
            )
          : tr(
              'Hoàn tất ${formatDate(order.completedAt ?? orders.now)}. Tiền đã chuyển về tài khoản nhận của bạn.',
              'Completed ${formatDate(order.completedAt ?? orders.now)}. The money went to your payout account.',
            ),
      icon: Icons.check_circle_outline_rounded,
      tone: OrderTone.success,
    ),
    OrderStatus.refundPending => _OrderNotice(
      tr(
        'Khiếu nại được chấp nhận. Tiền sẽ hoàn về đúng tài khoản đã thanh toán.',
        'Claim accepted. The money goes back to the account that paid.',
      ),
      tone: OrderTone.warn,
    ),
    OrderStatus.expired => _OrderNotice(
      tr(
        'Đơn hết hạn vì không nhận được tiền trong 15 phút.',
        'The order expired because no payment arrived within 15 minutes.',
      ),
      icon: Icons.do_not_disturb_on_outlined,
    ),
    OrderStatus.cancelled => _OrderNotice(
      tr(
        'Đơn đã huỷ trước khi thanh toán.',
        'The order was cancelled before payment.',
      ),
      icon: Icons.do_not_disturb_on_outlined,
    ),
    _ => null,
  };
  Future<void> _confirm(BuildContext context) async {
    final messenger = ScaffoldMessenger.of(context);
    final done = await showConfirmCompletionSheet(
      context,
      order: order,
      orders: orders,
      onChat: () => _openChat(context),
    );
    if (done) {
      messenger.showSnackBar(
        SnackBar(
          content: Text(
            tr(
              'Đã xác nhận. Đơn hoàn tất.',
              'Confirmed. The order is complete.',
            ),
          ),
        ),
      );
    }
  }

  /// A dispute, or with [claim] a report after completion (ADR-053).
  Future<void> _report(BuildContext context, {PostRelease? claim}) async {
    final caseNo = await showProblemReportSheet(
      context,
      order: order,
      orders: orders,
      claim: claim,
    );
    if (caseNo != null && context.mounted) {
      await context.push(RouteNames.casePath(caseNo));
    }
  }

  Future<void> _openClaimCase(BuildContext context) async {
    final caseNo = await orders
        .openCaseNo(order, 'post_release')
        .catchError((Object _) => null);
    if (!context.mounted) return;
    await context.push(
      caseNo == null ? RouteNames.cases : RouteNames.casePath(caseNo),
    );
  }
}

/// Opens the certificate issued for this order.
class _LicenseLink extends ConsumerWidget {
  const _LicenseLink(this.order);
  final Order order;

  @override
  Widget build(BuildContext context, WidgetRef ref) => Align(
    alignment: AlignmentDirectional.centerStart,
    child: TextButton(
      style: TextButton.styleFrom(minimumSize: const Size(44, 44)),
      onPressed: () async {
        final messenger = ScaffoldMessenger.of(context);
        try {
          final mine = await ref.read(myLicensesProvider.future);
          final license = mine.where((l) => l.orderId == order.id).firstOrNull;
          if (license == null) {
            messenger.showSnackBar(
              SnackBar(
                content: Text(
                  tr(
                    'Đơn này chưa có chứng nhận.',
                    'This order has no certificate yet.',
                  ),
                ),
              ),
            );
          } else if (context.mounted) {
            await context.push(RouteNames.licenseDetailPath(license.code));
          }
        } on Object catch (e) {
          messenger.showSnackBar(SnackBar(content: Text(errorText(e))));
        }
      },
      child: Text(tr('Xem chứng nhận', 'View certificate')),
    ),
  );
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
                  label: inEscrow ? tr('Đang bảo chứng', 'Held') : null,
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
                      label: tr('Mã đơn', 'Order code'),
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

  static List<String> get _steps => [
    tr('Thanh toán', 'Payment'),
    tr('Đang bảo chứng', 'Held'),
    tr('Kết thúc', 'Ended'),
  ];

  @override
  Widget build(BuildContext context) {
    final reached = status.ended ? -1 : status.step;
    return Semantics(
      label: tr(
        'Tiến trình đơn: ${reached < 0 ? status.label : _steps[reached]}',
        'Order progress: ${reached < 0 ? status.label : _steps[reached]}',
      ),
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
      (
        tr('Số tiền', 'Amount'),
        formatVnd(order.amountVnd),
        AppTypography.price,
      ),
      (tr('Giấy phép', 'License'), order.licenseLabel, AppTypography.bodySM),
      if (order.projectName case final name?)
        (tr('Dự án', 'Project'), name, AppTypography.bodySM),
      (tr('Thanh toán qua', 'Paid with'), 'VietQR', AppTypography.bodySM),
      (counterpartLabel, order.counterpart, AppTypography.bodySM),
      (
        tr('Ngày tạo', 'Created on'),
        formatDateTime(order.createdAt),
        AppTypography.bodySM,
      ),
      (tr('Mã đơn', 'Order code'), order.code, AppTypography.monoSM),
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
                Divider(height: 1, thickness: 1, color: RefTokens.statDivider),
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

class _DownloadButton extends ConsumerWidget {
  const _DownloadButton(this.order, this.orders);
  final Order order;
  final OrdersStore orders;

  @override
  Widget build(BuildContext context, WidgetRef ref) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      _download(context, ref),
      if (order.asset.onchain)
        TextButton.icon(
          onPressed: () =>
              context.push(RouteNames.nftProofPath(order.asset.id)),
          icon: const Icon(Icons.verified_outlined),
          label: Text(tr('Xem quyền sở hữu NFT', 'View NFT ownership')),
          style: TextButton.styleFrom(
            minimumSize: const Size.fromHeight(48),
            foregroundColor: AppColors.primary,
            textStyle: AppTypography.labelLG,
          ),
        ),
    ],
  );

  /// A one-off link from asset-service (limited uses), downloaded into the
  /// app's cache and opened; the demo has no package.
  Widget _download(BuildContext context, WidgetRef ref) => OutlinedButton.icon(
    onPressed: () async {
      final messenger = ScaffoldMessenger.of(context);
      void say(String m) => messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(m)));
      try {
        final link = await orders.downloadLink(order);
        if (link == null) {
          say(
            tr(
              'Bản demo: gói "${order.asset.title}" không có tệp để tải.',
              'Demo: package "${order.asset.title}" has no file to download.',
            ),
          );
          return;
        }
        say(tr('Đang tải gói…', 'Downloading package…'));
        final opened = await ref.read(openDownloadProvider)(
          link,
          '${order.code}.zip',
        );
        if (!opened) {
          say(
            tr(
              'Đã tải gói nhưng máy chưa có ứng dụng mở được tệp.',
              'The package was downloaded, but no app on this phone can open it.',
            ),
          );
        }
      } catch (e) {
        say(errorText(e));
      }
    },
    icon: const Icon(Icons.download_rounded),
    label: Text(tr('Tải gói đã mua', 'Download purchased package')),
    style: OutlinedButton.styleFrom(
      minimumSize: const Size.fromHeight(48),
      foregroundColor: AppColors.primary,
      side: BorderSide(color: AppColors.border),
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
                            ? tr('Đã thanh toán', 'Paid')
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
                          ? AppText.bodySM(
                              tr('Chờ neo lên chain', 'Waiting to be anchored'),
                            )
                          : Text(
                              tr(
                                'Đã neo ${shortHash(e.anchorTx!)}',
                                'Anchored ${shortHash(e.anchorTx!)}',
                              ),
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
