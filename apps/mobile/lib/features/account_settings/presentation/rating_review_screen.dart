import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/async_view.dart';
import '../../inbox/data/inbox_preview.dart';
import '../../profile/data/profile_models.dart';
import '../../profile/presentation/widgets/profile_ui.dart';
import '../../profile/providers/profile_providers.dart';
import 'widgets/account_settings_ui.dart';
import '../../../core/config/app_prefs.dart';

/// X20: completed orders waiting for my review (the order decides my side),
/// then the reviews my profile received.
class RatingReviewScreen extends ConsumerStatefulWidget {
  const RatingReviewScreen({super.key, required this.inbox});

  final InboxPreview inbox;

  @override
  ConsumerState<RatingReviewScreen> createState() => _RatingReviewScreenState();
}

class _RatingReviewScreenState extends ConsumerState<RatingReviewScreen> {
  final _comment = TextEditingController();
  String? _selected;
  int _stars = 5;
  bool _missingComment = false;
  bool _busy = false;

  @override
  void dispose() {
    _comment.dispose();
    super.dispose();
  }

  Future<void> _send(String escrowId) async {
    final comment = _comment.text.trim();
    if (comment.isEmpty) {
      setState(() => _missingComment = true);
      return;
    }
    FocusScope.of(context).unfocus();
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    try {
      await ref
          .read(profileRepositoryProvider)
          .createReview(escrowId, _stars, comment);
      ref.invalidate(reviewEligibilityProvider);
      _comment.clear();
      _selected = null;
      _stars = 5;
      messenger.showSnackBar(
        SnackBar(content: Text(tr('Đã gửi đánh giá.', 'Review sent.'))),
      );
    } on Object catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorText(e))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final me = ref.watch(myProfileProvider).value;
    return AccountSettingsFrame(
      inbox: widget.inbox,
      title: tr('Đánh giá & nhận xét', 'Ratings & reviews'),
      description: tr(
        'Sau khi hoàn thành giao dịch, cả hai bên có thể đánh giá để xây dựng cộng đồng minh bạch và đáng tin cậy.',
        'After a completed deal, both sides can leave a review to build an open, trusted community.',
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (me == null)
            const SizedBox.shrink()
          else
            AsyncView(
              value: ref.watch(reviewEligibilityProvider),
              onRetry: () => ref.invalidate(reviewEligibilityProvider),
              data: (all) => _waiting([
                for (final o in all)
                  if (!o.reviewedBy(me.id ?? '')) o,
              ], me.id ?? ''),
            ),
          const SizedBox(height: 10),
          Text(
            tr('Đánh giá trên hồ sơ', 'Profile rating'),
            style: AppTypography.headingSM,
          ),
          if (me != null)
            AsyncView(
              value: ref.watch(profileReviewsProvider(me.username)),
              onRetry: () =>
                  ref.invalidate(profileReviewsProvider(me.username)),
              data: (reviews) => ProfileReviews(
                ratingAvg: me.ratingAvg,
                ratingCount: me.ratingCount,
                reviews: reviews,
              ),
            ),
        ],
      ),
    );
  }

  Widget _waiting(List<ReviewEligibility> orders, String me) {
    if (orders.isEmpty) {
      return AccountPanel(
        child: Text(
          tr(
            'Chưa có đơn nào chờ đánh giá.',
            'No orders waiting for a review.',
          ),
          style: AppTypography.bodyMD,
        ),
      );
    }
    final selected =
        orders.where((o) => o.escrowId == _selected).firstOrNull ??
        orders.first;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          tr('Đơn chờ đánh giá', 'Orders to review'),
          style: AppTypography.headingSM,
        ),
        const SizedBox(height: 6),
        for (final o in orders)
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: _OrderCard(
              order: o,
              me: me,
              selected: o == selected,
              onTap: () => setState(() => _selected = o.escrowId),
            ),
          ),
        const SizedBox(height: 10),
        Text(
          tr('Đánh giá tổng thể', 'Overall rating'),
          style: AppTypography.headingSM,
        ),
        LayoutBuilder(
          builder: (context, constraints) {
            final stars = Row(
              children: [
                for (var i = 1; i <= 5; i++)
                  Expanded(
                    child: IconButton(
                      tooltip: '$i sao',
                      onPressed: () => setState(() => _stars = i),
                      padding: EdgeInsets.zero,
                      icon: Icon(
                        Icons.star_rounded,
                        size: 31,
                        color: i <= _stars
                            ? AppColors.primary
                            : AppColors.textHint,
                      ),
                    ),
                  ),
              ],
            );
            final score = Text('$_stars / 5 sao', style: AppTypography.labelMD);
            if (constraints.maxWidth /
                    MediaQuery.textScalerOf(context).scale(1) <
                280) {
              return Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [stars, score],
              );
            }
            return Row(
              children: [
                Expanded(child: stars),
                const SizedBox(width: 8),
                score,
              ],
            );
          },
        ),
        const SizedBox(height: 8),
        Text(
          tr('Nhận xét của bạn', 'Your review'),
          style: AppTypography.headingSM,
        ),
        const SizedBox(height: 6),
        TextField(
          key: const Key('account-review-comment'),
          controller: _comment,
          minLines: 3,
          maxLines: 5,
          maxLength: 2000,
          style: AppTypography.bodySM.copyWith(color: AppColors.textPrimary),
          decoration: accountField().copyWith(
            errorText: _missingComment
                ? tr('Nhập nhận xét của bạn.', 'Write your review.')
                : null,
          ),
          onChanged: (_) {
            if (_missingComment) setState(() => _missingComment = false);
          },
        ),
        AccountAction(
          tr('Gửi đánh giá', 'Send review'),
          onPressed: _busy ? null : () => _send(selected.escrowId),
        ),
      ],
    );
  }
}

