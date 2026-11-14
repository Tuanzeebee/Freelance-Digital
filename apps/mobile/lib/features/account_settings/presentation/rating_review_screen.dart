import 'package:flutter/material.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/account_settings_preview.dart';
import 'widgets/account_settings_ui.dart';

class RatingReviewScreen extends StatefulWidget {
  const RatingReviewScreen({
    super.key,
    required this.preview,
    required this.inbox,
  });

  final AccountSettingsPreview preview;
  final InboxPreview inbox;

  @override
  State<RatingReviewScreen> createState() => _RatingReviewScreenState();
}

class _RatingReviewScreenState extends State<RatingReviewScreen> {
  static const _example =
      'Rất hài lòng với chất lượng công việc. Giao tiếp tốt, đúng deadline và chuyên môn cao.';
  final _comment = TextEditingController(text: _example);
  ReviewRole _role = ReviewRole.client;
  int _stars = 4;
  bool _missingComment = false;

  @override
  void dispose() {
    _comment.dispose();
    super.dispose();
  }

  void _selectRole(ReviewRole role) {
    if (role == _role) return;
    final saved = widget.preview.reviews[role];
    setState(() {
      _role = role;
      _stars = saved?.stars ?? 4;
      _comment.text = saved?.comment ?? _example;
      _missingComment = false;
    });
  }

  void _send() {
    final comment = _comment.text.trim();
    if (comment.isEmpty) {
      setState(() => _missingComment = true);
      return;
    }
    FocusScope.of(context).unfocus();
    setState(() {
      widget.preview.reviews[_role] = (stars: _stars, comment: comment);
    });
  }

  @override
  Widget build(BuildContext context) {
    final saved = widget.preview.reviews[_role];
    return AccountSettingsFrame(
      inbox: widget.inbox,
      avatar: _role.avatar,
      title: 'Đánh giá & nhận xét',
      description:
          'Sau khi hoàn thành giao dịch, cả hai bên có thể đánh giá để xây dựng cộng đồng minh bạch và đáng tin cậy.',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AccountPanel(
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
                        'Phát triển Smart Contract cho DeFi',
                        style: AppTypography.labelSM.copyWith(
                          color: AppColors.textPrimary,
                        ),
                      ),
                      const SizedBox(height: 4),
                      const Text(
                        '#PRJ-2024-0012  •  15/06/2024',
                        style: AppTypography.bodySM,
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
                      'Hoàn thành',
                      style: AppTypography.labelSM.copyWith(
                        color: AppColors.textPrimary,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 5),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              for (final role in ReviewRole.values)
                Expanded(
                  child: Padding(
                    padding: EdgeInsets.only(
                      left: role == ReviewRole.client ? 5 : 0,
                    ),
                    child: _RoleCard(
                      role: role,
                      selected: _role == role,
                      onTap: () => _selectRole(role),
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 16),
          if (saved == null) ...[
            const Text('Đánh giá tổng thể', style: AppTypography.headingSM),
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
                final score = Text(
                  '$_stars / 5 sao',
                  style: AppTypography.labelMD,
                );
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
            const Text('Nhận xét của bạn', style: AppTypography.headingSM),
            const SizedBox(height: 6),
            TextField(
              key: const Key('account-review-comment'),
              controller: _comment,
              minLines: 3,
              maxLines: 5,
              maxLength: 500,
              style: AppTypography.bodySM.copyWith(
                color: AppColors.textPrimary,
              ),
              decoration: accountField().copyWith(
                errorText: _missingComment ? 'Nhập nhận xét của bạn.' : null,
              ),
              onChanged: (_) {
                if (_missingComment) setState(() => _missingComment = false);
              },
            ),
            AccountAction('Gửi đánh giá', onPressed: _send),
          ] else
            AccountPanel(
              tint: AppColors.verifiedBg,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Đã gửi đánh giá mẫu',
                    style: AppTypography.headingSM,
                  ),
                  const SizedBox(height: 4),
                  Text(
                    '${saved.stars} / 5 sao cho ${_role.partner.displayName}',
                    style: AppTypography.labelLG,
                  ),
                  Text(saved.comment, style: AppTypography.bodyMD),
                ],
              ),
            ),
          const SizedBox(height: 10),
          Row(
            children: [
              const Expanded(
                child: Text(
                  'Đánh giá trên hồ sơ',
                  style: AppTypography.headingSM,
                ),
              ),
              TextButton(
                onPressed: () => showModalBottomSheet<void>(
                  context: context,
                  builder: (_) => const SafeArea(
                    child: SingleChildScrollView(
                      padding: EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text('Nhận xét mẫu'),
                          SizedBox(height: 10),
                          _SampleReview(),
                        ],
                      ),
                    ),
                  ),
                ),
                child: const Text('Xem tất cả →'),
              ),
            ],
          ),
          const _ReviewSummary(),
          const SizedBox(height: 10),
          const _SampleReview(),
        ],
      ),
    );
  }
}

