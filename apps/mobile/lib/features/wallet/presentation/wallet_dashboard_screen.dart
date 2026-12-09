import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/config/theme/ref_tokens.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/app_text.dart';
import '../../inbox/data/inbox_preview.dart';
import '../../orders/data/orders_preview.dart';
import '../../orders/providers/orders_providers.dart';
import '../data/wallet_preview.dart';
import 'widgets/wallet_chart.dart';
import 'widgets/wallet_ui.dart';
import '../../../core/config/app_prefs.dart';

/// Income (my sales) or spending (my purchases) computed from my orders
/// (X16): digital products only, contract work is not paid through Prova.
class WalletDashboardScreen extends ConsumerStatefulWidget {
  const WalletDashboardScreen.earnings({super.key, required this.inbox})
    : earnings = true;
  const WalletDashboardScreen.spending({super.key, required this.inbox})
    : earnings = false;

  final InboxPreview inbox;
  final bool earnings;

  @override
  ConsumerState<WalletDashboardScreen> createState() =>
      _WalletDashboardScreenState();
}

class _WalletDashboardScreenState extends ConsumerState<WalletDashboardScreen> {
  int _days = 30;

  @override
  void initState() {
    super.initState();
    ref
        .read(ordersStoreProvider)
        .refresh(widget.earnings ? OrderRole.seller : OrderRole.buyer)
        .ignore();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: ref.watch(ordersStoreProvider),
    builder: (context, _) => _build(context),
  );