class _OrderCard extends StatelessWidget {
  const _OrderCard({
    required this.order,
    required this.me,
    required this.selected,
    required this.onTap,
  });

  final ReviewEligibility order;
  final String me;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final id = order.escrowId;
    final side = me == order.buyerId
        ? tr('người mua', 'buyer')
        : tr('người bán', 'seller');
    final amount = order.amount == null ? '' : ' · ${moneyText(order.amount!)}';
    return Material(
      color: AppColors.surface,
      shape: RoundedRectangleBorder(
        borderRadius: AppRadius.cardSM,
        side: BorderSide(
          color: selected ? AppColors.primary : AppColors.borderSoft,
        ),
      ),
      child: InkWell(
        borderRadius: AppRadius.cardSM,
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(11),
          child: Row(
            children: [
              const Icon(
                Icons.receipt_long_outlined,
                color: AppColors.primary,
                size: 27,
              ),
              const SizedBox(width: 9),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      tr(
                        'Đơn #${id.length > 8 ? id.substring(0, 8) : id}',
                        'Order #${id.length > 8 ? id.substring(0, 8) : id}',
                      ),
                      style: AppTypography.labelSM.copyWith(
                        color: AppColors.textPrimary,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      tr('Bạn là $side$amount', 'You are the $side$amount'),
                      style: AppTypography.bodySM,
                    ),
                    Text(
                      tr(
                        'Hạn đánh giá ${formatDate(order.reviewDeadline.toLocal())}',
                        'Review by ${formatDate(order.reviewDeadline.toLocal())}',
                      ),
                      style: AppTypography.labelSM,
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 6),
              DecoratedBox(
                decoration: BoxDecoration(
                  color: AppColors.verifiedBg,
                  borderRadius: AppRadius.chip,
                ),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 7,
                    vertical: 5,
                  ),
                  child: Text(
                    tr('Hoàn thành', 'Completed'),
                    style: AppTypography.labelSM.copyWith(
                      color: AppColors.textPrimary,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
