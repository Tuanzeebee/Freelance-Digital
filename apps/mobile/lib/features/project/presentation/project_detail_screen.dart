import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/primary_button.dart';
import '../../../shared/widgets/secondary_button.dart';
import '../../../shared/widgets/section_header.dart';
import '../../../shared/widgets/skill_chip.dart';
import 'widgets/matching_freelancer_item.dart';
import 'widgets/project_metadata_row.dart';

/// Screen 3 — Project Detail.
class ProjectDetailScreen extends StatelessWidget {
  const ProjectDetailScreen({super.key});

  static const List<_MatchVm> _matches = <_MatchVm>[
    _MatchVm(
      rank: 1,
      name: 'Nguyễn Minh',
      matchPercent: 98,
      rating: 5.0,
      reviews: 128,
      price: '750 USDC',
      initials: 'NM',
    ),
    _MatchVm(
      rank: 2,
      name: 'Trần Hoàng',
      matchPercent: 95,
      rating: 4.9,
      reviews: 96,
      price: '700 USDC',
      initials: 'TH',
    ),
    _MatchVm(
      rank: 3,
      name: 'Lê Gia Huy',
      matchPercent: 93,
      rating: 4.9,
      reviews: 88,
      price: '680 USDC',
      initials: 'LH',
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
          title: const Text('Chi tiết dự án'),
          actions: <Widget>[
            IconButton(
              onPressed: () {},
              icon: const Icon(Icons.ios_share_rounded, size: 20),
            ),
          ],
        ),
        body: SafeArea(
          top: false,
          child: Column(
            children: <Widget>[
              Expanded(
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
                      Row(
                        children: <Widget>[
                          const CategoryBadge(label: 'Thiết kế'),
                          const Spacer(),
                          Text(
                            'ID: PRJ-240521',
                            style: AppTypography.monoSM.copyWith(
                              fontSize: 12,
                              color: AppColors.textHint,
                            ),
                          ),
                          const SizedBox(width: 4),
                          const Icon(
                            Icons.copy_outlined,
                            size: 14,
                            color: AppColors.textHint,
                          ),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.md),
                      const Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Expanded(
                            child: Text(
                              'Thiết kế Website\nThương mại điện tử',
                              style: AppTypography.headingXL,
                            ),
                          ),
                          Padding(
                            padding: EdgeInsets.only(top: 4),
                            child: Icon(
                              Icons.bookmark_border_rounded,
                              color: AppColors.textSecondary,
                              size: 22,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.lg),
                      const ProjectMetadataRow(
                        budget: '800 USDC',
                        deadline: '25/05/2024',
                        level: 'Trung cấp',
                      ),
                      const SizedBox(height: AppSpacing.xl),
                      const Text('Mô tả dự án', style: AppTypography.headingMD),
                      const SizedBox(height: AppSpacing.sm),
                      const Text(
                        'Cần thiết kế website thương mại điện tử hiện đại, '
                        'tối ưu trải nghiệm người dùng, tương thích mobile, '
                        'bao gồm trang chủ, danh mục sản phẩm, giỏ hàng và '
                        'thanh toán.',
                        style: AppTypography.bodyMD,
                      ),
                      const SizedBox(height: AppSpacing.lg),
                      const Text('Kỹ năng yêu cầu', style: AppTypography.headingMD),
                      const SizedBox(height: AppSpacing.md),
                      const Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: <Widget>[
                          SkillChip(label: 'Figma'),
                          SkillChip(label: 'UI/UX Design'),
                          SkillChip(label: 'Web Design'),
                          SkillChip(label: 'Responsive'),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.xl),
                      const SectionHeader(
                        title: 'AI Matching – Top freelancer phù hợp',
                      ),
                      const SizedBox(height: AppSpacing.xs),
                      const _MatchList(matches: _matches),
                      const SizedBox(height: AppSpacing.xl),
                    ],
                  ),
                ),
              ),
              _StickyCtaArea(
                onPrimary: () => context.go(RouteNames.nftOwnership),
                onSecondary: () {},
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _MatchList extends StatelessWidget {
  const _MatchList({required this.matches});

  final List<_MatchVm> matches;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: <Widget>[
        for (int i = 0; i < matches.length; i++) ...<Widget>[
          MatchingFreelancerItem(
            rank: matches[i].rank,
            name: matches[i].name,
            matchPercent: matches[i].matchPercent,
            rating: matches[i].rating,
            reviewCount: matches[i].reviews,
            priceLabel: matches[i].price,
            initials: matches[i].initials,
          ),
          if (i < matches.length - 1)
            const Divider(
              height: 1,
              thickness: 1,
              indent: 60,
              color: AppColors.divider,
            ),
        ],
      ],
    );
  }
}

class _StickyCtaArea extends StatelessWidget {
  const _StickyCtaArea({required this.onPrimary, required this.onSecondary});

  final VoidCallback onPrimary;
  final VoidCallback onSecondary;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: AppColors.surface,
        boxShadow: <BoxShadow>[
          BoxShadow(
            color: AppColors.textPrimary.withValues(alpha: 0.06),
            blurRadius: 12,
            offset: const Offset(0, -4),
          ),
        ],
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.screenH,
            AppSpacing.md,
            AppSpacing.screenH,
            AppSpacing.md,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              PrimaryButton(
                label: 'Tiếp tục với Smart Contract',
                onPressed: onPrimary,
              ),
              const SizedBox(height: AppSpacing.md),
              SecondaryButton(
                label: 'Lưu dự án',
                onPressed: onSecondary,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _MatchVm {
  const _MatchVm({
    required this.rank,
    required this.name,
    required this.matchPercent,
    required this.rating,
    required this.reviews,
    required this.price,
    required this.initials,
  });

  final int rank;
  final String name;
  final int matchPercent;
  final double rating;
  final int reviews;
  final String price;
  final String initials;
}