  Widget _build(BuildContext context) {
    final earnings = widget.earnings;
    final now = DateTime.now();
    final entries = FinanceMath.inPeriod(
      financeFromOrders(
        ref.read(ordersStoreProvider),
        earnings ? WalletFlow.income : WalletFlow.spending,
      ),
      _days,
      now: now,
    );
    final settled = entries.where((entry) => !entry.held).toList();
    final held = FinanceMath.sum(entries.where((entry) => entry.held));
    final settledTotal = FinanceMath.sum(settled);
    final series = FinanceMath.series(
      earnings ? entries : settled,
      _days,
      now: now,
      bucketSize: _days == 90
          ? 7
          : earnings && _days == 30
          ? 3
          : 1,
    );
    final metrics = [
      _Metric(
        earnings
            ? tr('Tổng thu nhập', 'Total income')
            : tr('Tổng chi tiêu', 'Total spending'),
        formatVnd(earnings ? settledTotal + held : settledTotal),
        earnings ? Icons.monetization_on_outlined : Icons.shopping_cart_rounded,
        earnings ? RefTokens.successText : AppColors.error,
        valueKey: const Key('wallet-dashboard-total'),
      ),
      _Metric(
        earnings
            ? tr('Đang bảo chứng', 'Held')
            : tr('Đơn đang bảo chứng', 'Orders held'),
        formatVnd(held),
        earnings ? Icons.schedule_rounded : Icons.lock_outline_rounded,
        RefTokens.warnText,
      ),
      if (earnings)
        _Metric(
          tr('Đã hoàn tất', 'Completed'),
          formatVnd(settledTotal),
          Icons.account_balance_wallet_outlined,
          RefTokens.blue,
        )
      else ...[
        _Metric(
          tr('Đã hoàn thành', 'Completed'),
          tr('${settled.length} giao dịch', '${settled.length} transactions'),
          Icons.check_circle_rounded,
          RefTokens.successText,
        ),
        _Metric(
          tr('Tài sản đã sở hữu', 'Assets owned'),
          tr(
            '${settled.where((entry) => entry.category == FinanceCategory.asset).length} sản phẩm',
            '${settled.where((entry) => entry.category == FinanceCategory.asset).length} products',
          ),
          Icons.view_in_ar_rounded,
          AppColors.aiAccent,
        ),
      ],
    ];

    return WalletFrame(
      inbox: widget.inbox,
      title: earnings ? tr('Thu nhập', 'Income') : tr('Chi tiêu', 'Spending'),
      subtitle: earnings
          ? tr(
              'Thu nhập từ sản phẩm số bạn bán trên Prova',
              'Income from digital products you sell on Prova',
            )
          : tr(
              'Chi tiêu cho sản phẩm số bạn mua trên Prova',
              'Spending on digital products you buy on Prova',
            ),
      trailing: PopupMenuButton<int>(
        tooltip: tr('Kỳ báo cáo', 'Report period'),
        initialValue: _days,
        onSelected: (days) => setState(() => _days = days),
        itemBuilder: (_) => [
          PopupMenuItem(value: 7, child: Text(tr('7 ngày', '7 days'))),
          PopupMenuItem(value: 30, child: Text(tr('30 ngày', '30 days'))),
          PopupMenuItem(value: 90, child: Text(tr('90 ngày', '90 days'))),
        ],
        child: SizedBox(
          height: 44,
          child: Center(
            child: DecoratedBox(
              decoration: BoxDecoration(
                border: Border.all(color: RefTokens.searchBorder),
                borderRadius: AppRadius.input,
              ),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    AppText.labelSM(
                      tr('$_days ngày', '$_days days'),
                      color: RefTokens.ink,
                    ),
                    const SizedBox(width: 4),
                    const Icon(Icons.expand_more_rounded, size: 16),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
      children: [
        LayoutBuilder(
          builder: (context, constraints) {
            const gap = 8.0;
            final columns =
                earnings &&
                    constraints.maxWidth >= 340 &&
                    MediaQuery.textScalerOf(context).scale(1) <= 1.2
                ? 3
                : 2;
            final width =
                (constraints.maxWidth - gap * (columns - 1)) / columns;
            return Wrap(
              spacing: gap,
              runSpacing: gap,
              children: [
                for (final metric in metrics)
                  SizedBox(
                    width: width,
                    child: _MetricTile(metric, stacked: columns == 3),
                  ),
              ],
            );
          },
        ),
        const SizedBox(height: 12),
        WalletChart(
          key: ValueKey(_days),
          title: earnings
              ? tr('Biểu đồ thu nhập', 'Income chart')
              : tr('Biểu đồ chi tiêu', 'Spending chart'),
          points: series,
          bars: !earnings,
        ),
        const SizedBox(height: 12),
        if (earnings)
          _recent(context, entries)
        else
          _breakdown(settled, settledTotal),
      ],
    );
  }

  Widget _recent(BuildContext context, List<FinanceEntry> entries) =>
      WalletPanel(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: AppText.headingMD(
                    tr('Thu nhập gần đây', 'Recent income'),
                  ),
                ),
                TextButton(
                  onPressed: () => _showIncome(context, entries),
                  style: TextButton.styleFrom(minimumSize: const Size(44, 44)),
                  child: AppText.labelSM(
                    tr('Xem tất cả', 'See all'),
                    color: RefTokens.blue,
                  ),
                ),
              ],
            ),
            for (final entry in entries.take(3)) _IncomeRow(entry),
            if (entries.isEmpty)
              AppText.bodySM(
                tr('Chưa có thu nhập trong kỳ.', 'No income in this period.'),
              ),
          ],
        ),
      );

  Future<void> _showIncome(BuildContext context, List<FinanceEntry> entries) =>
      showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        showDragHandle: true,
        builder: (context) => SafeArea(
          top: false,
          child: FractionallySizedBox(
            heightFactor: .7,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                  child: AppText.headingLG(
                    tr('Giao dịch thu nhập', 'Income transactions'),
                  ),
                ),
                Expanded(
                  child: ListView(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    children: [
                      for (final entry in entries) _IncomeRow(entry),
                      if (entries.isEmpty)
                        AppText.bodySM(
                          tr(
                            'Chưa có thu nhập trong kỳ.',
                            'No income in this period.',
                          ),
                        ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      );

  Widget _breakdown(List<FinanceEntry> settled, int total) => WalletPanel(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        AppText.headingMD(tr('Chi tiêu theo loại', 'Spending by type')),
        const SizedBox(height: 9),
        for (final category in FinanceCategory.values)
          _CategoryRow(
            category: category,
            amount: FinanceMath.sum(
              settled.where((entry) => entry.category == category),
            ),
            total: total,
          ),
      ],
    ),
  );
}

class _Metric {
  const _Metric(this.title, this.value, this.icon, this.tint, {this.valueKey});
  final String title, value;
  final IconData icon;
  final Color tint;
  final Key? valueKey;
}

class _MetricTile extends StatelessWidget {
  const _MetricTile(this.metric, {required this.stacked});
  final _Metric metric;
  final bool stacked;

  @override
  Widget build(BuildContext context) {
    final glyph = WalletGlyph(metric.icon, metric.tint, size: 36);
    final text = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        AppText.labelSM(
          metric.title,
          color: RefTokens.cardMeta,
          weight: FontWeight.w400,
        ),
        const SizedBox(height: 3),
        Text(
          metric.value,
          key: metric.valueKey,
          style: AppTypography.priceSmall.copyWith(color: RefTokens.ink),
        ),
      ],
    );
    return WalletPanel(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 14),
      child: stacked
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Align(alignment: Alignment.centerLeft, child: glyph),
                const SizedBox(height: 6),
                text,
              ],
            )
          : Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                glyph,
                const SizedBox(width: 7),
                Expanded(child: text),
              ],
            ),
    );
  }
}

