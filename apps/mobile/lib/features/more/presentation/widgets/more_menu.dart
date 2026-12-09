import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/router/route_names.dart';
import '../../../home/presentation/widgets/home_icons.dart';
import '../../../../core/config/app_prefs.dart';

class MoreMenuEntry {
  const MoreMenuEntry(
    this.id,
    this.title,
    this.subtitle,
    this.icon,
    this.color, {
    this.route,
    this.storeTitle,
    this.storeSubtitle,
  });

  /// Wording for the Play build (ADR-055), when it differs.
  final String? storeTitle, storeSubtitle;

  MoreMenuEntry display({required bool storeBuild}) => storeBuild
      ? MoreMenuEntry(
          id,
          storeTitle ?? title,
          storeSubtitle ?? subtitle,
          icon,
          color,
          route: route,
        )
      : this;

  final String id, title, subtitle;
  final IconData icon;
  final Color color;
  final String? route;
}

List<MoreMenuEntry> get quickMenu => [
  MoreMenuEntry(
    'marketplace',
    'Marketplace',
    tr('Mua & bán tài sản số', 'Buy & sell digital assets'),
    HomeIcons.shoppingBag,
    AppColors.primary,
    route: RouteNames.marketplace,
    storeSubtitle: tr(
      'Xem & quản lý tài sản số',
      'Browse & manage digital assets',
    ),
  ),
  MoreMenuEntry(
    'post-job',
    tr('Đăng Job mới', 'Post a new job'),
    tr('Tạo dự án tuyển dụng', 'Create a hiring project'),
    HomeIcons.briefcase,
    AppColors.aiAccent,
    route: RouteNames.jobCreate,
  ),
  MoreMenuEntry(
    'applications',
    tr('Job đang ứng tuyển', 'Jobs I applied to'),
    tr('Theo dõi trạng thái', 'Track status'),
    HomeIcons.filePenLine,
    AppColors.utilityGreen,
    route: RouteNames.jobApplications,
  ),
  MoreMenuEntry(
    'contracts',
    tr('Hợp đồng', 'Contracts'),
    tr('Ký, tiến độ & bàn giao', 'Signing, progress & delivery'),
    HomeIcons.filePenLine,
    AppColors.primary,
    route: RouteNames.jobContracts,
  ),
  MoreMenuEntry(
    'orders',
    tr('Đơn hàng của tôi', 'My orders'),
    tr('Quản lý mua & bán', 'Manage buying & selling'),
    HomeIcons.box,
    AppColors.utilityAmber,
    route: RouteNames.orders,
    storeSubtitle: tr('Theo dõi đơn hàng', 'Track orders'),
  ),
  MoreMenuEntry(
    'licenses',
    tr('Giấy phép của tôi', 'My licenses'),
    tr('Chứng nhận & tra mã', 'Certificates & code lookup'),
    HomeIcons.shieldCheck,
    AppColors.utilityGreen,
    route: RouteNames.licenses,
  ),
  MoreMenuEntry(
    'matching',
    'AI Matching',
    tr('Gợi ý phù hợp', 'Matching suggestions'),
    HomeIcons.sparkles,
    AppColors.aiAccent,
    route: RouteNames.jobMatching,
  ),
  MoreMenuEntry(
    'escrow',
    'Smart Escrow',
    tr('Theo dõi tiền bảo chứng', 'Track held payments'),
    HomeIcons.shieldCheck,
    AppColors.primary,
    route: RouteNames.orders,
    storeTitle: tr('Đơn hàng', 'Orders'),
    storeSubtitle: tr('Theo dõi tiến độ đơn', 'Track order progress'),
  ),
  MoreMenuEntry(
    'nft',
    'NFT Ownership',
    tr('Sở hữu trên blockchain', 'Ownership on the blockchain'),
    HomeIcons.layers,
    AppColors.aiAccent,
    route: RouteNames.nftOwnership,
    storeTitle: tr('Chứng nhận sở hữu', 'Ownership proof'),
    storeSubtitle: tr('Bản ghi quyền sở hữu', 'Ownership records'),
  ),
  MoreMenuEntry(
    'my-assets',
    tr('Tài sản của tôi', 'My assets'),
    tr('Giá bán & đăng bán', 'Prices & listings'),
    HomeIcons.box,
    AppColors.utilityGreen,
    route: RouteNames.myAssets,
  ),
  MoreMenuEntry(
    'portfolio',
    'Portfolio on-chain',
    tr('Dự án & tài sản on-chain', 'On-chain projects & assets'),
    HomeIcons.chart,
    AppColors.utilityGreen,
    route: RouteNames.portfolio,
    storeTitle: 'Portfolio',
    storeSubtitle: tr('Dự án & tài sản', 'Projects & assets'),
  ),
  MoreMenuEntry(
    'disputes',
    tr('Tranh chấp', 'Disputes'),
    tr('Theo dõi đơn khiếu nại', 'Track your claims'),
    HomeIcons.scale,
    AppColors.utilityRose,
    route: RouteNames.cases,
  ),
];

List<MoreMenuEntry> get utilityMenu => [
  MoreMenuEntry(
    'manage-jobs',
    tr('Quản lý Job', 'Manage jobs'),
    tr('Job đã đăng & đang chạy', 'Posted & running jobs'),
    HomeIcons.calendar,
    AppColors.primary,
    route: RouteNames.jobManage,
  ),
  MoreMenuEntry(
    'billing',
    tr('Gói & AI Credit', 'Plans & AI Credit'),
    tr('Hạn mức và số dư Credit', 'Limits and Credit balance'),
    HomeIcons.layers,
    AppColors.primary,
    route: RouteNames.billing,
  ),
  MoreMenuEntry(
    'history',
    tr('Lịch sử giao dịch', 'Transaction history'),
    tr('Lịch sử giao dịch ví', 'Wallet transaction history'),
    HomeIcons.clock,
    AppColors.aiAccent,
    route: RouteNames.walletHistory,
    storeSubtitle: tr('Giao dịch theo đơn hàng', 'Transactions by order'),
  ),
  MoreMenuEntry(
    'security',
    tr('Bảo mật', 'Security'),
    tr('Xác thực hai bước', 'Two-step verification'),
    HomeIcons.fingerprint,
    AppColors.utilityGreen,
    route: RouteNames.profileTotp,
  ),
  MoreMenuEntry(
    'settings',
    tr('Cài đặt', 'Settings'),
    tr('Tùy chỉnh ứng dụng', 'App preferences'),
    HomeIcons.settings,
    AppColors.utilityAmber,
    route: RouteNames.settings,
  ),
  MoreMenuEntry(
    'language',
    tr('Ngôn ngữ', 'Language'),
    AppPrefs.english
        ? 'English'
        : 'Tiếng Việt', // vi-only: a language's own name
    HomeIcons.globe,
    AppColors.primary,
  ),
  MoreMenuEntry(
    'support',
    tr('Hỗ trợ', 'Support'),
    tr('Trung tâm trợ giúp', 'Help center'),
    HomeIcons.messageCircle,
    AppColors.aiAccent,
  ),
  MoreMenuEntry(
    'wallet',
    tr('Ví của tôi', 'My wallet'),
    tr('Số dư & giao dịch ví', 'Wallet balance & transactions'),
    HomeIcons.wallet,
    AppColors.primary,
    route: RouteNames.wallet,
    storeTitle: tr('Thu nhập & chi tiêu', 'Income & spending'),
    storeSubtitle: tr('Tiền bảo chứng theo đơn hàng', 'Money held per order'),
  ),
];
