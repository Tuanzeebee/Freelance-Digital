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
        earnings ? 'Tổng thu nhập' : 'Tổng chi tiêu',
        formatVnd(earnings ? settledTotal + held : settledTotal),
        earnings ? Icons.monetization_on_outlined : Icons.shopping_cart_rounded,
        earnings ? RefTokens.successText : AppColors.error,
        valueKey: const Key('wallet-dashboard-total'),
      ),
      _Metric(
        earnings ? 'Đang bảo chứng' : 'Đơn đang bảo chứng',
        formatVnd(held),
        earnings ? Icons.schedule_rounded : Icons.lock_outline_rounded,
        RefTokens.warnText,
      ),
      if (earnings)
        _Metric(
          'Đã hoàn tất',
          formatVnd(settledTotal),
          Icons.account_balance_wallet_outlined,
          RefTokens.blue,
        )
      else ...[
        _Metric(
          'Đã hoàn thành',
          '${settled.length} giao dịch',
          Icons.check_circle_rounded,
          RefTokens.successText,
        ),
        _Metric(
          'Tài sản đã sở hữu',
          '${settled.where((entry) => entry.category == FinanceCategory.asset).length} sản phẩm',
          Icons.view_in_ar_rounded,
          AppColors.aiAccent,
        ),
      ],
    ];

    return WalletFrame(
      inbox: widget.inbox,
      title: earnings ? 'Thu nhập' : 'Chi tiêu',
      subtitle: earnings
          ? 'Thu nhập từ sản phẩm số bạn bán trên Prova'
          : 'Chi tiêu cho sản phẩm số bạn mua trên Prova',
      trailing: PopupMenuButton<int>(
        tooltip: 'Kỳ báo cáo',
        initialValue: _days,
        onSelected: (days) => setState(() => _days = days),
        itemBuilder: (_) => const [
          PopupMenuItem(value: 7, child: Text('7 ngày')),
          PopupMenuItem(value: 30, child: Text('30 ngày')),
          PopupMenuItem(value: 90, child: Text('90 ngày')),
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
                    AppText.labelSM('$_days ngày', color: RefTokens.ink),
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
          title: earnings ? 'Biểu đồ thu nhập' : 'Biểu đồ chi tiêu',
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

  Widget _recent(
    BuildContext context,
    List<FinanceEntry> entries,
  ) => WalletPanel(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            const Expanded(child: AppText.headingMD('Thu nhập gần đây')),
            TextButton(
              onPressed: () => _showIncome(context, entries),
              style: TextButton.styleFrom(minimumSize: const Size(44, 44)),
              child: const AppText.labelSM('Xem tất cả', color: RefTokens.blue),
            ),
          ],
        ),
        for (final entry in entries.take(3)) _IncomeRow(entry),
        if (entries.isEmpty) const AppText.bodySM('Chưa có thu nhập trong kỳ.'),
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
                const Padding(
                  padding: EdgeInsets.fromLTRB(16, 0, 16, 8),
                  child: AppText.headingLG('Giao dịch thu nhập'),
                ),
                Expanded(
                  child: ListView(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    children: [
                      for (final entry in entries) _IncomeRow(entry),
                      if (entries.isEmpty)
                        const AppText.bodySM('Chưa có thu nhập trong kỳ.'),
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
        const AppText.headingMD('Chi tiêu theo loại'),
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
                    ? 'Bán sản phẩm số'
                    : 'Dịch vụ freelance',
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
                entry.held ? 'Đang ký quỹ' : formatDate(entry.date),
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
