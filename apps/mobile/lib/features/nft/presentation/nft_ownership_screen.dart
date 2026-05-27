import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_shadows.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/secondary_button.dart';
import '../../../shared/widgets/section_header.dart';
import '../../../shared/widgets/verified_badge.dart';
import 'widgets/nft_banner.dart';
import 'widgets/nft_info_row.dart';
import 'widgets/ownership_timeline.dart';

/// Screen 4 — NFT Ownership.
class NftOwnershipScreen extends StatelessWidget {
  const NftOwnershipScreen({super.key});

  static const List<TimelineEvent> _events = <TimelineEvent>[
    TimelineEvent(
      title: 'Mint bởi freelancer',
      actor: 'Nguyễn Minh',
      timestamp: '21/05/2024 14:32',
    ),
    TimelineEvent(
      title: 'Hoàn thành dự án',
      actor: 'Smart Contract',
      timestamp: '21/05/2024 15:10',
    ),
    TimelineEvent(
      title: 'Chuyển quyền sở hữu',
      actor: 'Tran Hoang',
      timestamp: '21/05/2024 15:11',
      isCurrent: true,
    ),
  ];

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.dark.copyWith(
        statusBarColor: Colors.transparent,
        statusBarIconBrightness: Brightness.dark,
      ),
      child: Scaffold(
        backgroundColor: AppColors.surface,
        appBar: AppBar(
          backgroundColor: AppColors.surface,
          surfaceTintColor: AppColors.surface,
          elevation: 0,
          centerTitle: true,
          leading: IconButton(
            onPressed: () => context.canPop()
                ? context.pop()
                : context.go(RouteNames.home),
            icon: const Icon(Icons.arrow_back_ios_new_rounded, size: 20),
          ),
          title: const Text('NFT Ownership'),
          actions: <Widget>[
            IconButton(
              onPressed: () {},
              icon: const Icon(Icons.help_outline_rounded, size: 22),
            ),
          ],
        ),
        body: SafeArea(
          top: false,
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.screenH,
              AppSpacing.sm,
              AppSpacing.screenH,
              AppSpacing.xl,
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                const NftBanner(height: 200),
                const SizedBox(height: AppSpacing.lg),
                const _InfoCard(),
                const SizedBox(height: AppSpacing.lg),
                const _TimelineCard(events: _events),
                const SizedBox(height: AppSpacing.xl),
                SecondaryButton(
                  label: 'Xem trên Explorer',
                  trailingIcon: Icons.open_in_new_rounded,
                  labelColor: AppColors.primary,
                  borderColor: AppColors.primary.withValues(alpha: 0.6),
                  onPressed: () {},
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _InfoCard extends StatelessWidget {
  const _InfoCard();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        boxShadow: AppShadows.card,
        border: Border.all(color: AppColors.border.withValues(alpha: 0.7)),
      ),
      child: Column(
        children: <Widget>[
          NftInfoRow.text(
            label: 'Tên tài sản',
            value: 'E-commerce Website Design',
          ),
          _divider(),
          NftInfoRow.mono(
            label: 'Token ID',
            value: '#FDAS-240521-001',
          ),
          _divider(),
          NftInfoRow.blockchain(
            label: 'Blockchain',
            chain: 'Polygon',
          ),
          _divider(),
          NftInfoRow.mono(
            label: 'Chuỗi khối',
            value: '0x7a3...9f2b',
          ),
          _divider(),
          NftInfoRow.text(
            label: 'Ngày mint',
            value: '21/05/2024 14:32',
          ),
          _divider(),
          const _OwnerRow(),
        ],
      ),
    );
  }

  Widget _divider() => const Divider(
        height: 1,
        thickness: 1,
        color: AppColors.divider,
      );
}

class _OwnerRow extends StatelessWidget {
  const _OwnerRow();

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(
            'Chủ sở hữu hiện tại',
            style: AppTypography.bodyMD.copyWith(fontSize: 13),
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
                            style: AppTypography.labelLG.copyWith(fontSize: 13),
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
                          style: AppTypography.mono.copyWith(
                            fontSize: 12,
                            color: AppColors.textSecondary,
                          ),
                        ),
                        const SizedBox(width: 6),
                        const Icon(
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
      ),
    );
  }
}

class _TimelineCard extends StatelessWidget {
  const _TimelineCard({required this.events});

  final List<TimelineEvent> events;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        boxShadow: AppShadows.card,
        border: Border.all(color: AppColors.border.withValues(alpha: 0.7)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          const Text(
            'Lịch sử chuyển nhượng',
            style: AppTypography.headingMD,
          ),
          const SizedBox(height: AppSpacing.md),
          OwnershipTimeline(events: events),
        ],
      ),
    );
  }
}
