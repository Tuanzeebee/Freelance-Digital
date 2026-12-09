import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/config/theme/ref_tokens.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/app_text.dart';
import '../../inbox/data/inbox_preview.dart';
import '../../orders/data/orders_preview.dart';
import '../../orders/providers/orders_providers.dart';
import '../data/wallet_preview.dart';
import 'widgets/wallet_ui.dart';
import '../../../core/config/app_prefs.dart';

/// Money in (sales) and out (purchases), from my orders, in VND.
class WalletHistoryScreen extends ConsumerStatefulWidget {
  const WalletHistoryScreen({
    super.key,
    required this.inbox,
    this.initialFilter,
  });
  final InboxPreview inbox;
  final WalletFlow? initialFilter;

  @override
  ConsumerState<WalletHistoryScreen> createState() =>
      _WalletHistoryScreenState();
}

class _WalletHistoryScreenState extends ConsumerState<WalletHistoryScreen> {
  late WalletFlow? _filter = widget.initialFilter;

  @override
  void initState() {
    super.initState();
    final orders = ref.read(ordersStoreProvider);
    for (final role in OrderRole.values) {
      orders.refresh(role).ignore();
    }
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: ref.watch(ordersStoreProvider),
    builder: (context, _) {
      final orders = ref.read(ordersStoreProvider);
      final rows = [
        for (final flow in WalletFlow.values)
          if (_filter == null || _filter == flow)
            for (final e in financeFromOrders(orders, flow)) (flow, e),
      ]..sort((a, b) => b.$2.date.compareTo(a.$2.date));
      return WalletFrame(
        inbox: widget.inbox,
        title: tr('Lịch sử giao dịch', 'Transaction history'),
        subtitle: tr(
          'Tiền bán và mua sản phẩm số qua bảo chứng (VND)',
          'Money from selling and buying digital products, held per order (VND)',
        ),
        showBack: true,
        children: [
          Wrap(
            spacing: 5,
            children: [
              for (final flow in [null, ...WalletFlow.values])
                ChoiceChip(
                  label: Text(flow?.label ?? tr('Tất cả', 'All')),
                  selected: _filter == flow,
                  showCheckmark: false,
                  selectedColor: RefTokens.blue,
                  backgroundColor: RefTokens.tagBg,
                  side: BorderSide.none,
                  labelPadding: const EdgeInsets.symmetric(horizontal: 4),
                  padding: const EdgeInsets.symmetric(horizontal: 7),
                  labelStyle: AppTypography.labelSM.copyWith(
                    color: _filter == flow ? Colors.white : RefTokens.chipText,
                  ),
                  onSelected: (_) => setState(() => _filter = flow),
                ),
            ],
          ),
          const SizedBox(height: 5),
          WalletPanel(
            padding: const EdgeInsets.symmetric(horizontal: 10),
            child: Column(
              children: [
                for (final (index, (flow, entry)) in rows.indexed) ...[
                  if (index != 0)
                    Divider(height: 1, color: RefTokens.statDivider),
                  _ActivityRow(flow: flow, entry: entry),
                ],
                if (rows.isEmpty)
                  Padding(
                    padding: const EdgeInsets.all(16),
                    child: AppText.body(
                      tr(
                        'Chưa có giao dịch ở nhóm này.',
                        'No transactions in this group.',
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ],
      );
    },
  );
}

class _ActivityRow extends StatelessWidget {
  const _ActivityRow({required this.flow, required this.entry});
  final WalletFlow flow;
  final FinanceEntry entry;

  @override
  Widget build(BuildContext context) {
    final income = flow == WalletFlow.income;
    final id = entry.orderId;
    return InkWell(
      onTap: id == null
          ? null
          : () => context.push(RouteNames.orderDetailPath(id)),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 15),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            WalletGlyph(
              income
                  ? Icons.arrow_downward_rounded
                  : Icons.arrow_upward_rounded,
              income ? RefTokens.successText : RefTokens.warnText,
              size: 41,
            ),
            const SizedBox(width: 9),
            Expanded(
              flex: 3,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  AppText.label(entry.title, color: RefTokens.ink),
                  const SizedBox(height: 2),
                  AppText.bodySM(
                    income
                        ? tr('Bán sản phẩm số', 'Digital product sales')
                        : tr('Mua sản phẩm số', 'Digital product purchases'),
                    color: RefTokens.cardMeta,
                  ),
                  const SizedBox(height: 2),
                  AppText.bodySM(
                    formatDayTime(entry.date),
                    color: RefTokens.cardMeta,
                  ),
                ],
              ),
            ),
            const SizedBox(width: 5),
            Expanded(
              flex: 2,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  AppText(
                    '${income ? '+' : '−'}${formatVnd(entry.amount)}',
                    style: AppTypography.priceSmall,
                    color: income ? RefTokens.successText : AppColors.error,
                    align: TextAlign.end,
                  ),
                  const SizedBox(height: 6),
                  entry.held
                      ? WalletTag(
                          tr('Đang bảo chứng', 'Held'),
                          color: RefTokens.warnText,
                        )
                      : WalletTag(
                          tr('Hoàn tất', 'Completed'),
                          color: RefTokens.successText,
                        ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
