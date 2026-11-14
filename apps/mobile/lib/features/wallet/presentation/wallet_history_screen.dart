import 'package:flutter/material.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/config/theme/ref_tokens.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/app_text.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/wallet_preview.dart';
import 'widgets/wallet_ui.dart';

class WalletHistoryScreen extends StatefulWidget {
  const WalletHistoryScreen({
    super.key,
    required this.inbox,
    this.initialFilter,
  });
  final InboxPreview inbox;
  final WalletActivityType? initialFilter;

  @override
  State<WalletHistoryScreen> createState() => _WalletHistoryScreenState();
}

class _WalletHistoryScreenState extends State<WalletHistoryScreen> {
  late WalletActivityType? _filter = widget.initialFilter;

  @override
  Widget build(BuildContext context) {
    final rows = WalletPreview.activity
        .where((entry) => _filter == null || entry.movement.type == _filter)
        .toList();
    return WalletFrame(
      inbox: widget.inbox,
      title: 'Lịch sử giao dịch ví',
      subtitle: 'Giao dịch AVAX mẫu trên Avalanche Fuji',
      showBack: true,
      children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              for (final type in [null, ...WalletActivityType.values])
                Padding(
                  padding: const EdgeInsets.only(right: 5),
                  child: ChoiceChip(
                    label: Text(type?.label ?? 'Tất cả'),
                    selected: _filter == type,
                    showCheckmark: false,
                    selectedColor: RefTokens.blue,
                    backgroundColor: RefTokens.tagBg,
                    side: BorderSide.none,
                    labelPadding: const EdgeInsets.symmetric(horizontal: 4),
                    padding: const EdgeInsets.symmetric(horizontal: 7),
                    labelStyle: AppTypography.labelSM.copyWith(
                      color: _filter == type
                          ? Colors.white
                          : RefTokens.chipText,
                    ),
                    onSelected: (_) => setState(() => _filter = type),
                  ),
                ),
            ],
          ),
        ),
        const SizedBox(height: 5),
        WalletPanel(
          padding: const EdgeInsets.symmetric(horizontal: 10),
          child: Column(
            children: [
              for (final (index, entry) in rows.indexed) ...[
                if (index != 0)
                  const Divider(height: 1, color: RefTokens.statDivider),
                _ActivityRow(
                  entry: entry,
                  onTap: () => _showActivity(context, entry),
                ),
              ],
              if (rows.isEmpty)
                const Padding(
                  padding: EdgeInsets.all(16),
                  child: AppText.body('Chưa có giao dịch ở nhóm này.'),
                ),
            ],
          ),
        ),
      ],
    );
  }

  Future<void> _showActivity(
    BuildContext context,
    WalletActivity entry,
  ) => showDialog<void>(
    context: context,
    builder: (dialog) => AlertDialog(
      title: Text(entry.movement.title),
      content: Text(
        '${entry.movement.description}\n'
        '${formatDemoAvax(entry.amount, signed: true)} · ${formatDayTime(entry.date)}\n'
        'Avalanche Fuji · Demo',
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(dialog),
          child: const Text('Đóng'),
        ),
      ],
    ),
  );
}

class _ActivityRow extends StatelessWidget {
  const _ActivityRow({required this.entry, required this.onTap});
  final WalletActivity entry;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final (icon, tint) = switch (entry.movement) {
      WalletMovement.escrowIn => (
        Icons.arrow_downward_rounded,
        RefTokens.successText,
      ),
      WalletMovement.escrowOut => (
        Icons.arrow_upward_rounded,
        RefTokens.warnText,
      ),
      WalletMovement.stake => (Icons.layers_rounded, AppColors.aiAccent),
      WalletMovement.unstake => (Icons.publish_rounded, RefTokens.blue),
      WalletMovement.slash => (Icons.gpp_bad_outlined, AppColors.error),
      WalletMovement.platformFee => (
        Icons.receipt_long_rounded,
        RefTokens.iconMuted,
      ),
      WalletMovement.transfer => (Icons.near_me_outlined, RefTokens.blue),
    };
    final date = entry.date;
    final time = MaterialLocalizations.of(context).formatTimeOfDay(
      TimeOfDay.fromDateTime(date),
      alwaysUse24HourFormat: true,
    );
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 15),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            WalletGlyph(icon, tint, size: 41),
            const SizedBox(width: 9),
            Expanded(
              flex: 3,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  AppText.label(entry.movement.title, color: RefTokens.ink),
                  const SizedBox(height: 2),
                  AppText.bodySM(
                    entry.movement.description,
                    color: RefTokens.cardMeta,
                  ),
                  const SizedBox(height: 2),
                  AppText.bodySM(
                    '${formatDate(date)} $time',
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
                    formatDemoAvax(entry.amount, signed: true),
                    style: AppTypography.priceSmall,
                    color: entry.amount >= 0
                        ? RefTokens.successText
                        : AppColors.error,
                    align: TextAlign.end,
                  ),
                  const SizedBox(height: 6),
                  const WalletTag('Hoàn tất', color: RefTokens.successText),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
