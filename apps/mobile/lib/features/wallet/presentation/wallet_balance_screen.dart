import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/providers/core_providers.dart';
import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_gradients.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/config/theme/ref_tokens.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/app_text.dart';
import '../../../shared/widgets/async_view.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/wallet_preview.dart';
import '../data/wallet_repository.dart';
import '../providers/wallet_providers.dart';
import 'widgets/wallet_ui.dart';

/// P7 (X15): no deposit / withdraw / transfer / stake. VND sits in escrow
/// per order; AVAX is only the linked wallet's Fuji balance (demo).
class WalletBalanceScreen extends ConsumerWidget {
  const WalletBalanceScreen({super.key, required this.inbox});

  final InboxPreview inbox;

  void _history(BuildContext context, WalletFlow flow) => context.push(
    Uri(
      path: RouteNames.walletHistory,
      queryParameters: {'type': flow.name},
    ).toString(),
  );

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final store = ref.watch(appConfigProvider).storeBuild;
    return WalletFrame(
      inbox: inbox,
      title: store ? 'Thu nhập & chi tiêu' : 'Ví của bạn',
      subtitle: store
          ? 'Tiền bảo chứng theo đơn hàng của bạn'
          : 'Tiền bảo chứng theo đơn hàng và ví blockchain của bạn',
      children: [
        if (!store) ...[
          _BalanceCard(address: ref.watch(walletAddressProvider).value),
          const SizedBox(height: 12),
        ],
        AsyncView(
          value: ref.watch(escrowSummaryProvider),
          onRetry: () => ref.invalidate(escrowSummaryProvider),
          data: (s) => _summary(context, s),
        ),
        const SizedBox(height: 12),
        const WalletPanel(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              _WalletLink(
                'Lịch sử giao dịch',
                Icons.receipt_long_outlined,
                RouteNames.walletHistory,
              ),
              _WalletLink(
                'Thu nhập',
                Icons.trending_up_rounded,
                RouteNames.walletEarnings,
              ),
              _WalletLink(
                'Chi tiêu',
                Icons.bar_chart_rounded,
                RouteNames.walletSpending,
              ),
              _WalletLink(
                'Tài khoản nhận tiền',
                Icons.account_balance_outlined,
                RouteNames.profilePayout,
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _summary(BuildContext context, EscrowSummary s) => WalletPanel(
    padding: const EdgeInsets.symmetric(horizontal: 10),
    child: Column(
      children: [
        for (final (i, (title, caption, amount, icon, color, flow))
            in <(String, String, int, IconData, Color, WalletFlow)>[
              (
                'Đang bảo chứng',
                'đơn bán trong thời hạn khiếu nại',
                s.sellerInEscrow + s.sellerHoldback,
                Icons.lock_outline_rounded,
                RefTokens.warnText,
                WalletFlow.income,
              ),
              (
                'Chờ chi trả',
                'sẽ chuyển vào tài khoản nhận tiền',
                s.sellerScheduled,
                Icons.schedule_rounded,
                RefTokens.blue,
                WalletFlow.income,
              ),
              (
                'Đã nhận',
                'đã chuyển cho bạn',
                s.sellerPaidOut,
                Icons.account_balance_wallet_outlined,
                RefTokens.successText,
                WalletFlow.income,
              ),
              (
                'Đơn mua đang giữ',
                'tiền bạn trả, chưa chuyển cho người bán',
                s.buyerInEscrow,
                Icons.shopping_bag_outlined,
                AppColors.aiAccent,
                WalletFlow.spending,
              ),
              if (s.buyerRefunded > 0)
                (
                  'Đã hoàn',
                  'về tài khoản đã thanh toán',
                  s.buyerRefunded,
                  Icons.undo_rounded,
                  RefTokens.cardMeta,
                  WalletFlow.spending,
                ),
            ].indexed) ...[
          if (i > 0) const Divider(height: 1, color: RefTokens.statDivider),
          _BalanceRow(
            title,
            caption,
            amount,
            icon,
            color,
            onTap: () => _history(context, flow),
          ),
        ],
      ],
    ),
  );
}

class _BalanceCard extends ConsumerWidget {
  const _BalanceCard({required this.address});

  final String? address;

  Future<void> _copy(BuildContext context, String a) async {
    await Clipboard.setData(ClipboardData(text: a));
    if (context.mounted) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          const SnackBar(content: Text('Đã sao chép địa chỉ ví.')),
        );
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final a = address;
    final balance = a == null ? null : ref.watch(fujiBalanceProvider(a));
    return Container(
      decoration: BoxDecoration(
        gradient: AppGradients.wallet,
        borderRadius: AppRadius.cardMD,
      ),
      padding: const EdgeInsets.fromLTRB(14, 16, 14, 16),
      child: Stack(
        children: [
          const Positioned(
            right: 4,
            top: 17,
            child: ExcludeSemantics(
              child: Icon(
                Icons.change_history_rounded,
                size: 72,
                color: AppColors.brandCobaltDeep,
              ),
            ),
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Wrap(
                spacing: 7,
                runSpacing: 3,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  CircleAvatar(
                    radius: 15,
                    backgroundColor: AppColors.brandCobaltDeep,
                    child: Icon(
                      Icons.link_rounded,
                      color: Colors.white,
                      size: 18,
                    ),
                  ),
                  AppText.label('Avalanche Fuji', color: Colors.white),
                ],
              ),
              const SizedBox(height: 7),
              AppText.display(switch (balance) {
                null => 'Chưa liên kết ví',
                AsyncValue(:final value?) => '$value AVAX',
                AsyncValue(hasError: true) => '— AVAX',
                _ => '… AVAX',
              }, color: Colors.white),
              const AppText.bodySM(
                'Số dư ví trên mạng thử nghiệm, không quy đổi ra VND',
                color: AppColors.textOnDarkSub,
              ),
              const SizedBox(height: 7),
              const WalletTag(
                'Testnet · Demo',
                color: AppColors.brandCobaltCyan,
              ),
              if (a != null) ...[
                const SizedBox(height: 10),
                DecoratedBox(
                  decoration: BoxDecoration(
                    color: AppColors.brandCobalt.withValues(alpha: .18),
                    borderRadius: AppRadius.input,
                  ),
                  child: Row(
                    children: [
                      const SizedBox(width: 8),
                      const Icon(
                        Icons.shield_outlined,
                        size: 16,
                        color: AppColors.textOnDarkSub,
                      ),
                      const SizedBox(width: 6),
                      Expanded(
                        child: AppText(
                          shortHash(a),
                          style: AppTypography.monoSM,
                          color: Colors.white,
                        ),
                      ),
                      IconButton(
                        tooltip: 'Sao chép địa chỉ ví',
                        icon: const Icon(
                          Icons.copy_rounded,
                          size: 16,
                          color: Colors.white,
                        ),
                        onPressed: () => _copy(context, a),
                      ),
                    ],
                  ),
                ),
              ] else ...[
                const SizedBox(height: 6),
                TextButton(
                  onPressed: () => context.push(RouteNames.settingsWallets),
                  style: TextButton.styleFrom(foregroundColor: Colors.white),
                  child: const Text('Liên kết ví'),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

class _BalanceRow extends StatelessWidget {
  const _BalanceRow(
    this.title,
    this.caption,
    this.amount,
    this.icon,
    this.color, {
    required this.onTap,
  });
  final String title, caption;
  final int amount;
  final IconData icon;
  final Color color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => InkWell(
    onTap: onTap,
    child: Padding(
      padding: const EdgeInsets.symmetric(vertical: 14),
      child: Row(
        children: [
          WalletGlyph(icon, color, size: 43),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                AppText.label(title, color: RefTokens.ink),
                AppText.bodySM(caption, color: RefTokens.cardMeta),
              ],
            ),
          ),
          const SizedBox(width: 5),
          Flexible(
            child: AppText(
              formatVnd(amount),
              style: AppTypography.priceSmall,
              color: RefTokens.ink,
              align: TextAlign.end,
            ),
          ),
          const Icon(
            Icons.chevron_right_rounded,
            size: 18,
            color: RefTokens.ink,
          ),
        ],
      ),
    ),
  );
}

class _WalletLink extends StatelessWidget {
  const _WalletLink(this.label, this.icon, this.route);
  final String label, route;
  final IconData icon;

  @override
  Widget build(BuildContext context) => ListTile(
    leading: Icon(icon, color: RefTokens.blue),
    title: AppText.label(label),
    trailing: const Icon(Icons.chevron_right_rounded),
    onTap: () => context.push(route),
  );
}