class _IncomeRow extends StatelessWidget {
  const _IncomeRow(this.entry);
  final FinanceEntry entry;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 6),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          width: 37,
          height: 37,
          decoration: BoxDecoration(
            color: AppColors.darkBgMid,
            borderRadius: AppRadius.cardSM,
          ),
          child: Icon(
            entry.category == FinanceCategory.asset
                ? Icons.dashboard_outlined
                : Icons.code_rounded,
            color: Colors.white,
            size: 20,
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          flex: 3,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              AppText.label(entry.title, color: RefTokens.ink),
              AppText.bodySM(
                entry.category == FinanceCategory.asset
                    ? tr('Bán sản phẩm số', 'Digital product sales')
                    : tr('Dịch vụ freelance', 'Freelance services'),
                color: RefTokens.cardMeta,
              ),
            ],
          ),
        ),
        const SizedBox(width: 4),
        Expanded(
          flex: 2,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              AppText(
                '+${formatVnd(entry.amount)}',
                style: AppTypography.priceSmall,
                color: RefTokens.successText,
                align: TextAlign.end,
              ),
              AppText.bodySM(
                entry.held ? tr('Đang ký quỹ', 'Held') : formatDate(entry.date),
                color: RefTokens.cardMeta,
                align: TextAlign.end,
              ),
            ],
          ),
        ),
      ],
    ),
  );
}

class _CategoryRow extends StatelessWidget {
  const _CategoryRow({
    required this.category,
    required this.amount,
    required this.total,
  });
  final FinanceCategory category;
  final int amount, total;

  @override
  Widget build(BuildContext context) {
    final asset = category == FinanceCategory.asset;
    final color = asset ? RefTokens.blue : AppColors.aiAccent;
    final fraction = total == 0 ? 0.0 : amount / total;
    final percent = (fraction * 100).toStringAsFixed(1).replaceAll('.', ',');
    return Padding(
      padding: const EdgeInsets.only(bottom: 11),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          WalletGlyph(
            asset ? Icons.view_in_ar_rounded : Icons.group_rounded,
            color,
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      flex: 3,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          AppText.label(category.label, color: RefTokens.ink),
                          AppText.bodySM(
                            category.description,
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
                            formatVnd(amount),
                            style: AppTypography.priceSmall,
                            color: RefTokens.ink,
                            align: TextAlign.end,
                          ),
                          AppText.bodySM(
                            '$percent%',
                            color: RefTokens.cardMeta,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                LinearProgressIndicator(
                  value: fraction,
                  color: color,
                  backgroundColor: RefTokens.statDivider,
                  borderRadius: AppRadius.badge,
                  minHeight: 6,
                  semanticsLabel: category.label,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
