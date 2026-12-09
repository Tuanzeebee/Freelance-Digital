import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../shared/widgets/store_purchase_notice.dart';
import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/responsive.dart';
import '../../../shared/widgets/app_text.dart';
import '../../home/presentation/widgets/home_icons.dart';
import '../../inbox/data/inbox_preview.dart';
import '../../jobs/data/job_models.dart';
import '../../jobs/presentation/widgets/jobs_ui.dart';
import '../../jobs/providers/jobs_providers.dart';
import '../../marketplace/data/marketplace_preview.dart';
import '../../marketplace/presentation/widgets/asset_thumb.dart';
import '../../marketplace/providers/market_providers.dart';
import 'widgets/explore_page.dart';
import '../../../core/config/app_prefs.dart';

class ExploreScreen extends ConsumerWidget {
  const ExploreScreen({super.key, required this.inbox});
  final InboxPreview inbox;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // The newest open jobs; the rail stays empty while loading or offline.
    final jobs =
        ref
            .watch(openJobsProvider((category: null, q: '', skills: '')))
            .value
            ?.items
            .take(6)
            .toList() ??
        const <JobView>[];
    // The newest listings, empty while loading or offline.
    final assets =
        ref
            .watch(
              marketSearchProvider(const MarketFilter(sort: MarketSort.newest)),
            )
            .value
            ?.take(5)
            .toList() ??
        const <MarketAsset>[];
    return ExplorePage(
      inbox: inbox,
      title: tr('Khám phá', 'Explore'),
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 14),
          child: LayoutBuilder(
            builder: (context, constraints) {
              final large =
                  constraints.maxWidth <
                  MediaQuery.textScalerOf(context).scale(260);
              final entries = [
                _Portal(
                  key: const Key('explore-work'),
                  title: tr('Công việc', 'Work'),
                  subtitle: tr('Tìm việc & tuyển dụng', 'Find work & hire'),
                  icon: HomeIcons.briefcase,
                  onTap: () => context.push(RouteNames.exploreWork),
                ),
                _Portal(
                  key: const Key('explore-assets'),
                  title: tr('Tài sản số', 'Digital assets'),
                  subtitle: storeBuildOf(context)
                      ? tr('Xem & quản lý', 'Browse & manage')
                      : tr('Mua & quản lý', 'Buy & manage'),
                  icon: HomeIcons.box,
                  onTap: () => context.push(RouteNames.exploreAssets),
                ),
              ];
              return large
                  ? Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        entries.first,
                        const SizedBox(height: 12),
                        entries.last,
                      ],
                    )
                  : IntrinsicHeight(
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Expanded(child: entries.first),
                          const SizedBox(width: 12),
                          Expanded(child: entries.last),
                        ],
                      ),
                    );
            },
          ),
        ),
        ExploreSectionHeading(
          actionKey: const Key('explore-all-jobs'),
          title: tr('Công việc gợi ý', 'Recommended jobs'),
          onOpen: () => context.push(RouteNames.jobList),
        ),
        _Shelf(
          key: const Key('explore-jobs-rail'),
          width: context.responsive.pick(
            small: 252.0,
            phone: 288.0,
            tablet: 320.0,
          ),
          children: [
            for (final (index, view) in jobs.indexed)
              _JobCard(key: ValueKey('explore-job-$index'), view: view),
          ],
        ),
        const SizedBox(height: 12),
        ExploreSectionHeading(
          title: tr('Tài sản đáng khám phá', 'Assets worth a look'),
          onOpen: () => context.push(RouteNames.marketplace),
        ),
        _Shelf(
          key: const Key('explore-assets-rail'),
          width: context.responsive.pick(
            small: 224.0,
            phone: 224.0,
            tablet: 260.0,
          ),
          children: [
            for (final asset in assets)
              _AssetCard(
                key: ValueKey('explore-asset-${asset.id}'),
                asset: asset,
              ),
          ],
        ),
      ],
    );
  }
}

