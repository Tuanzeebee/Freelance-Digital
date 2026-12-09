import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/async_view.dart';
import '../../../shared/widgets/project_limit.dart';
import '../../../shared/widgets/store_purchase_notice.dart';
import '../../jobs/presentation/widgets/job_workspace_ui.dart';
import '../../jobs/presentation/widgets/jobs_ui.dart';
import '../../jobs/providers/jobs_providers.dart';
import '../../marketplace/presentation/widgets/load_more.dart';
import '../../marketplace/providers/seller_providers.dart';
import '../data/billing_repository.dart';
import '../providers/billing_providers.dart';
import '../../../core/config/app_prefs.dart';

String _planName(String code) => switch (code) {
  'pro' => 'Pro',
  'plus' => 'Plus',
  _ => 'Free',
};

String _actionName(String code) => switch (code) {
  'job_brief_optimize' => tr('Tối ưu brief job', 'Improve job brief'),
  'asset_description_optimize' => tr(
    'Tối ưu mô tả tài sản',
    'Improve asset description',
  ),
  _ => tr('Dùng AI', 'AI use'),
};

String _txName(CreditTx t) => switch (t.kind) {
  'grant' when t.reason == 'upgrade_diff' => tr(
    'Credit cộng thêm theo gói',
    'Plan bonus Credit',
  ),
  'grant' => tr('Cấp Credit tháng mới', 'Monthly Credit grant'),
  'hold' =>
    t.reason.endsWith('_optimize')
        ? _actionName(t.reason)
        : tr('Giữ Credit cho một lần AI', 'Credit held for an AI run'),
  'commit' => tr(
    'AI đã trả kết quả, Credit đã giữ được trừ',
    'AI returned a result, held Credit deducted',
  ),
  'release' => tr(
    'Hoàn Credit (AI chưa trả kết quả)',
    'Credit refunded (no AI result)',
  ),
  'expire' => tr('Credit cũ hết hạn', 'Old Credit expired'),
  'adjust' => tr('Điều chỉnh', 'Adjustment'),
  _ => tr('Giao dịch Credit', 'Credit transaction'),
};

String _limitText(ProjectLimit l, String noun) =>
    l.limit == null ? '${l.active} $noun' : '${l.active}/${l.limit} $noun';

/// The plan and AI Credits, to read only: plans are bought on the web
/// (ADR-055), so nothing here offers one.
class BillingScreen extends ConsumerWidget {
  const BillingScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => LoadMoreScope(
    onNearEnd: () {
      if (context.mounted) ref.read(creditHistoryProvider.notifier).loadMore();
    },
    child: JobWorkspaceFrame(
      title: tr('Gói & AI Credit', 'Plan & AI Credit'),
      subtitle: tr(
        'Hạn mức và số dư của tài khoản',
        'Your account limits and balance',
      ),
      backFallback: RouteNames.more,
      children: [
        AsyncView(
          value: ref.watch(billingMeProvider),
          onRetry: () => ref.invalidate(billingMeProvider),
          data: (me) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _PlanPanel(me: me),
              const SizedBox(height: AppSpacing.sm),
              _CreditPanel(wallet: me.wallet),
            ],
          ),
        ),
        if (ref.watch(aiPricesProvider).value case final prices?
            when prices.isNotEmpty) ...[
          const SizedBox(height: AppSpacing.sm),
          _PricesPanel(prices: prices),
        ],
        const SizedBox(height: AppSpacing.lg),
        Text(
          tr('Lịch sử Credit', 'Credit history'),
          style: workspaceText(14, strong: true),
        ),
        const SizedBox(height: AppSpacing.sm),
        AsyncView(
          value: ref.watch(creditHistoryProvider),
          onRetry: () => ref.invalidate(creditHistoryProvider),
          data: (list) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (list.items.isEmpty)
                JobPanel(
                  child: Text(
                    tr(
                      'Chưa dùng Credit nào. Mỗi lần nhờ AI tối ưu nội dung sẽ hiện ở đây.',
                      'No Credit used yet. Each AI improvement will show here.',
                    ),
                    style: workspaceText(12),
                  ),
                ),
              for (final tx in list.items) _TxRow(tx: tx),
              LoadMoreFooter(
                loading: list.loadingMore,
                failed: list.moreFailed,
                onRetry: () => ref
                    .read(creditHistoryProvider.notifier)
                    .loadMore(retry: true),
                skeleton: const LoadMoreBlock(height: 52),
              ),
            ],
          ),
        ),
      ],
    ),
  );
}