class _RoleCard extends StatelessWidget {
  const _RoleCard({
    required this.role,
    required this.selected,
    required this.onTap,
  });

  final ReviewRole role;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    selected: selected,
    child: Material(
      color: selected
          ? AppColors.primary.withValues(alpha: .05)
          : AppColors.surfaceSecondary,
      borderRadius: AppRadius.cardSM,
      child: InkWell(
        key: ValueKey('account-review-role-${role.name}'),
        onTap: onTap,
        borderRadius: AppRadius.cardSM,
        child: Padding(
          padding: const EdgeInsets.all(8),
          child: Row(
            children: [
              AccountAvatar(role.avatar, size: 39),
              const SizedBox(width: 6),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(role.label, style: AppTypography.labelSM),
                    Text(
                      role.displayName,
                      style: AppTypography.labelMD.copyWith(
                        color: AppColors.textPrimary,
                      ),
                    ),
                    Text(
                      selected ? 'Vai của bạn' : 'Bạn đang đánh giá',
                      style: AppTypography.sized(
                        10.5,
                        base: AppTypography.bodySM,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}

class _ReviewSummary extends StatelessWidget {
  const _ReviewSummary();

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      final stack =
          constraints.maxWidth / MediaQuery.textScalerOf(context).scale(1) <
          255;
      final score = Padding(
        padding: const EdgeInsets.fromLTRB(8, 0, 16, 0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text.rich(
              TextSpan(
                children: [
                  TextSpan(
                    text: '4.9',
                    style: AppTypography.sized(
                      36,
                      base: AppTypography.displayLarge,
                    ),
                  ),
                  TextSpan(
                    text: ' / 5',
                    style: AppTypography.headingLG.copyWith(
                      color: AppColors.textHint,
                    ),
                  ),
                ],
              ),
            ),
            const _SmallStars(),
            const SizedBox(height: 3),
            const Text('Từ 128 đánh giá', style: AppTypography.bodySM),
          ],
        ),
      );
      const distribution = _Distribution();
      if (stack) {
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [score, const SizedBox(height: 10), distribution],
        );
      }
      return Row(
        children: [
          score,
          const Expanded(child: distribution),
        ],
      );
    },
  );
}

class _Distribution extends StatelessWidget {
  const _Distribution();

  static const _percent = [78, 18, 3, 1, 0];

  @override
  Widget build(BuildContext context) => Column(
    children: [
      for (final (index, value) in _percent.indexed)
        Row(
          children: [
            SizedBox(
              width: MediaQuery.textScalerOf(context).scale(12) + 16,
              child: Row(
                children: [
                  Text('${5 - index}', style: AppTypography.labelSM),
                  const SizedBox(width: 3),
                  const Icon(
                    Icons.star_rounded,
                    size: 11,
                    color: AppColors.textHint,
                  ),
                ],
              ),
            ),
            Expanded(
              child: LinearProgressIndicator(
                value: value / 100,
                minHeight: 5,
                borderRadius: AppRadius.chip,
                backgroundColor: AppColors.border,
                color: AppColors.primary,
              ),
            ),
            SizedBox(
              width: MediaQuery.textScalerOf(context).scale(11) * 3 + 5,
              child: Text(
                '$value%',
                textAlign: TextAlign.end,
                style: AppTypography.labelSM,
              ),
            ),
          ],
        ),
    ],
  );
}

class _SmallStars extends StatelessWidget {
  const _SmallStars();

  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      for (var i = 0; i < 5; i++)
        const Icon(Icons.star_rounded, size: 16, color: AppColors.warning),
    ],
  );
}

class _SampleReview extends StatelessWidget {
  const _SampleReview();

  @override
  Widget build(BuildContext context) => const AccountPanel(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            AccountAvatar('avatar-client', size: 33),
            SizedBox(width: 8),
            Expanded(
              child: Wrap(
                spacing: 8,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Text('Lê Hoàng Nam', style: AppTypography.labelLG),
                  _SmallStars(),
                  Text('12/06/2024', style: AppTypography.labelSM),
                ],
              ),
            ),
          ],
        ),
        SizedBox(height: 5),
        Text(
          'Làm việc rất chuyên nghiệp, hiểu rõ yêu cầu và chủ động đề xuất giải pháp tốt. Sẽ tiếp tục hợp tác trong các dự án sau!',
          style: AppTypography.bodySM,
        ),
      ],
    ),
  );
}