class _Portal extends StatelessWidget {
  const _Portal({
    super.key,
    required this.title,
    required this.subtitle,
    required this.icon,
    required this.onTap,
  });
  final String title, subtitle;
  final IconData icon;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => ExploreSurface(
    onTap: onTap,
    child: Padding(
      padding: const EdgeInsets.all(14),
      child: Row(
        children: [
          Icon(icon, color: AppColors.primary, size: 26),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                AppText.bodyLG(
                  title,
                  weight: FontWeight.w700,
                  color: AppColors.textPrimary,
                ),
                const SizedBox(height: 3),
                AppText.bodySM(subtitle, color: AppColors.exploreMuted),
              ],
            ),
          ),
        ],
      ),
    ),
  );
}

class _Shelf extends StatelessWidget {
  const _Shelf({super.key, required this.width, required this.children});
  final double width;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
    scrollDirection: Axis.horizontal,
    padding: const EdgeInsets.symmetric(horizontal: AppSpacing.screenH),
    child: IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final (index, child) in children.indexed) ...[
            if (index > 0) const SizedBox(width: 12),
            SizedBox(width: width, child: child),
          ],
        ],
      ),
    ),
  );
}

class _JobCard extends StatelessWidget {
  const _JobCard({super.key, required this.view});
  final JobView view;
  Job get job => view.job;

  @override
  Widget build(BuildContext context) => ExploreSurface(
    onTap: () => context.push(RouteNames.jobDetailPath(job.id)),
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              const Icon(
                HomeIcons.briefcase,
                size: 16,
                color: AppColors.primary,
              ),
              const SizedBox(width: 7),
              Expanded(
                child: AppText.bodySM(
                  jobKind(job),
                  color: AppColors.exploreMuted,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          AppText.bodyLG(job.title, weight: FontWeight.w600, maxLines: 2),
          const SizedBox(height: 18),
          const Spacer(),
          SizedBox(
            width: double.infinity,
            child: Wrap(
              alignment: WrapAlignment.spaceBetween,
              spacing: 14,
              runSpacing: 6,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                AppText.price(jobBudget(job), color: AppColors.textPrimary),
                AppText.bodySM(jobDuration(job), color: AppColors.exploreMuted),
              ],
            ),
          ),
          const SizedBox(height: 8),
          AppText.bodySM(
            job.skills.take(3).join(', '),
            color: AppColors.exploreMuted,
            maxLines: 2,
          ),
        ],
      ),
    ),
  );
}

class _AssetCard extends StatelessWidget {
  const _AssetCard({super.key, required this.asset});
  final MarketAsset asset;

  @override
  Widget build(BuildContext context) => ExploreSurface(
    onTap: () => context.push(RouteNames.projectDetailPath(asset.id)),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        SizedBox(
          height: 102,
          child: AssetThumb(
            asset.kind,
            scale: 1,
            coverAsset: asset.coverAsset,
            imageUrl: asset.imageUrls.firstOrNull,
            fit: BoxFit.cover,
          ),
        ),
        Expanded(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                AppText.body(
                  asset.title
                      .split(' (')
                      .first
                      .replaceFirst(
                        // vi-only: trims a Vietnamese title word
                        RegExp(r'^Bộ '),
                        '',
                      ),
                  weight: FontWeight.w600,
                  color: AppColors.textPrimary,
                  maxLines: 2,
                ),
                const SizedBox(height: 6),
                AppText.bodySM(asset.seller, color: AppColors.exploreMuted),
                const SizedBox(height: 10),
                const Spacer(),
                Wrap(
                  spacing: 12,
                  runSpacing: 5,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    AppText.price(
                      asset.priceLabel,
                      color: AppColors.textPrimary,
                    ),
                    AppText.bodySM(
                      asset.license.label,
                      color: AppColors.exploreMuted,
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ],
    ),
  );
}
