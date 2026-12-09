import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../../../../core/providers/core_providers.dart';
import '../../../../shared/widgets/store_purchase_notice.dart';
import '../../../auth/providers/me_provider.dart';
import '../../../../shared/widgets/guided_tour.dart';
import '../../../../core/config/app_prefs.dart';

/// Saved in `accounts.tours_seen`, next to the web tours (ADR-052).
const mobileHomeTour = 'mobile-home';

/// Guided tour of the home tab. The keys are attached to the widgets it
/// points at; steps whose widget is not on screen are skipped.
abstract final class HomeTour {
  /// `main()` turns this on so the tour can open at launch; tests leave it
  /// off. With an account it opens once per account.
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

  static List<TourStep> get steps => stepsFor(storeBuild: false);

  /// The Play build drops the purchase step and crypto wording (ADR-055).
  static List<TourStep> stepsFor({required bool storeBuild}) => [
    TourStep(
      target: search,
      title: tr('Tìm kiếm', 'Search'),
      body: tr(
        'Tìm mã nguồn, template, ứng dụng theo từ khóa hoặc loại.',
        'Search source code, templates and apps by keyword or type.',
      ),
    ),
    TourStep(
      target: orders,
      title: tr('Đơn hàng của tôi', 'My orders'),
      body: storeBuild
          ? tr(
              'Theo dõi đơn hàng và trạng thái của đơn.',
              'Track your orders and their status.',
            )
          : tr(
              'Theo dõi đơn đã mua và trạng thái thanh toán.',
              'Track what you bought and its payment status.',
            ),
    ),
    TourStep(
      target: bell,
      title: tr('Thông báo', 'Notifications'),
      body: tr(
        'Chấm đỏ nghĩa là bạn có thông báo chưa đọc.',
        'A red dot means you have unread notifications.',
      ),
    ),
    TourStep(
      target: menu,
      title: 'Menu',
      body: tr(
        'Không gian làm việc (Marketplace, đăng job, đơn hàng, Portfolio), Cài đặt, Ngôn ngữ, Đăng xuất và xem lại hướng dẫn này.',
        'Workspace (Marketplace, post a job, orders, portfolio), Settings, Language, Sign out, and this guide again.',
      ),
    ),
    TourStep(
      target: hero,
      title: tr('Khám phá nhanh', 'Quick start'),
      body: storeBuild
          ? tr(
              'Vuốt qua các thẻ để vào Marketplace, AI Matching, đơn hàng và Portfolio.',
              'Swipe through the cards to open the Marketplace, AI Matching, orders and your portfolio.',
            )
          : tr(
              'Vuốt qua các thẻ để vào Marketplace, AI Matching, đơn hàng và Portfolio on-chain.',
              'Swipe through the cards to open the Marketplace, AI Matching, orders and your on-chain portfolio.',
            ),
    ),
    TourStep(
      target: hire,
      title: tr('Thuê Freelancer', 'Hire a freelancer'),
      body: tr(
        'Đăng dự án kèm ngân sách, nhận đề xuất từ freelancer và chọn người phù hợp nhất.',
        'Post a project with a budget, get proposals from freelancers and pick the best fit.',
      ),
    ),
    TourStep(
      target: buy,
      title: storeBuild
          ? tr('Xem tài sản số', 'Browse digital assets')
          : tr('Mua tài sản số', 'Buy digital assets'),
      body: storeBuild
          ? tr(
              'Xem source code, template, plugin có sẵn và nhắn tin với người bán.',
              'Browse ready-made source code, templates and plugins, and message the seller.',
            )
          : tr(
              'Mua source code, template, plugin có sẵn; tiền được giữ ký quỹ đến khi bạn nhận hàng.',
              'Buy ready-made source code, templates and plugins; your money is held until you receive them.',
            ),
    ),
    TourStep(
      target: shortcuts,
      title: tr('Tính năng chính', 'Key features'),
      body: storeBuild
          ? tr(
              'AI Matching ghép bạn với freelancer phù hợp, Dispute Resolution xử lý tranh chấp.',
              'AI Matching pairs you with the right freelancer; Dispute Resolution handles disagreements.',
            )
          : tr(
              'AI Matching ghép bạn với freelancer phù hợp, Smart Contract giữ tiền ký quỹ, NFT chứng nhận quyền sở hữu, Dispute Resolution xử lý tranh chấp.',
              'AI Matching pairs you with the right freelancer, a Smart Contract holds the payment, an NFT proves ownership, and Dispute Resolution handles disagreements.',
            ),
    ),
    TourStep(
      target: featured,
      title: tr('Tài sản số nổi bật', 'Featured digital assets'),
      body: tr(
        'Nhấn vào tài sản để xem chi tiết, "Xem tất cả" để mở Marketplace.',
        'Tap an asset for details, or "See all" to open the Marketplace.',
      ),
    ),
    TourStep(
      target: nav,
      title: tr('Thanh điều hướng', 'Navigation bar'),
      body: storeBuild
          ? tr(
              'Chuyển giữa Trang chủ, Khám phá, Tin nhắn, Tài khoản và Thêm. Mở Thêm để truy cập các tiện ích.',
              'Switch between Home, Explore, Messages, Account and More. Open More for the tools.',
            )
          : tr(
              'Chuyển giữa Trang chủ, Khám phá, Tin nhắn, Tài khoản và Thêm. Mở Thêm để truy cập Ví và các tiện ích.',
              'Switch between Home, Explore, Messages, Account and More. Open More for your wallet and tools.',
            ),
    ),
  ];

  static Future<void> start(BuildContext context) =>
      showGuidedTour(context, stepsFor(storeBuild: storeBuildOf(context)));

  /// Opens the tour after the first frame if [autoStart] is still on, then
  /// runs [then] (it waits for the tour to close).
  static void maybeAutoStart(
    BuildContext context, {
    Future<void> Function()? then,
  }) {
    final run = autoStart;
    autoStart = false;
    if (!run && then == null) return;
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (run && context.mounted) await _startOnce(context);
      if (context.mounted) await then?.call();
    });
  }

  /// Also remembered on the device, per account: a server without
  /// `/me/tours` cannot keep it, and the tour would open at every sign-in.
  static const _device = FlutterSecureStorage(
    aOptions: AndroidOptions(storageNamespace: 'prova_tours'),
  );

  static Future<bool> _readSeen(String key) async {
    try {
      return await _device.read(key: key) != null;
    } on Object {
      return false;
    }
  }

  static Future<void> _startOnce(BuildContext context) async {
    final container = ProviderScope.containerOf(context, listen: false);
    if (!container.read(authControllerProvider).api.configured) {
      return start(context); // the demo has no account to remember it
    }
    final account = container.read(currentMeProvider.notifier);
    final me = await account.reload();
    if (me == null || me.toursSeen.contains(mobileHomeTour)) return;
    final key = 'seen:${me.accountId}:$mobileHomeTour';
    if (await _readSeen(key)) return;
    if (!context.mounted) return;
    await start(context);
    account.tourSeen(mobileHomeTour);
    await _device.write(key: key, value: '1').catchError((_) {});
    try {
      await container.read(meRepositoryProvider).markTourSeen(mobileHomeTour);
    } on Object {
      // Not saved: the tour simply opens once more next time.
    }
  }
}
