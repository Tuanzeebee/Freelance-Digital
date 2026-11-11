import 'package:flutter/widgets.dart';

import '../../../../shared/widgets/guided_tour.dart';

/// Guided tour of the home tab. The keys are attached to the widgets it
/// points at; steps whose widget is not on screen are skipped.
abstract final class HomeTour {
  /// `main()` turns this on so the tour opens once per app launch; tests
  /// leave it off. ponytail: per launch, not per user — persist a "seen"
  /// flag (shared_preferences) when that matters.
  static bool autoStart = false;

  static final search = GlobalKey(debugLabel: 'tour-search');
  static final orders = GlobalKey(debugLabel: 'tour-orders');
  static final bell = GlobalKey(debugLabel: 'tour-bell');
  static final menu = GlobalKey(debugLabel: 'tour-menu');
  static final hero = GlobalKey(debugLabel: 'tour-hero');
  static final shortcuts = GlobalKey(debugLabel: 'tour-shortcuts');
  static final hire = GlobalKey(debugLabel: 'tour-hire');
  static final buy = GlobalKey(debugLabel: 'tour-buy');
  static final featured = GlobalKey(debugLabel: 'tour-featured');
  static final nav = GlobalKey(debugLabel: 'tour-nav');

  static List<TourStep> get steps => [
        TourStep(
            target: search,
            title: 'Tìm kiếm',
            body: 'Tìm mã nguồn, template, ứng dụng theo từ khóa hoặc loại.'),
        TourStep(
            target: orders,
            title: 'Đơn hàng của tôi',
            body: 'Theo dõi đơn đã mua và trạng thái thanh toán.'),
        TourStep(
            target: bell,
            title: 'Thông báo',
            body: 'Chấm đỏ nghĩa là bạn có thông báo chưa đọc.'),
        TourStep(
            target: menu,
            title: 'Menu',
            body: 'Lối vào Marketplace, đăng job, đơn hàng, Portfolio '
                'và xem lại hướng dẫn này.'),
        TourStep(
            target: hero,
            title: 'Khám phá nhanh',
            body: 'Vuốt qua các thẻ để vào Marketplace, AI Matching, '
                'đơn hàng và Portfolio on-chain.'),
        TourStep(
            target: shortcuts,
            title: 'Tính năng chính',
            body: 'AI Matching ghép bạn với freelancer phù hợp, Smart Contract '
                'giữ tiền ký quỹ, NFT chứng nhận quyền sở hữu, '
                'Dispute Resolution xử lý tranh chấp.'),
        TourStep(
            target: hire,
            title: 'Thuê Freelancer',
            body: 'Đăng dự án kèm ngân sách, nhận đề xuất từ freelancer '
                'và chọn người phù hợp nhất.'),
        TourStep(
            target: buy,
            title: 'Mua tài sản số',
            body: 'Mua source code, template, plugin có sẵn; '
                'tiền được giữ ký quỹ đến khi bạn nhận hàng.'),
        TourStep(
            target: featured,
            title: 'Tài sản số nổi bật',
            body: 'Nhấn vào thẻ để xem chi tiết, nhấn tim để lưu lại.'),
        TourStep(
            target: nav,
            title: 'Thanh điều hướng',
            body:
                'Chuyển giữa Trang chủ, Khám phá, Tin nhắn, Tài khoản và Thêm. '
                'Mở Thêm để truy cập Ví và các tiện ích.'),
      ];

  static Future<void> start(BuildContext context) =>
      showGuidedTour(context, steps);

  /// Opens the tour after the first frame if [autoStart] is still on.
  static void maybeAutoStart(BuildContext context) {
    if (!autoStart) return;
    autoStart = false;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (context.mounted) start(context);
    });
  }
}
