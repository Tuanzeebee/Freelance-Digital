import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/utils/design_scale.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/mock_status_bar.dart';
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
        body: Stack(
          children: <Widget>[
            const MockStatusBar(light: false),
            Positioned(
              left: 0,
              right: 0,
              top: context.sy(44),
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
                      child: Icon(Icons.arrow_back_ios_new_rounded,
                          size: context.ss(22)),
                    ),
                  ),
                  Center(
                    child: Text('Chi tiết dự án',
                        style: AppTypography.headingLG.copyWith(
                          fontSize: context.ss(18),
                        )),
                  ),
                  Positioned(
                    right: context.sx(20),
                    top: context.sy(12),
                    child: Icon(Icons.share_outlined, size: context.ss(23)),
                  ),
                ],
              ),
            ),
            Positioned(
              left: context.sx(20),
              right: context.sx(20),
              top: context.sy(127),
              bottom: context.sy(118),
              child: SingleChildScrollView(
                physics: const NeverScrollableScrollPhysics(),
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
                            fontSize: context.ss(12),
                            color: AppColors.textSecondary,
                          ),
                        ),
                        SizedBox(width: context.sx(5)),
                        Icon(Icons.copy_outlined,
                            size: context.ss(15), color: AppColors.textSecondary),
                      ],
                    ),
                    SizedBox(height: context.sy(22)),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Expanded(
                          child: Text(
                            'Thiết kế Website\nThương mại điện tử',
                            style: AppTypography.headingXL.copyWith(
                              fontSize: context.ss(24),
                              height: 1.18,
                            ),
                          ),
                        ),
                        Padding(
                          padding: EdgeInsets.only(top: context.sy(6)),
                          child: Icon(Icons.bookmark_border_rounded,
                              color: AppColors.textSecondary, size: context.ss(26)),
                        ),
                      ],
                    ),
                    SizedBox(height: context.sy(22)),
                    const ProjectMetadataRow(
                      budget: '800 USDC',
                      deadline: '25/05/2024',
                      level: 'Trung cấp',
                    ),
                    SizedBox(height: context.sy(28)),
                    Text('Mô tả dự án',
                        style: AppTypography.headingMD.copyWith(fontSize: context.ss(15))),
                    SizedBox(height: context.sy(9)),
                    Text(
                      'Cần thiết kế website thương mại điện tử hiện đại, tối ưu\n'
                      'trải nghiệm người dùng, tương thích mobile, bao gồm\n'
                      'trang chủ, danh mục sản phẩm, giỏ hàng và thanh toán.',
                      style: AppTypography.bodyMD.copyWith(
                        fontSize: context.ss(14),
                        height: 1.5,
                      ),
                    ),
                    SizedBox(height: context.sy(25)),
                    Text('Kỹ năng yêu cầu',
                        style: AppTypography.headingMD.copyWith(fontSize: context.ss(15))),
                    SizedBox(height: context.sy(13)),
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
                    SizedBox(height: context.sy(32)),
                    const SectionHeader(title: 'AI Matching – Top freelancer phù hợp'),
                    SizedBox(height: context.sy(10)),
                    const _MatchList(matches: _matches),
                  ],
                ),
              ),
            ),
            Positioned(
              left: context.sx(20),
              right: context.sx(20),
              top: context.sy(745),
              child: PrimaryButton(
                label: 'Tiếp tục với Smart Contract',
                height: context.sy(56),
                onPressed: () => context.go(RouteNames.nftOwnership),
              ),
            ),
            Positioned(
              left: context.sx(20),
              right: context.sx(20),
              top: context.sy(810),
              child: SecondaryButton(
                label: 'Lưu dự án',
                height: context.sy(48),
                borderColor: AppColors.primary,
                labelColor: AppColors.primary,
                onPressed: () {},
              ),
            ),
          ],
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
