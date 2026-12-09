import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../shared/widgets/store_purchase_notice.dart';
import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_gradients.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/providers/core_providers.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/responsive.dart';
import '../../../shared/widgets/app_text.dart';
import '../../inbox/data/inbox_preview.dart';
import '../../marketplace/data/marketplace_preview.dart';
import '../../marketplace/presentation/widgets/asset_thumb.dart';
import '../../marketplace/providers/market_providers.dart';
import 'widgets/feature_shortcuts.dart';
import 'widgets/hero_card.dart';
import 'widgets/home_navigation_header.dart';
import 'widgets/home_artwork.dart';
import 'widgets/home_icons.dart';
import 'widgets/home_tour.dart';
import 'widgets/project_card.dart';
import '../../auth/presentation/widgets/complete_sign_in.dart';
import '../../../core/config/app_prefs.dart';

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

  static const _heroRoutes = [
    RouteNames.marketplace,
    RouteNames.jobMatching,
    RouteNames.orders,
    RouteNames.portfolio,
  ];

  static final List<({MarketAsset asset, String title, String? cover})>
  _featuredAssets =
      [
            (id: 'a2', title: 'Dashboard Admin Template', cover: 'dashboard'),
            (
              id: 'a4',
              title: 'Landing page SaaS (Next.js 14)',
              cover: 'landing',
            ),
            (
              id: 'a3',
              title: tr(
                'Ứng dụng quản lý dự án (Flutter)',
                'Project management app (Flutter)',
              ),
              cover: 'mobile',
            ),
          ]
          .map((item) {
            final asset = MarketplacePreview.assets.firstWhere(
              (a) => a.id == item.id,
            );
            return (asset: asset, title: item.title, cover: item.cover);
          })
          .toList(growable: false);

  /// The template's featured trio in the demo; the newest real listings
  /// when the Gateway is configured.
  List<({MarketAsset asset, String title, String? cover})> _featured(
    WidgetRef ref,
  ) {
    if (!ref.watch(appConfigProvider).apiConfigured) return _featuredAssets;
    final listed =
        ref
            .watch(
              marketSearchProvider(const MarketFilter(sort: MarketSort.newest)),
            )
            .value ??
        const <MarketAsset>[];
    return [
      for (final a in listed.take(3)) (asset: a, title: a.title, cover: null),
    ];
  }

  @override
  void initState() {
    super.initState();
    HomeTour.maybeAutoStart(
      context,
      then: () => offerQuickLogin(
        context,
        ProviderScope.containerOf(
          context,
          listen: false,
        ).read(authControllerProvider),
      ),
    );
  }

  @override
  void dispose() {
    _localInbox?.dispose();
    super.dispose();
  }

  void _open(String route) => context.push(route);

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: AppColors.statusBarStyle.copyWith(
        statusBarColor: Colors.transparent,
        systemNavigationBarColor: AppColors.surface,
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
                        title: tr(
                          'Tài sản số nổi bật',
                          'Featured digital assets',
                        ),
                        icon: HomeIcons.code,
                        onSeeAll: () => _open(RouteNames.marketplace),
                        child: Material(
                          color: AppColors.surface.withValues(alpha: 0.96),
                          borderRadius: AppRadius.cardMD,
                          clipBehavior: Clip.antiAlias,
                          child: Consumer(
                            builder: (context, ref, _) {
                              final featured = _featured(ref);
                              if (featured.isEmpty) {
                                return Padding(
                                  padding: const EdgeInsets.all(AppSpacing.md),
                                  child: AppText.bodySM(
                                    tr(
                                      'Chưa có tài sản đang bán.',
                                      'No assets for sale yet.',
                                    ),
                                  ),
                                );
                              }
                              return Column(
                                children: [
                                  for (final (index, item)
                                      in featured.indexed) ...[
                                    if (index > 0)
                                      Divider(
                                        height: 1,
                                        indent: AppSpacing.md,
                                        endIndent: AppSpacing.md,
                                        color: AppColors.borderSoft,
                                      ),
                                    ProjectCard(
                                      title: item.title,
                                      priceLabel: item.asset.priceLabel,
                                      thumbnail: item.cover ?? '',
                                      artwork: item.cover == null
                                          ? AssetThumb(
                                              item.asset.kind,
                                              imageUrl: item
                                                  .asset
                                                  .imageUrls
                                                  .firstOrNull,
                                              scale: 1,
                                              fit: BoxFit.cover,
                                            )
                                          : null,
                                      onChain: item.asset.onchain,
                                      onTap: () => _open(
                                        RouteNames.projectDetailPath(
                                          item.asset.id,
                                        ),
                                      ),
                                    ),
                                  ],
                                ],
                              );
                            },
                          ),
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
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(tr('Xem tất cả', 'See all')),
                  const Icon(HomeIcons.chevronRight, size: 17),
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
      title: tr('Thuê Freelancer', 'Hire a freelancer'),
      subtitle: tr('Đăng dự án, nhận đề xuất', 'Post a project, get proposals'),
      icon: HomeIcons.briefcase,
      onTap: onHire,
      primary: true,
    );
    final buy = _HomeAction(
      key: HomeTour.buy,
      title: storeBuildOf(context)
          ? tr('Xem tài sản số', 'Browse digital assets')
          : tr('Mua tài sản số', 'Buy digital assets'),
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
        side: primary ? BorderSide.none : BorderSide(color: AppColors.border),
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
