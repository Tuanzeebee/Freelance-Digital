import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/utils/design_scale.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/secondary_button.dart';
import '../../../shared/widgets/section_header.dart';
import '../../../shared/widgets/verified_badge.dart';
import 'widgets/nft_banner.dart';
import 'widgets/nft_info_row.dart';
import 'widgets/ownership_timeline.dart';
import '../../../core/config/app_prefs.dart';
import '../../../shared/widgets/store_purchase_notice.dart';

/// Screen 4 — NFT Ownership.
class NftOwnershipScreen extends StatelessWidget {
  const NftOwnershipScreen({super.key});

  static List<TimelineEvent> get _events => <TimelineEvent>[
    TimelineEvent(
      title: tr('Mint bởi freelancer', 'Minted by the freelancer'),
      actor: 'Nguyễn Minh', // vi-only: preview demo data
      timestamp: '21/05/2024 14:32',
    ),
    TimelineEvent(
      title: tr('Hoàn thành dự án', 'Project completed'),
      actor: 'Smart Contract',
      timestamp: '21/05/2024 15:10',
    ),
    TimelineEvent(
      title: tr('Chuyển quyền sở hữu', 'Ownership transferred'),
      actor: 'Tran Hoang',
      timestamp: '21/05/2024 15:11',
      isCurrent: true,
    ),
  ];

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: AppColors.statusBarStyle.copyWith(
        statusBarColor: Colors.transparent,
        statusBarIconBrightness:
            AppColors.statusBarStyle.statusBarIconBrightness,
      ),
      child: Scaffold(
        backgroundColor: AppColors.surface,
        body: Stack(
          children: <Widget>[
            Positioned(
              left: 0,
              right: 0,
              top: context.sy(24),
              height: context.sy(52),
              child: Stack(
                children: <Widget>[
                  Positioned(
                    left: context.sx(20),
                    top: context.sy(14),
                    child: GestureDetector(
                      onTap: () => context.canPop()
                          ? context.pop()
                          : context.go(RouteNames.home),
                      child: Icon(
                        Icons.arrow_back_ios_new_rounded,
                        size: context.ss(22),
                      ),
                    ),
                  ),
                  Center(
                    child: Text(
                      storeBuildOf(context)
                          ? tr('Chứng nhận sở hữu', 'Ownership proof')
                          : 'NFT Ownership',
                      style: AppTypography.sized(
                        18,
                        base: AppTypography.headingLG,
                      ),
                    ),
                  ),
                  Positioned(
                    right: context.sx(20),
                    top: context.sy(12),
                    child: Icon(
                      Icons.help_outline_rounded,
                      size: context.ss(24),
                    ),
                  ),
                ],
              ),
            ),
            Positioned(
              left: context.sx(20),
              top: context.sy(106),
              width: context.sx(353),
              height: context.sy(171),
              child: const NftBanner(height: 171),
            ),
            Positioned(
              left: context.sx(20),
              right: context.sx(20),
              top: context.sy(299),
              child: const _InfoBlock(),
            ),
            Positioned(
              left: context.sx(20),
              top: context.sy(590),
              width: context.sx(353),
              height: context.sy(178),
              child: _TimelineCard(events: _events),
            ),
            Positioned(
              left: context.sx(20),
              right: context.sx(20),
              top: context.sy(785),
              child: SecondaryButton(
                label: tr('Xem trên Explorer', 'View on Explorer'),
                height: context.sy(50),
                trailingIcon: Icons.open_in_new_rounded,
                labelColor: AppColors.primary,
                borderColor: AppColors.primary,
                onPressed: () {},
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _InfoBlock extends StatelessWidget {
  const _InfoBlock();

  @override
  Widget build(BuildContext context) {
    return Column(
      children: <Widget>[
        NftInfoRow.text(
          label: tr('Tên tài sản', 'Asset name'),
          value: 'E-commerce Website Design',
        ),
        SizedBox(height: context.sy(12)),
        NftInfoRow.mono(label: 'Token ID', value: '#FDAS-240521-001'),
        SizedBox(height: context.sy(12)),
        NftInfoRow.blockchain(label: 'Blockchain', chain: 'Avalanche'),
        SizedBox(height: context.sy(12)),
        NftInfoRow.mono(
          label: tr('Chuỗi khối', 'Blockchain'),
          value: '0x7a3...9f2b',
        ),
        SizedBox(height: context.sy(12)),
        NftInfoRow.text(
          label: tr('Ngày mint', 'Minted on'),
          value: '21/05/2024 14:32',
        ),
        SizedBox(height: context.sy(12)),
        const _OwnerRow(),
      ],
    );
  }
}

class _OwnerRow extends StatelessWidget {
  const _OwnerRow();

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Text(
          tr('Chủ sở hữu hiện tại', 'Current owner'),
          style: AppTypography.sized(13),
        ),
        const SizedBox(height: 8),
        Row(
          children: <Widget>[
            const StatusAvatar(
              initials: 'TH',
              size: 32,
              statusColor: AppColors.success,
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  Row(
                    children: <Widget>[
                      Flexible(
                        child: Text(
                          'Tran Hoang',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: AppTypography.sized(
                            13,
                            base: AppTypography.labelLG,
                          ),
                        ),
                      ),
                      const SizedBox(width: 6),
                      const VerifiedBadge(),
                    ],
                  ),
                  const SizedBox(height: 2),
                  Row(
                    children: <Widget>[
                      Text(
                        '0x8f2...3ab9',
                        style: AppTypography.sized(
                          12,
                          base: AppTypography.mono,
                        ).copyWith(color: AppColors.textSecondary),
                      ),
                      const SizedBox(width: 6),
                      Icon(
                        Icons.copy_outlined,
                        size: 12,
                        color: AppColors.textHint,
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _TimelineCard extends StatelessWidget {
  const _TimelineCard({required this.events});

  final List<TimelineEvent> events;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: context.sx(16), vertical: 14),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.border.withValues(alpha: 0.7)),
      ),
      child: SingleChildScrollView(
        physics: const NeverScrollableScrollPhysics(),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Text(
              tr('Lịch sử chuyển nhượng', 'Transfer history'),
              style: AppTypography.sized(14, base: AppTypography.headingMD),
            ),
            const SizedBox(height: 12),
            OwnershipTimeline(events: events),
          ],
        ),
      ),
    );
  }
}
