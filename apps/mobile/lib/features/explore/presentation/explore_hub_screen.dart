import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../shared/widgets/store_purchase_notice.dart';
import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/app_text.dart';
import '../../account_settings/presentation/widgets/prova_settings_widgets.dart';
import '../../home/presentation/widgets/home_icons.dart';
import '../../inbox/data/inbox_preview.dart';
import 'widgets/explore_page.dart';
import '../../../core/config/app_prefs.dart';

class ExploreHubScreen extends StatelessWidget {
  const ExploreHubScreen.work({super.key, required this.inbox}) : work = true;
  const ExploreHubScreen.assets({super.key, required this.inbox})
    : work = false;
  final InboxPreview inbox;
  final bool work;

  @override
  Widget build(BuildContext context) => ExplorePage(
    inbox: inbox,
    title: work ? tr('Công việc', 'Work') : tr('Tài sản số', 'Digital assets'),
    showBack: true,
    subtitle: work
        ? tr(
            'Tìm dự án phù hợp, theo dõi công việc.',
            'Find the right projects, follow your work.',
          )
        : storeBuildOf(context)
        ? tr(
            'Khám phá và quản lý tài sản số.',
            'Explore and manage digital assets.',
          )
        : tr(
            'Khám phá, mua và quản lý tài sản số.',
            'Explore, buy and manage digital assets.',
          ),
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
                      work
                          ? tr('Chức năng công việc', 'Work tools')
                          : tr('Chức năng tài sản', 'Asset tools'),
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
                    title: tr('Tất cả công việc', 'All jobs'),
                    subtitle: tr('Duyệt danh sách dự án', 'Browse projects'),
                    icon: HomeIcons.search,
                    onTap: () => context.push(RouteNames.jobList),
                  ),
                  _UtilityRow(
                    title: tr('Quản lý job đã đăng', 'Manage posted jobs'),
                    subtitle: tr(
                      'Đề xuất & tiến độ tuyển dụng',
                      'Proposals & hiring progress',
                    ),
                    icon: HomeIcons.calendar,
                    onTap: () => context.push(RouteNames.jobManage),
                  ),
                ]
              : [
                  _UtilityRow(
                    title: tr('Giấy phép sử dụng', 'Usage licenses'),
                    subtitle: tr(
                      'Cá nhân, thương mại, mở rộng',
                      'Personal, commercial, extended',
                    ),
                    icon: HomeIcons.filePenLine,
                    onTap: () => _showLicenses(context),
                  ),
                  _UtilityRow(
                    title: tr('Hỗ trợ giao dịch', 'Order help'),
                    subtitle: tr('Đơn hàng & tranh chấp', 'Orders & disputes'),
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
    title: tr('Giấy phép sử dụng', 'Usage licenses'),
    content: (_) => Column(
      children: [
        ListTile(
          title: AppText.body(
            tr('Cá nhân', 'Personal'),
            weight: FontWeight.w600,
          ),
          subtitle: AppText.bodySM(
            tr(
              'Xem phạm vi dùng cho dự án cá nhân trong từng tài sản.',
              'See the personal-use scope of each asset.',
            ),
          ),
        ),
        ListTile(
          title: AppText.body(
            tr('Thương mại', 'Commercial'),
            weight: FontWeight.w600,
          ),
          subtitle: AppText.bodySM(
            tr(
              'Đọc điều kiện sử dụng thương mại trước khi mua.',
              'Read the commercial-use terms before buying.',
            ),
          ),
        ),
        ListTile(
          title: AppText.body(
            tr('Mở rộng', 'Extended'),
            weight: FontWeight.w600,
          ),
          subtitle: AppText.bodySM(
            tr(
              'Quyền sử dụng mở rộng theo giấy phép người bán cung cấp.',
              'Extended usage rights under the seller’s license.',
            ),
          ),
        ),
      ],
    ),
  );

  void _showSupport(BuildContext context) => showProvaSettingsSheet<void>(
    context,
    title: tr('Hỗ trợ giao dịch', 'Order help'),
    content: (sheet) => Column(
      children: [
        ListTile(
          leading: const Icon(HomeIcons.receipt),
          title: AppText.body(tr('Xem đơn hàng', 'View orders')),
          subtitle: AppText.bodySM(
            tr(
              'Kiểm tra trạng thái và chi tiết giao dịch.',
              'Check order status and details.',
            ),
          ),
          onTap: () {
            Navigator.pop(sheet);
            context.push(RouteNames.orders);
          },
        ),
        ListTile(
          leading: const Icon(HomeIcons.messageCircle),
          title: AppText.body(tr('Mở tin nhắn', 'Open messages')),
          subtitle: AppText.bodySM(
            tr(
              'Trao đổi trong cuộc trò chuyện của giao dịch.',
              'Talk in the order’s conversation.',
            ),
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

List<_HubEntry> get _workEntries => [
  (
    key: 'post-job',
    title: tr('Đăng công việc', 'Post a job'),
    subtitle: tr('Tuyển freelancer', 'Hire freelancers'),
    icon: HomeIcons.plus,
    route: RouteNames.jobCreate,
  ),
  (
    key: 'recommendations',
    title: tr('Công việc gợi ý', 'Recommended jobs'),
    subtitle: tr('Theo kỹ năng của bạn', 'Based on your skills'),
    icon: HomeIcons.sparkles,
    route: RouteNames.jobRecommendations,
  ),
  (
    key: 'contracts',
    title: tr('Xem hợp đồng', 'View contracts'),
    subtitle: tr('Dự án & thỏa thuận', 'Projects & agreements'),
    icon: HomeIcons.filePenLine,
    route: RouteNames.jobContracts,
  ),
  (
    key: 'applications',
    title: tr('Job đã ứng tuyển', 'Jobs I applied to'),
    subtitle: tr('Theo dõi trạng thái', 'Follow status'),
    icon: HomeIcons.briefcase,
    route: RouteNames.jobApplications,
  ),
];

List<_HubEntry> get _assetEntries => [
  (
    key: 'marketplace',
    title: 'Marketplace',
    subtitle: tr('Mã nguồn & template', 'Source code & templates'),
    icon: HomeIcons.shoppingBag,
    route: RouteNames.marketplace,
  ),
  (
    key: 'orders',
    title: tr('Đơn hàng của tôi', 'My orders'),
    subtitle: tr('Theo dõi giao dịch', 'Follow your orders'),
    icon: HomeIcons.receipt,
    route: RouteNames.orders,
  ),
  (
    key: 'nft',
    title: 'NFT Ownership',
    subtitle: tr('Quyền sở hữu tài sản', 'Asset ownership'),
    icon: HomeIcons.layers,
    route: RouteNames.nftOwnership,
  ),
  (
    key: 'portfolio',
    title: 'Portfolio',
    subtitle: tr('Dự án & sản phẩm', 'Projects & products'),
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
              storeBuildOf(context) && entry.key == 'nft'
                  ? tr('Chứng nhận sở hữu', 'Ownership proof')
                  : entry.title,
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
    decoration: BoxDecoration(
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
