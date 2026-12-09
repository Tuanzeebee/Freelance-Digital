import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../shared/widgets/app_text.dart';
import '../../../../shared/widgets/async_view.dart';
import '../../data/orders_preview.dart';
import '../../data/orders_store.dart';
import '../../../../core/config/app_prefs.dart';

/// ADR-053 D10: confirming pays the seller, so the buyer reads what changes,
/// ticks the check and waits three seconds. True when the order was confirmed.
Future<bool> showConfirmCompletionSheet(
  BuildContext context, {
  required Order order,
  required OrdersStore orders,
  required VoidCallback onChat,
}) async {
  final done = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    enableDrag: false,
    useSafeArea: true,
    backgroundColor: AppColors.surface,
    builder: (_) =>
        ConfirmCompletionSheet(order: order, orders: orders, onChat: onChat),
  );
  return done == true;
}

class ConfirmCompletionSheet extends StatefulWidget {
  const ConfirmCompletionSheet({
    super.key,
    required this.order,
    required this.orders,
    required this.onChat,
  });

  final Order order;
  final OrdersStore orders;
  final VoidCallback onChat;

  @override
  State<ConfirmCompletionSheet> createState() => _ConfirmCompletionSheetState();
}

class _ConfirmCompletionSheetState extends State<ConfirmCompletionSheet> {
  static const _waitSeconds = 3;

