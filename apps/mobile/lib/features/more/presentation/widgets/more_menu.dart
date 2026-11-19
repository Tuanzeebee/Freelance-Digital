import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/router/route_names.dart';
import '../../../home/presentation/widgets/home_icons.dart';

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

const quickMenu = [
  MoreMenuEntry(
    'marketplace',
    'Marketplace',
    'Mua & bán tài sản số',
    HomeIcons.shoppingBag,
    AppColors.primary,
    route: RouteNames.marketplace,
    storeSubtitle: 'Xem & quản lý tài sản số',
  ),
  MoreMenuEntry(
    'post-job',
    'Đăng Job mới',
    'Tạo dự án tuyển dụng',
    HomeIcons.briefcase,
    AppColors.aiAccent,
    route: RouteNames.jobCreate,
  ),
  MoreMenuEntry(
    'applications',
    'Job đang ứng tuyển',
    'Theo dõi trạng thái',
    HomeIcons.filePenLine,
    AppColors.utilityGreen,
    route: RouteNames.jobApplications,
  ),
  MoreMenuEntry(
    'contracts',
    'Hợp đồng',
    'Ký, tiến độ & bàn giao',
    HomeIcons.filePenLine,
    AppColors.primary,
    route: RouteNames.jobContracts,
  ),
  MoreMenuEntry(
    'orders',
    'Đơn hàng của tôi',
    'Quản lý mua & bán',
    HomeIcons.box,
    AppColors.utilityAmber,
    route: RouteNames.orders,
    storeSubtitle: 'Theo dõi đơn hàng',
  ),
  MoreMenuEntry(
    'licenses',
    'Giấy phép của tôi',
    'Chứng nhận & tra mã',
    HomeIcons.shieldCheck,
    AppColors.utilityGreen,
    route: RouteNames.licenses,
  ),
  MoreMenuEntry(
    'matching',
    'AI Matching',
    'Gợi ý phù hợp',
    HomeIcons.sparkles,
    AppColors.aiAccent,
    route: RouteNames.jobMatching,
  ),
  MoreMenuEntry(
    'escrow',
    'Smart Escrow',
    'Theo dõi tiền bảo chứng',
    HomeIcons.shieldCheck,
    AppColors.primary,
    route: RouteNames.orders,
    storeTitle: 'Đơn hàng',
    storeSubtitle: 'Theo dõi tiến độ đơn',
  ),
  MoreMenuEntry(
    'nft',
    'NFT Ownership',
    'Sở hữu trên blockchain',
    HomeIcons.layers,
    AppColors.aiAccent,
    route: RouteNames.nftOwnership,
    storeTitle: 'Chứng nhận sở hữu',
    storeSubtitle: 'Bản ghi quyền sở hữu',
  ),
  MoreMenuEntry(
    'my-assets',
    'Tài sản của tôi',
    'Giá bán & đăng bán',
    HomeIcons.box,
    AppColors.utilityGreen,
    route: RouteNames.myAssets,
  ),
  MoreMenuEntry(
    'portfolio',
    'Portfolio on-chain',
    'Dự án & tài sản on-chain',
    HomeIcons.chart,
    AppColors.utilityGreen,
    route: RouteNames.portfolio,
    storeTitle: 'Portfolio',
    storeSubtitle: 'Dự án & tài sản',
  ),
  MoreMenuEntry(
    'disputes',
    'Tranh chấp',
    'Theo dõi đơn khiếu nại',
    HomeIcons.scale,
    AppColors.utilityRose,
    route: RouteNames.cases,
  ),
];

const utilityMenu = [
  MoreMenuEntry(
    'manage-jobs',
    'Quản lý Job',
    'Job đã đăng & đang chạy',
    HomeIcons.calendar,
    AppColors.primary,
    route: RouteNames.jobManage,
  ),
  MoreMenuEntry(
    'billing',
    'Gói & AI Credit',
    'Hạn mức và số dư Credit',
    HomeIcons.layers,
    AppColors.primary,
    route: RouteNames.billing,
  ),
  MoreMenuEntry(
    'history',
    'Lịch sử giao dịch',
    'Lịch sử giao dịch ví',
    HomeIcons.clock,
    AppColors.aiAccent,
    route: RouteNames.walletHistory,
    storeSubtitle: 'Giao dịch theo đơn hàng',
  ),
  MoreMenuEntry(
    'security',
    'Bảo mật',
    'Xác thực hai bước',
    HomeIcons.fingerprint,
    AppColors.utilityGreen,
    route: RouteNames.profileTotp,
  ),
  MoreMenuEntry(
    'settings',
    'Cài đặt',
    'Tùy chỉnh ứng dụng',
    HomeIcons.settings,
    AppColors.utilityAmber,
    route: RouteNames.settings,
  ),
  MoreMenuEntry(
    'language',
    'Ngôn ngữ',
    'Tiếng Việt',
    HomeIcons.globe,
    AppColors.primary,
  ),
  MoreMenuEntry(
    'support',
    'Hỗ trợ',
    'Trung tâm trợ giúp',
    HomeIcons.messageCircle,
    AppColors.aiAccent,
  ),
  MoreMenuEntry(
    'wallet',
    'Ví của tôi',
    'Số dư & giao dịch ví',
    HomeIcons.wallet,
    AppColors.primary,
    route: RouteNames.wallet,
    storeTitle: 'Thu nhập & chi tiêu',
    storeSubtitle: 'Tiền bảo chứng theo đơn hàng',
  ),
];
