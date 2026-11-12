import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/app_text.dart';
import '../../account_settings/presentation/widgets/prova_settings_widgets.dart';
import '../../home/presentation/widgets/home_icons.dart';
import '../../inbox/data/inbox_preview.dart';
import 'widgets/explore_page.dart';

class ExploreHubScreen extends StatelessWidget {
  const ExploreHubScreen.work({super.key, required this.inbox}) : work = true;
  const ExploreHubScreen.assets({super.key, required this.inbox})
    : work = false;
  final InboxPreview inbox;
  final bool work;

  @override
  Widget build(BuildContext context) => ExplorePage(
    inbox: inbox,
    title: work ? 'Công việc' : 'Tài sản số',
    showBack: true,
    subtitle: work
        ? 'Tìm dự án phù hợp, theo dõi công việc.'
        : 'Khám phá, mua và quản lý tài sản số.',
    children: [
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20),
        child: ExploreSurface(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Padding(
                  padding: const EdgeInsets.only(bottom: 12, top: 4),
                  child: Semantics(
                    header: true,
                    child: AppText.headingMD(
                      work ? 'Chức năng công việc' : 'Chức năng tài sản',
                    ),
                  ),
                ),
                LayoutBuilder(
                  builder: (context, constraints) {
                    final minWidth = MediaQuery.textScalerOf(
                      context,
                    ).scale(138);
                    final columns = constraints.maxWidth >= minWidth * 2
                        ? 2
                        : 1;
                    final entries = work ? _workEntries : _assetEntries;
                    return Table(
                      children: [
                        for (
                          var start = 0;
                          start < entries.length;
                          start += columns
                        )
                          TableRow(
                            children: [
                              for (var column = 0; column < columns; column++)
                                if (start + column < entries.length)
                                  _HubTile(entry: entries[start + column])
                                else
                                  const SizedBox.shrink(),
                            ],
                          ),
                      ],
                    );
                  },
                ),
              ],
            ),
          ),
        ),
      ),
      const SizedBox(height: 24),
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20),
        child: Column(
          children: work
              ? [
                  _UtilityRow(
                    title: 'Tất cả công việc',
                    subtitle: 'Duyệt danh sách dự án',
                    icon: HomeIcons.search,
                    onTap: () => context.push(RouteNames.jobList),
                  ),
                  _UtilityRow(
                    title: 'Quản lý job đã đăng',
                    subtitle: 'Đề xuất & tiến độ tuyển dụng',
                    icon: HomeIcons.calendar,
                    onTap: () => context.push(RouteNames.jobManage),
                  ),
                ]
              : [
                  _UtilityRow(
                    title: 'Giấy phép sử dụng',
                    subtitle: 'Cá nhân, thương mại, mở rộng',
                    icon: HomeIcons.filePenLine,
                    onTap: () => _showLicenses(context),
                  ),
                  _UtilityRow(
                    title: 'Hỗ trợ giao dịch',
                    subtitle: 'Đơn hàng & tranh chấp',
                    icon: HomeIcons.shieldCheck,
                    onTap: () => _showSupport(context),
                  ),
                ],
        ),
      ),
    ],
  );

  void _showLicenses(BuildContext context) => showProvaSettingsSheet<void>(
    context,
    title: 'Giấy phép sử dụng',
    content: (_) => const Column(
      children: [
        ListTile(
          title: AppText.body('Cá nhân', weight: FontWeight.w600),
          subtitle: AppText.bodySM(
            'Xem phạm vi dùng cho dự án cá nhân trong từng tài sản.',
          ),
        ),
        ListTile(
          title: AppText.body('Thương mại', weight: FontWeight.w600),
          subtitle: AppText.bodySM(
            'Đọc điều kiện sử dụng thương mại trước khi mua.',
          ),
        ),
        ListTile(
          title: AppText.body('Mở rộng', weight: FontWeight.w600),
          subtitle: AppText.bodySM(
            'Quyền sử dụng mở rộng theo giấy phép người bán cung cấp.',
          ),
        ),
      ],
    ),
  );

  void _showSupport(BuildContext context) => showProvaSettingsSheet<void>(
    context,
    title: 'Hỗ trợ giao dịch',
    content: (sheet) => Column(
      children: [
        ListTile(
          leading: const Icon(HomeIcons.receipt),
          title: const AppText.body('Xem đơn hàng'),
          subtitle: const AppText.bodySM(
            'Kiểm tra trạng thái và chi tiết giao dịch.',
          ),
          onTap: () {
            Navigator.pop(sheet);
            context.push(RouteNames.orders);
          },
        ),
        ListTile(
          leading: const Icon(HomeIcons.messageCircle),
          title: const AppText.body('Mở tin nhắn'),
          subtitle: const AppText.bodySM(
            'Trao đổi trong cuộc trò chuyện của giao dịch.',
          ),
          onTap: () {
            Navigator.pop(sheet);
            context.go(RouteNames.inbox);
          },
        ),
      ],
    ),
  );
}

typedef _HubEntry = ({
  String key,
  String title,
  String subtitle,
  IconData icon,
  String route,
});

