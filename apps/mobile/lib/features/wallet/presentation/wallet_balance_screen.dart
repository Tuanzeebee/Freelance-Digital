import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_gradients.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/config/theme/ref_tokens.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/app_text.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/wallet_preview.dart';
import 'widgets/wallet_ui.dart';

class WalletBalanceScreen extends StatelessWidget {
  const WalletBalanceScreen({super.key, required this.inbox});
  final InboxPreview inbox;

  @override
  Widget build(BuildContext context) => WalletFrame(
    inbox: inbox,
    title: 'Ví của bạn',
    subtitle: 'Quản lý tài sản blockchain của bạn trên Prova',
    children: [
      _BalanceCard(
        onQr: () => _showDemo(
          context,
          'Địa chỉ ví mẫu',
          'Địa chỉ minh họa: ${WalletPreview.shortAddress}',
        ),
      ),
      const SizedBox(height: 12),
      Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (final (index, (icon, title, caption)) in const [
            (Icons.arrow_downward_rounded, 'Nạp tiền', 'Deposit'),
            (Icons.arrow_upward_rounded, 'Rút tiền', 'Withdraw'),
            (Icons.near_me_outlined, 'Chuyển tiền', 'Transfer'),
          ].indexed) ...[
            if (index > 0) const SizedBox(width: 5),
            Expanded(
              child: WalletPanel(
                padding: EdgeInsets.zero,
                child: InkWell(
                  onTap: () => _showDemo(
                    context,
                    title,
                    'Đây là thao tác mô phỏng trên ví Fuji của Prova.',
                  ),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 3,
                      vertical: 14,
                    ),
                    child: Column(
                      children: [
                        CircleAvatar(
                          radius: 21,
                          backgroundColor: RefTokens.blue,
                          foregroundColor: Colors.white,
                          child: Icon(icon, size: 22),
                        ),
                        const SizedBox(height: 5),
                        AppText.label(
                          title,
                          color: RefTokens.ink,
                          align: TextAlign.center,
                        ),
                        AppText.bodySM(
                          caption,
                          color: RefTokens.cardMeta,
                          align: TextAlign.center,
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ],
        ],
      ),
      const SizedBox(height: 12),
      WalletPanel(
        padding: const EdgeInsets.symmetric(horizontal: 10),
        child: Column(
          children: [
            _BalanceRow(
              'Khả dụng',
              'Available',
              WalletPreview.available,
              Icons.account_balance_wallet_outlined,
              RefTokens.successText,
              onTap: () => context.push(RouteNames.walletHistory),
            ),
            const Divider(height: 1, color: RefTokens.statDivider),
            _BalanceRow(
              'Đang ký quỹ',
              'In Escrow',
              WalletPreview.escrow,
              Icons.lock_outline_rounded,
              RefTokens.warnText,
              onTap: () => _openHistory(context, WalletActivityType.escrow),
            ),
            const Divider(height: 1, color: RefTokens.statDivider),
            _BalanceRow(
              'Đã stake',
              'Staked',
              WalletPreview.staked,
              Icons.layers_rounded,
              AppColors.aiAccent,
              onTap: () => _openHistory(context, WalletActivityType.staking),
            ),
          ],
        ),
      ),
      const SizedBox(height: 12),
      const WalletPanel(
        padding: EdgeInsets.zero,
        child: Column(
          children: [
            _WalletLink(
              'Lịch sử giao dịch ví',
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
          ],
        ),
      ),
    ],
  );

  void _openHistory(BuildContext context, WalletActivityType filter) =>
      context.push(
        Uri(
          path: RouteNames.walletHistory,
          queryParameters: {'type': filter.name},
        ).toString(),
      );

  Future<void> _showDemo(BuildContext context, String title, String body) =>
      showDialog<void>(
        context: context,
        builder: (dialog) => AlertDialog(
          title: Text('$title · Demo Fuji'),
          content: Text(body),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialog),
              child: const Text('Đã hiểu'),
            ),
          ],
        ),
      );
}

class _BalanceCard extends StatelessWidget {
  const _BalanceCard({required this.onQr});
  final VoidCallback onQr;

  @override
  Widget build(BuildContext context) => Container(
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
            AppText.display(
              formatDemoAvax(WalletPreview.balance),
              color: Colors.white,
            ),
            const AppText.bodySM(
              'Tổng số dư mô phỏng',
              color: AppColors.textOnDarkSub,
            ),
            const SizedBox(height: 7),
            const WalletTag('Testnet · Demo', color: AppColors.brandCobaltCyan),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: DecoratedBox(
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
                        const Expanded(
                          child: AppText(
                            WalletPreview.shortAddress,
                            style: AppTypography.monoSM,
                            color: Colors.white,
                          ),
                        ),
                        IconButton(
                          tooltip: 'Sao chép địa chỉ mẫu',
                          icon: const Icon(
                            Icons.copy_rounded,
                            size: 16,
                            color: Colors.white,
                          ),
                          onPressed: () async {
                            await Clipboard.setData(
                              const ClipboardData(
                                text: WalletPreview.shortAddress,
                              ),
                            );
                            if (context.mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                const SnackBar(
                                  content: Text('Đã sao chép địa chỉ mẫu.'),
                                ),
                              );
                            }
                          },
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(width: 6),
                IconButton(
                  tooltip: 'Xem thông tin QR mẫu',
                  onPressed: onQr,
                  style: IconButton.styleFrom(
                    backgroundColor: AppColors.brandCobalt.withValues(
                      alpha: .18,
                    ),
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(
                      borderRadius: AppRadius.input,
                    ),
                  ),
                  icon: const Icon(Icons.qr_code_rounded, size: 20),
                ),
              ],
            ),
          ],
        ),
      ],
    ),
  );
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
      padding: const EdgeInsets.symmetric(vertical: 16),
      child: Row(
        children: [
          WalletGlyph(icon, color, size: 43),
          const SizedBox(width: 8),
          Expanded(
            child: Wrap(
              spacing: 4,
              children: [
                AppText.label(title, color: RefTokens.ink),
                AppText.bodySM('($caption)', color: RefTokens.cardMeta),
              ],
            ),
          ),
          const SizedBox(width: 5),
          Flexible(
            child: AppText(
              formatDemoAvax(amount),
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
