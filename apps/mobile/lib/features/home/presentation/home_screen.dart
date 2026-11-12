import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_gradients.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../core/utils/responsive.dart';
import '../../../shared/widgets/app_text.dart';
import '../../inbox/data/inbox_preview.dart';
import '../../marketplace/data/marketplace_preview.dart';
import 'widgets/feature_shortcuts.dart';
import 'widgets/featured_freelancers.dart';
import 'widgets/hero_card.dart';
import 'widgets/home_navigation_header.dart';
import 'widgets/home_artwork.dart';
import 'widgets/home_icons.dart';
import 'widgets/home_tour.dart';
import 'widgets/project_card.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, this.inbox, this.illustratedBackground});

  final InboxPreview? inbox;
  final ValueListenable<bool>? illustratedBackground;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  InboxPreview? _localInbox;
  InboxPreview get _inbox => widget.inbox ?? (_localInbox ??= InboxPreview());

  final _favourites = <String>{};

  static const _heroRoutes = [
    RouteNames.marketplace,
    RouteNames.jobMatching,
    RouteNames.orders,
    RouteNames.portfolio,
  ];

  static final _featuredAssets =
      [
            (
              id: 'a2',
              title: 'Dashboard Admin Template',
              cover: 'dashboard',
              rating: '4.7 (86)',
            ),
            (
              id: 'a4',
              title: 'Landing page SaaS (Next.js 14)',
              cover: 'landing',
              rating: '4.8 (156)',
            ),
            (
              id: 'a3',
              title: 'Ứng dụng quản lý dự án (Flutter)',
              cover: 'mobile',
              rating: '4.9 (52)',
            ),
          ]
          .map((item) {
            final asset = MarketplacePreview.assets.firstWhere(
              (a) => a.id == item.id,
            );
            return (
              asset: asset,
              title: item.title,
              cover: item.cover,
              rating: item.rating,
            );
          })
          .toList(growable: false);

  static const _freelancers = [
    FreelancerPill(name: 'Minh Khoa', rating: '4.9', avatar: 'minh-khoa'),
    FreelancerPill(name: 'Ngọc Anh', rating: '4.8', avatar: 'ngoc-anh'),
    FreelancerPill(name: 'Tuấn Duy', rating: '4.9', avatar: 'tuan-duy'),
  ];

  @override
  void initState() {
    super.initState();
    HomeTour.maybeAutoStart(context);
  }

  @override
  void dispose() {
    _localInbox?.dispose();
    super.dispose();
  }

  void _open(String route) => context.push(route);

  void _openFreelancers() => showModalBottomSheet<void>(
    context: context,
    showDragHandle: true,
    useSafeArea: true,
    builder: (_) => SafeArea(
      top: false,
      child: ListView(
        shrinkWrap: true,
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
        children: [
          const Text('Freelancer nổi bật', style: AppTypography.headingMD),
          const SizedBox(height: 12),
          for (final freelancer in _freelancers)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: freelancer,
            ),
        ],
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.dark.copyWith(
        statusBarColor: Colors.transparent,
        systemNavigationBarColor: Colors.white,
        systemNavigationBarIconBrightness: Brightness.dark,
      ),
      child: Scaffold(
        body: Stack(
          fit: StackFit.expand,
          children: [
            if (widget.illustratedBackground case final background?)
              ValueListenableBuilder<bool>(
                valueListenable: background,
                builder: (_, illustrated, __) =>
                    _HomeBackground(illustrated: illustrated),
              )
            else
              const _HomeBackground(illustrated: true),
            SafeArea(
              bottom: false,
              child: SingleChildScrollView(
                key: const PageStorageKey('marketplace-scroll'),
                padding: const EdgeInsets.only(bottom: 22),
                child: ResponsiveCenter(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      HomeNavigationHeader(inbox: _inbox, tourTargets: true),
                      HeroCard(
                        key: HomeTour.hero,
                        onExplorePressed: (page) => _open(_heroRoutes[page]),
                      ),
                      const SizedBox(height: AppSpacing.md),
                      _HomeActions(
                        onHire: () => _open(RouteNames.jobCreate),
                        onBuy: () => _open(RouteNames.marketplace),
                      ),
                      const SizedBox(height: AppSpacing.sm),
                      FeatureShortcuts(key: HomeTour.shortcuts, onTap: _open),
                      const SizedBox(height: AppSpacing.md),
                      _HomeSection(
                        key: HomeTour.featured,
                        title: 'Tài sản số nổi bật',
                        icon: HomeIcons.code,
                        onSeeAll: () => _open(RouteNames.marketplace),
                        child: Material(
                          color: AppColors.surface.withValues(alpha: 0.96),
                          borderRadius: AppRadius.cardMD,
                          clipBehavior: Clip.antiAlias,
                          child: Column(
                            children: [
                              for (final (index, item)
                                  in _featuredAssets.indexed) ...[
                                if (index > 0)
                                  const Divider(
                                    height: 1,
                                    indent: AppSpacing.md,
                                    endIndent: AppSpacing.md,
                                    color: AppColors.borderSoft,
                                  ),
                                ProjectCard(
                                  title: item.title,
                                  priceLabel: formatVnd(item.asset.priceVnd),
                                  ratingLabel: item.rating,
                                  thumbnail: item.cover,
                                  onChain: item.asset.onchain,
                                  favourite: _favourites.contains(
                                    item.asset.id,
                                  ),
                                  onTap: () => _open(
                                    RouteNames.projectDetailPath(item.asset.id),
                                  ),
                                  onFavouriteTap: () => setState(() {
                                    if (!_favourites.add(item.asset.id)) {
                                      _favourites.remove(item.asset.id);
                                    }
                                  }),
                                ),
                              ],
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: AppSpacing.lg),
                      _HomeSection(
                        title: 'Freelancer nổi bật',
                        icon: HomeIcons.users,
                        onSeeAll: _openFreelancers,
                        child: AdaptiveRow(
                          minItemWidth:
                              110 *
                              MediaQuery.textScalerOf(
                                context,
                              ).scale(1).clamp(1.0, 2.0),
                          children: _freelancers,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _HomeBackground extends StatelessWidget {
  const _HomeBackground({required this.illustrated});

  final bool illustrated;

  @override
  Widget build(BuildContext context) => Stack(
    fit: StackFit.expand,
    children: [
      if (illustrated) const HomeArtwork('background'),
      DecoratedBox(
        decoration: BoxDecoration(
          gradient: illustrated
              ? AppGradients.homeBackground
              : AppGradients.homeBackgroundSimple,
        ),
      ),
    ],
  );
}

class _HomeSection extends StatelessWidget {
  const _HomeSection({
    super.key,
    required this.title,
    required this.icon,
    required this.onSeeAll,
    required this.child,
  });

  final String title;
  final IconData icon;
  final VoidCallback onSeeAll;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Icon(icon, color: AppColors.primary, size: 22),
            const SizedBox(width: 6),
            Expanded(child: AppText.headingMD(title, weight: FontWeight.w600)),
            TextButton(
              onPressed: onSeeAll,
              style: TextButton.styleFrom(
                minimumSize: const Size(44, 44),
                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                padding: const EdgeInsets.only(left: 6),
                textStyle: AppTypography.labelMD,
              ),
              child: const Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text('Xem tất cả'),
                  Icon(HomeIcons.chevronRight, size: 17),
                ],
              ),
            ),
          ],
        ),
        Padding(
          padding: const EdgeInsets.only(top: AppSpacing.xs),
          child: child,
        ),
      ],
    );
  }
}

class _HomeActions extends StatelessWidget {
  const _HomeActions({required this.onHire, required this.onBuy});

  final VoidCallback onHire;
  final VoidCallback onBuy;

  @override
  Widget build(BuildContext context) {
    final hire = _HomeAction(
      key: HomeTour.hire,
      title: 'Thuê Freelancer',
      subtitle: 'Đăng dự án, nhận đề xuất',
      icon: HomeIcons.briefcase,
      onTap: onHire,
      primary: true,
    );
    final buy = _HomeAction(
      key: HomeTour.buy,
      title: 'Mua tài sản số',
      subtitle: 'Source code, template, plugin…',
      icon: HomeIcons.box,
      onTap: onBuy,
    );
    if (context.responsive.isSmall ||
        MediaQuery.textScalerOf(context).scale(1) > 1.25) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          hire,
          const SizedBox(height: AppSpacing.sm),
          buy,
        ],
      );
    }
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(child: hire),
          const SizedBox(width: AppSpacing.md),
          Expanded(child: buy),
        ],
      ),
    );
  }
}

class _HomeAction extends StatelessWidget {
  const _HomeAction({
    super.key,
    required this.title,
    required this.subtitle,
    required this.icon,
    required this.onTap,
    this.primary = false,
  });

  final String title;
  final String subtitle;
  final IconData icon;
  final VoidCallback onTap;
  final bool primary;

  @override
  Widget build(BuildContext context) {
    final ink = primary ? Colors.white : AppColors.textPrimary;
    final accent = primary ? Colors.white : AppColors.primary;
    return Material(
      color: primary ? AppColors.primary : AppColors.surface,
      shape: RoundedRectangleBorder(
        borderRadius: AppRadius.cardMD,
        side: primary
            ? BorderSide.none
            : const BorderSide(color: AppColors.border),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 64),
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.md),
            child: Row(
              children: [
                Icon(icon, color: accent, size: 22),
                const SizedBox(width: AppSpacing.sm),
                Expanded(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      AppText(
                        title,
                        style: AppTypography.labelLG,
                        color: ink,
                        weight: FontWeight.w600,
                      ),
                      const SizedBox(height: 2),
                      AppText.bodySM(
                        subtitle,
                        color: primary
                            ? AppColors.textOnDark
                            : AppColors.textSecondary,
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
}