const _workEntries = <_HubEntry>[
  (
    key: 'post-job',
    title: 'Đăng công việc',
    subtitle: 'Tuyển freelancer',
    icon: HomeIcons.plus,
    route: RouteNames.jobCreate,
  ),
  (
    key: 'recommendations',
    title: 'Công việc gợi ý',
    subtitle: 'Theo kỹ năng của bạn',
    icon: HomeIcons.sparkles,
    route: RouteNames.jobRecommendations,
  ),
  (
    key: 'contracts',
    title: 'Xem hợp đồng',
    subtitle: 'Dự án & thỏa thuận',
    icon: HomeIcons.filePenLine,
    route: RouteNames.jobContracts,
  ),
  (
    key: 'applications',
    title: 'Job đã ứng tuyển',
    subtitle: 'Theo dõi trạng thái',
    icon: HomeIcons.briefcase,
    route: RouteNames.jobApplications,
  ),
];

const _assetEntries = <_HubEntry>[
  (
    key: 'marketplace',
    title: 'Marketplace',
    subtitle: 'Mã nguồn & template',
    icon: HomeIcons.shoppingBag,
    route: RouteNames.marketplace,
  ),
  (
    key: 'orders',
    title: 'Đơn hàng của tôi',
    subtitle: 'Theo dõi giao dịch',
    icon: HomeIcons.receipt,
    route: RouteNames.orders,
  ),
  (
    key: 'nft',
    title: 'NFT Ownership',
    subtitle: 'Quyền sở hữu tài sản',
    icon: HomeIcons.layers,
    route: RouteNames.nftOwnership,
  ),
  (
    key: 'portfolio',
    title: 'Portfolio',
    subtitle: 'Dự án & sản phẩm',
    icon: HomeIcons.folderOpen,
    route: RouteNames.portfolio,
  ),
];

class _HubTile extends StatelessWidget {
  const _HubTile({required this.entry});
  final _HubEntry entry;

  @override
  Widget build(BuildContext context) => InkWell(
    key: ValueKey('explore-${entry.key}'),
    borderRadius: AppRadius.cardSM,
    onTap: () => context.push(entry.route),
    child: ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 128),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 14),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 48,
              height: 48,
              decoration: BoxDecoration(
                color: AppColors.exploreSelected,
                borderRadius: AppRadius.cardMD,
              ),
              // Center the ink of Lucide's plus glyph within its font cell.
              child: entry.icon == HomeIcons.plus
                  ? Transform.translate(
                      offset: const Offset(-2, 2.5),
                      child: Icon(
                        entry.icon,
                        size: 25,
                        color: AppColors.primary,
                      ),
                    )
                  : Icon(entry.icon, size: 25, color: AppColors.primary),
            ),
            const SizedBox(height: 10),
            AppText.body(
              entry.title,
              color: AppColors.textPrimary,
              weight: FontWeight.w600,
              align: TextAlign.center,
            ),
            const SizedBox(height: 4),
            AppText.bodySM(
              entry.subtitle,
              color: AppColors.exploreMuted,
              align: TextAlign.center,
            ),
          ],
        ),
      ),
    ),
  );
}

class _UtilityRow extends StatelessWidget {
  const _UtilityRow({
    required this.title,
    required this.subtitle,
    required this.icon,
    required this.onTap,
  });
  final String title, subtitle;
  final IconData icon;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: const BoxDecoration(
      border: Border(bottom: BorderSide(color: AppColors.exploreBorder)),
    ),
    child: ListTile(
      contentPadding: EdgeInsets.zero,
      minVerticalPadding: 14,
      leading: Icon(icon, color: AppColors.primary),
      title: AppText.body(title, color: AppColors.textPrimary),
      subtitle: Padding(
        padding: const EdgeInsets.only(top: 4),
        child: AppText.bodySM(subtitle, color: AppColors.exploreMuted),
      ),
      onTap: onTap,
    ),
  );
}

/// The mobile contract list is not connected yet; never infer contracts from jobs.
class ExploreContractsScreen extends StatelessWidget {
  const ExploreContractsScreen({super.key, required this.inbox});
  final InboxPreview inbox;

  @override
  Widget build(BuildContext context) => ExplorePage(
    inbox: inbox,
    title: 'Hợp đồng',
    showBack: true,
    backTooltip: 'Quay lại',
    children: [
      Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Icon(
              HomeIcons.filePenLine,
              size: 40,
              color: AppColors.primary,
            ),
            const SizedBox(height: 18),
            const AppText.headingLG('Chưa có hợp đồng'),
            const SizedBox(height: 10),
            const AppText.body(
              'Các thỏa thuận của dự án sẽ được tập hợp ở đây. '
              'Bạn có thể bắt đầu bằng việc tìm công việc phù hợp.',
              color: AppColors.exploreMuted,
            ),
            const SizedBox(height: 20),
            FilledButton(
              onPressed: () => context.push(RouteNames.jobRecommendations),
              child: const Text('Tìm công việc'),
            ),
          ],
        ),
      ),
    ],
  );
}
