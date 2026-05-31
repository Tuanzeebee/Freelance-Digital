import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/utils/design_scale.dart';
import '../../../shared/widgets/fdasmart_logo.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/mock_status_bar.dart';
import '../../../shared/widgets/section_header.dart';
import 'widgets/bottom_nav_bar.dart';
import 'widgets/feature_shortcuts.dart';
import 'widgets/featured_freelancers.dart';
import 'widgets/hero_card.dart';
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
        body: Stack(
          children: <Widget>[
            const MockStatusBar(light: false),
            Positioned(
              left: context.sx(20),
              top: context.sy(70),
              child: Icon(Icons.menu_rounded,
                  size: context.ss(25), color: AppColors.textPrimary),
            ),
            Positioned(
              left: 0,
              right: 0,
              top: context.sy(66),
              child: Center(
                child: FdaSmartWordmark(
                  markSize: context.ss(30),
                  textStyle: AppTypography.headingLG.copyWith(
                    fontSize: context.ss(20),
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
            ),
            Positioned(
              right: context.sx(19),
              top: context.sy(65),
              child: const NotificationBell(hasUnread: true),
            ),
            Positioned(
              left: context.sx(20),
              top: context.sy(122),
              width: context.sx(353),
              height: context.sy(171),
              child: HeroCard(
                onExplorePressed: () => context.go(RouteNames.projectDetail),
              ),
            ),
            Positioned(
              left: context.sx(12),
              top: context.sy(323),
              width: context.sx(369),
              height: context.sy(93),
              child: const FeatureShortcuts(),
            ),
            Positioned(
              left: context.sx(20),
              right: context.sx(20),
              top: context.sy(445),
              child: SectionHeader(
                title: 'Dự án nổi bật',
                onActionTap: () => context.go(RouteNames.projectDetail),
              ),
            ),
            Positioned(
              left: context.sx(20),
              top: context.sy(481),
              width: context.sx(353),
              height: context.sy(182),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: <Widget>[
                  for (final _ProjectVm p in _projects)
                    GestureDetector(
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
                    ),
                ],
              ),
            ),
            Positioned(
              left: context.sx(20),
              right: context.sx(20),
              top: context.sy(689),
              child: const SectionHeader(title: 'Freelancer nổi bật'),
            ),
            Positioned(
              left: context.sx(20),
              top: context.sy(730),
              width: context.sx(353),
              height: context.sy(50),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: <Widget>[
                  for (final _FreelancerVm f in _freelancers)
                    FreelancerPill(
                      name: f.name,
                      rating: f.rating,
                      initials: f.initials,
                      statusColor: f.statusColor,
                    ),
                ],
              ),
            ),
          ],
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
