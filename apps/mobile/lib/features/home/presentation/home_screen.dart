import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/section_header.dart';
import 'widgets/bottom_nav_bar.dart';
import 'widgets/feature_shortcuts.dart';
import 'widgets/featured_freelancers.dart';
import 'widgets/hero_card.dart';
import 'widgets/home_app_bar.dart';
import 'widgets/project_card.dart';

/// Screen 2 — Home Dashboard.
///
/// Stack from top to bottom:
///   - Home app bar (hamburger / wordmark / notification)
///   - Hero gradient card with 3-line value prop + "Khám phá ngay"
///   - 5-item feature shortcut row
///   - "Dự án nổi bật" horizontal scroll
///   - "Freelancer nổi bật" horizontal scroll
///   - 5-slot bottom navigation with a centered gradient FAB
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int _navIndex = 0;

  static const List<_ProjectVm> _projects = <_ProjectVm>[
    _ProjectVm(
      title: 'Thiết kế Website Landing Page',
      price: '500 USDC',
      aiCount: 12,
      icon: Icons.web_rounded,
      colors: <Color>[Color(0xFF5A3FC0), Color(0xFFB14CFF)],
      bookmarked: true,
    ),
    _ProjectVm(
      title: 'Mobile App UI/UX Design',
      price: '800 USDC',
      aiCount: 8,
      icon: Icons.phone_iphone_rounded,
      colors: <Color>[Color(0xFF1F3A8A), Color(0xFF3B5BFF)],
      bookmarked: false,
    ),
    _ProjectVm(
      title: 'Phát triển Smart Contract',
      price: '1,200 USDC',
      aiCount: 6,
      icon: Icons.view_in_ar_outlined,
      colors: <Color>[Color(0xFF1A1F5E), Color(0xFF6E4DFF)],
      bookmarked: false,
    ),
  ];

  static const List<_FreelancerVm> _freelancers = <_FreelancerVm>[
    _FreelancerVm(
      name: 'Nguyễn Minh',
      rating: 5.0,
      initials: 'NM',
      statusColor: AppColors.success,
    ),
    _FreelancerVm(
      name: 'Trần Hoàng',
      rating: 4.9,
      initials: 'TH',
      statusColor: AppColors.success,
    ),
    _FreelancerVm(
      name: 'Lê Gia Huy',
      rating: 4.9,
      initials: 'LH',
      statusColor: AppColors.warning,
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
        appBar: const HomeAppBar(),
        body: SingleChildScrollView(
          padding: const EdgeInsets.only(bottom: 100),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: AppSpacing.screenH,
                ),
                child: HeroCard(
                  onExplorePressed: () =>
                      context.go(RouteNames.projectDetail),
                ),
              ),
              const SizedBox(height: AppSpacing.lg),
              const Padding(
                padding: EdgeInsets.symmetric(horizontal: AppSpacing.screenH),
                child: FeatureShortcuts(),
              ),
              const SizedBox(height: AppSpacing.xl),
              Padding(
                padding:
                    const EdgeInsets.symmetric(horizontal: AppSpacing.screenH),
                child: SectionHeader(
                  title: 'Dự án nổi bật',
                  onActionTap: () => context.go(RouteNames.projectDetail),
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              SizedBox(
                height: 244,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppSpacing.screenH,
                  ),
                  itemCount: _projects.length,
                  separatorBuilder: (_, __) =>
                      const SizedBox(width: AppSpacing.md),
                  itemBuilder: (BuildContext context, int i) {
                    final _ProjectVm p = _projects[i];
                    return GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTap: () => context.go(RouteNames.projectDetail),
                      child: ProjectCard(
                        title: p.title,
                        priceLabel: p.price,
                        aiCount: p.aiCount,
                        thumbnailIcon: p.icon,
                        thumbnailColors: p.colors,
                        bookmarked: p.bookmarked,
                      ),
                    );
                  },
                ),
              ),
              const SizedBox(height: AppSpacing.xl),
              const Padding(
                padding: EdgeInsets.symmetric(horizontal: AppSpacing.screenH),
                child: SectionHeader(title: 'Freelancer nổi bật'),
              ),
              const SizedBox(height: AppSpacing.md),
              SizedBox(
                height: 72,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppSpacing.screenH,
                  ),
                  itemCount: _freelancers.length,
                  separatorBuilder: (_, __) =>
                      const SizedBox(width: AppSpacing.md),
                  itemBuilder: (BuildContext context, int i) {
                    final _FreelancerVm f = _freelancers[i];
                    return FreelancerPill(
                      name: f.name,
                      rating: f.rating,
                      initials: f.initials,
                      statusColor: f.statusColor,
                    );
                  },
                ),
              ),
              const SizedBox(height: AppSpacing.lg),
            ],
          ),
        ),
        bottomNavigationBar: HomeBottomNav(
          currentIndex: _navIndex,
          onTap: (int i) => setState(() => _navIndex = i),
          onFabTap: () => context.go(RouteNames.nftOwnership),
        ),
      ),
    );
  }
}

class _ProjectVm {
  const _ProjectVm({
    required this.title,
    required this.price,
    required this.aiCount,
    required this.icon,
    required this.colors,
    required this.bookmarked,
  });

  final String title;
  final String price;
  final int aiCount;
  final IconData icon;
  final List<Color> colors;
  final bool bookmarked;
}

class _FreelancerVm {
  const _FreelancerVm({
    required this.name,
    required this.rating,
    required this.initials,
    required this.statusColor,
  });

  final String name;
  final double rating;
  final String initials;
  final Color statusColor;
}