class _PlanPanel extends ConsumerWidget {
  const _PlanPanel({required this.me});
  final BillingMe me;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final assets = ref.watch(assetLimitProvider).value;
    final jobs = ref.watch(jobLimitProvider).value;
    final projects = [
      if (assets != null) _limitText(assets, tr('tài sản', 'assets')),
      if (jobs != null) _limitText(jobs, 'job'),
    ];
    final (status, ok) = switch (me.status) {
      'grace' => (tr('Đã hết kỳ', 'Period ended'), false),
      'expired' => (tr('Đã hết hạn', 'Expired'), false),
      _ => (tr('Đang hoạt động', 'Active'), true),
    };
    return JobPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  tr(
                    'Gói hiện tại: ${_planName(me.plan)}',
                    'Current plan: ${_planName(me.plan)}',
                  ),
                  style: workspaceText(14, strong: true),
                ),
              ),
              WorkspaceBadge(status, neutral: !ok),
            ],
          ),
          const SizedBox(height: AppSpacing.xs),
          if (me.periodEnd case final end?)
            Text(
              tr(
                'Kỳ đến ${formatDate(end)}',
                'Period until ${formatDate(end)}',
              ),
              style: workspaceText(12),
            ),
          if (me.status == 'grace' && me.graceEnd != null)
            Text(
              tr(
                'Vẫn dùng được đến ${formatDate(me.graceEnd!)}',
                'Still usable until ${formatDate(me.graceEnd!)}',
              ),
              style: workspaceText(12),
            ),
          if (projects.isNotEmpty)
            Text(
              '${tr('Dự án', 'Projects')}: ${projects.join(', ')}',
              style: workspaceText(12),
            ),
          const SizedBox(height: AppSpacing.sm),
          const StorePurchaseNotice(),
        ],
      ),
    );
  }
}

class _CreditPanel extends StatelessWidget {
  const _CreditPanel({required this.wallet});
  final CreditWallet wallet;

  @override
  Widget build(BuildContext context) {
    final parts = [
      (tr('Đã dùng', 'Used'), wallet.periodUsed, AppColors.textSecondary),
      (tr('Đang xử lý', 'Processing'), wallet.held, AppColors.warning),
      (tr('Còn lại', 'Left'), wallet.balance, AppColors.primary),
    ];
    return JobPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            '${wallet.balance}',
            style: AppTypography.headingXL.copyWith(fontSize: 44, height: 1.1),
          ),
          Text(
            tr('Credit còn lại', 'Credit left'),
            style: workspaceText(13, strong: true),
          ),
          if (wallet.periodEnd case final end?)
            Text(
              tr(
                'Dùng được đến ${formatDate(end)}. Credit còn lại không chuyển sang tháng sau.',
                'Usable until ${formatDate(end)}. Unused Credit does not carry over.',
              ),
              style: workspaceText(12),
            ),
          const SizedBox(height: AppSpacing.md),
          Semantics(
            label: tr(
              'Đã dùng ${wallet.periodUsed}, đang xử lý ${wallet.held}, còn lại ${wallet.balance} Credit',
              '${wallet.periodUsed} used, ${wallet.held} processing, ${wallet.balance} Credit left',
            ),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(5),
              child: SizedBox(
                height: 10,
                child: ColoredBox(
                  color: AppColors.borderSoft,
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      for (final (_, value, color) in parts)
                        if (value > 0)
                          Expanded(
                            flex: value,
                            child: ColoredBox(color: color),
                          ),
                    ],
                  ),
                ),
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          ExcludeSemantics(
            child: Wrap(
              spacing: AppSpacing.md,
              runSpacing: AppSpacing.xs,
              children: [
                for (final (label, value, color) in parts)
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      DecoratedBox(
                        decoration: BoxDecoration(
                          color: color,
                          shape: BoxShape.circle,
                        ),
                        child: const SizedBox.square(dimension: 8),
                      ),
                      const SizedBox(width: AppSpacing.xs),
                      Text('$label $value', style: workspaceText(12)),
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

class _PricesPanel extends StatelessWidget {
  const _PricesPanel({required this.prices});
  final List<AiPrice> prices;

  @override
  Widget build(BuildContext context) => JobPanel(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          tr('Giá mỗi lần', 'Price per run'),
          style: workspaceText(13, strong: true),
        ),
        for (final p in prices)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.sm),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(_actionName(p.action), style: workspaceText(12)),
                Text(
                  tr(
                    '${p.shortCost} Credit đến ${p.longThreshold} ký tự, ${p.longCost} Credit nếu dài hơn',
                    '${p.shortCost} Credit up to ${p.longThreshold} characters, ${p.longCost} Credit if longer',
                  ),
                  style: workspaceText(11),
                ),
              ],
            ),
          ),
        const SizedBox(height: AppSpacing.sm),
        Text(
          tr(
            'Chỉ trừ khi bạn xác nhận và AI trả kết quả. Lỗi thì Credit được hoàn.',
            'Only deducted when you confirm and AI returns a result. On errors the Credit is refunded.',
          ),
          style: workspaceText(11),
        ),
      ],
    ),
  );
}

class _TxRow extends StatelessWidget {
  const _TxRow({required this.tx});
  final CreditTx tx;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(_txName(tx), style: workspaceText(12, strong: true)),
              if (tx.createdAt case final at?)
                Text(formatDateTime(at), style: workspaceText(11)),
            ],
          ),
        ),
        const SizedBox(width: AppSpacing.md),
        Text(
          tx.amount > 0
              ? '+${tx.amount}'
              : tx.amount < 0
              ? '${tx.amount}'
              : '',
          style: workspaceText(13, strong: true),
        ),
      ],
    ),
  );
}