  int _left = _waitSeconds;
  bool _checked = false;
  bool _sending = false;
  String? _error;
  late final Timer _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (_left <= 1) timer.cancel();
      setState(() => _left -= 1);
    });
  }

  @override
  void dispose() {
    _timer.cancel();
    super.dispose();
  }

  Future<void> _confirm() async {
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      await widget.orders.confirm(widget.order);
      if (mounted) Navigator.pop(context, true);
    } on Object catch (e) {
      if (mounted) {
        setState(() {
          _sending = false;
          _error = errorText(e);
        });
      }
    }
  }

  String get _label => _sending
      ? tr('Đang xác nhận…', 'Confirming…')
      : _left > 0
      ? tr('Xác nhận (${_left}s)', 'Confirm (${_left}s)')
      : tr('Xác nhận hoàn tất', 'Confirm completion');

  @override
  Widget build(BuildContext context) {
    final order = widget.order;
    final days = order.postReleaseClaimDays;
    final within = days > 0
        ? tr('$days ngày', '$days days')
        : tr('thời hạn quy định', 'the set period');
    final claims = order.claimsAfterRelease;
    final ready = _left == 0 && _checked && !_sending;
    return PopScope(
      canPop: !_sending,
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.sizeOf(context).height * .86,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.screenH,
                  0,
                  AppSpacing.screenH,
                  AppSpacing.md,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    AppText.headingMD(
                      tr(
                        'Bạn đã kiểm tra sản phẩm chưa?',
                        'Have you checked the product?',
                      ),
                      color: AppColors.textPrimary,
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    AppText.body(
                      tr(
                        'Hãy mở thử tệp tải xuống, mã nguồn, tài liệu và xem lại quyền sử dụng trước khi xác nhận.',
                        'Open the downloaded files, source code and docs, and review the usage rights before confirming.',
                      ),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    _Warning(
                      claims
                          ? tr(
                              'Phát sinh lỗi sau khi xác nhận? Bạn báo được ngay, bất cứ lúc nào trong $within: mở đơn này trong Đơn hàng của tôi rồi bấm Báo lỗi sau mua.',
                              'Found a problem after confirming? You can report it any time within $within: open this order in My orders and tap Report after purchase.',
                            )
                          : tr(
                              'Đơn này không báo lỗi được sau khi xác nhận.',
                              'This order cannot be reported after confirming.',
                            ),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    _Bullet(
                      tr(
                        'Tiền sẽ chuyển cho người bán và đơn được đánh dấu hoàn tất.',
                        'The money goes to the seller and the order is marked complete.',
                      ),
                    ),
                    if (claims)
                      _Bullet(
                        tr(
                          'Khi báo lỗi sau xác nhận, số tiền hoàn tối đa chỉ còn phần Prova đang giữ lại của đơn, không phải toàn bộ đơn.',
                          'If you report after confirming, the most you can get back is the part Prova still holds for the order, not the whole order.',
                        ),
                      ),
                    const SizedBox(height: AppSpacing.sm),
                    AppText.body(
                      tr(
                        'Đang có vấn đề thì đừng xác nhận. Hãy nhắn người bán; nếu họ không trả lời hoặc không xử lý, chụp lại đoạn tin nhắn và đính kèm khi Báo vấn đề.',
                        'If something is wrong, do not confirm. Message the seller; if they do not reply or fix it, take a screenshot of the chat and attach it when you report a problem.',
                      ),
                    ),
                    Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: TextButton.icon(
                        onPressed: _sending ? null : widget.onChat,
                        style: TextButton.styleFrom(
                          minimumSize: const Size(44, 44),
                          padding: EdgeInsets.zero,
                        ),
                        icon: const Icon(
                          Icons.chat_bubble_outline_rounded,
                          size: 18,
                        ),
                        label: Text(tr('Nhắn người bán', 'Message seller')),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            Divider(height: 1, color: AppColors.borderSoft),
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.lg,
                  AppSpacing.xs,
                  AppSpacing.lg,
                  AppSpacing.md,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    CheckboxListTile(
                      key: const Key('confirm-completion-check'),
                      contentPadding: EdgeInsets.zero,
                      controlAffinity: ListTileControlAffinity.leading,
                      value: _checked,
                      onChanged: _sending
                          ? null
                          : (v) => setState(() => _checked = v ?? false),
                      title: AppText.label(
                        tr(
                          'Tôi đã kiểm tra sản phẩm và đồng ý xác nhận hoàn tất.',
                          'I have checked the product and agree to confirm completion.',
                        ),
                        color: AppColors.textPrimary,
                      ),
                    ),
                    if (_error case final error?)
                      Padding(
                        padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                        child: AppText.bodySM(error, color: AppColors.error),
                      ),
                    Row(
                      children: [
                        Expanded(
                          flex: 2,
                          child: OutlinedButton(
                            onPressed: _sending
                                ? null
                                : () => Navigator.pop(context, false),
                            style: OutlinedButton.styleFrom(
                              minimumSize: const Size.fromHeight(48),
                              padding: const EdgeInsets.symmetric(
                                horizontal: AppSpacing.sm,
                              ),
                              foregroundColor: AppColors.textPrimary,
                              side: BorderSide(color: AppColors.border),
                              shape: RoundedRectangleBorder(
                                borderRadius: AppRadius.button,
                              ),
                              textStyle: AppTypography.labelLG,
                            ),
                            child: Text(
                              tr('Quay lại', 'Back'),
                              textAlign: TextAlign.center,
                            ),
                          ),
                        ),
                        const SizedBox(width: AppSpacing.sm),
                        Expanded(
                          flex: 3,
                          child: FilledButton(
                            key: const Key('confirm-completion-submit'),
                            onPressed: ready ? _confirm : null,
                            style: FilledButton.styleFrom(
                              backgroundColor: AppColors.primary,
                              minimumSize: const Size.fromHeight(48),
                              padding: const EdgeInsets.symmetric(
                                horizontal: AppSpacing.sm,
                              ),
                              shape: RoundedRectangleBorder(
                                borderRadius: AppRadius.button,
                              ),
                              textStyle: AppTypography.labelLG,
                            ),
                            child: Text(_label, textAlign: TextAlign.center),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Warning extends StatelessWidget {
  const _Warning(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: AppColors.error.withValues(alpha: .07),
      border: Border.all(color: AppColors.error.withValues(alpha: .25)),
      borderRadius: AppRadius.cardSM,
    ),
    child: Padding(
      padding: const EdgeInsets.all(AppSpacing.md),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(
            Icons.warning_amber_rounded,
            size: 18,
            color: AppColors.error,
          ),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: AppText.bodySM(
              text,
              color: AppColors.textPrimary,
              weight: FontWeight.w600,
            ),
          ),
        ],
      ),
    ),
  );
}

class _Bullet extends StatelessWidget {
  const _Bullet(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: AppSpacing.xs),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const AppText.body('•  '),
        Expanded(child: AppText.body(text)),
      ],
    ),
  );
}
