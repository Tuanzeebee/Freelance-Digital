import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../../../../core/providers/core_providers.dart';
import '../../../../shared/widgets/store_purchase_notice.dart';
import '../../../auth/providers/me_provider.dart';
import '../../../../shared/widgets/guided_tour.dart';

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
      title: 'Tìm kiếm',
      body: 'Tìm mã nguồn, template, ứng dụng theo từ khóa hoặc loại.',
    ),
    TourStep(
      target: orders,
      title: 'Đơn hàng của tôi',
      body: storeBuild
          ? 'Theo dõi đơn hàng và trạng thái của đơn.'
          : 'Theo dõi đơn đã mua và trạng thái thanh toán.',
    ),
    TourStep(
      target: bell,
      title: 'Thông báo',
      body: 'Chấm đỏ nghĩa là bạn có thông báo chưa đọc.',
    ),
    TourStep(
      target: menu,
      title: 'Menu',
      body:
          'Không gian làm việc (Marketplace, đăng job, đơn hàng, '
          'Portfolio), Cài đặt, Ngôn ngữ, Đăng xuất '
          'và xem lại hướng dẫn này.',
    ),
    TourStep(
      target: hero,
      title: 'Khám phá nhanh',
      body: storeBuild
          ? 'Vuốt qua các thẻ để vào Marketplace, AI Matching, '
                'đơn hàng và Portfolio.'
          : 'Vuốt qua các thẻ để vào Marketplace, AI Matching, '
                'đơn hàng và Portfolio on-chain.',
    ),
    TourStep(
      target: hire,
      title: 'Thuê Freelancer',
      body:
          'Đăng dự án kèm ngân sách, nhận đề xuất từ freelancer '
          'và chọn người phù hợp nhất.',
    ),
    TourStep(
      target: buy,
      title: storeBuild ? 'Xem tài sản số' : 'Mua tài sản số',
      body: storeBuild
          ? 'Xem source code, template, plugin có sẵn '
                'và nhắn tin với người bán.'
          : 'Mua source code, template, plugin có sẵn; '
                'tiền được giữ ký quỹ đến khi bạn nhận hàng.',
    ),
    TourStep(
      target: shortcuts,
      title: 'Tính năng chính',
      body: storeBuild
          ? 'AI Matching ghép bạn với freelancer phù hợp, '
                'Dispute Resolution xử lý tranh chấp.'
          : 'AI Matching ghép bạn với freelancer phù hợp, Smart Contract '
                'giữ tiền ký quỹ, NFT chứng nhận quyền sở hữu, '
                'Dispute Resolution xử lý tranh chấp.',
    ),
    TourStep(
      target: featured,
      title: 'Tài sản số nổi bật',
      body: 'Nhấn vào tài sản để xem chi tiết, "Xem tất cả" để mở Marketplace.',
    ),
    TourStep(
      target: nav,
      title: 'Thanh điều hướng',
      body: storeBuild
          ? 'Chuyển giữa Trang chủ, Khám phá, Tin nhắn, Tài khoản và Thêm. '
                'Mở Thêm để truy cập các tiện ích.'
          : 'Chuyển giữa Trang chủ, Khám phá, Tin nhắn, Tài khoản và Thêm. '
                'Mở Thêm để truy cập Ví và các tiện ích.',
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
