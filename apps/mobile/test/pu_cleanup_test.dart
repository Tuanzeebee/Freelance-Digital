// Phase PU: UI the backend cannot serve is gone (docs/planning/2026-11-12-mobile-ui-gap-review.md).
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';

/// A tall viewport so lazily built lists render the items under test.
Future<void> open(WidgetTester tester, String path) async {
  tester.view.physicalSize = const Size(393, 2400);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final router = createAppRouter(initialLocation: path);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  group('X1 X2 X3 social features', () {
    testWidgets('public_profile_has_no_follow', (tester) async {
      await open(tester, RouteNames.publicProfile);
      expect(find.text('Nhắn tin'), findsWidgets);
      expect(find.text('Theo dõi'), findsNothing);
      expect(find.text('Đang theo dõi'), findsNothing);
    });

    testWidgets('product_detail_has_no_follow_or_favourite', (tester) async {
      await open(tester, RouteNames.projectDetail);
      expect(find.text('DevStudio'), findsOneWidget);
      expect(find.text('Theo dõi'), findsNothing);
      expect(find.byTooltip('Yêu thích'), findsNothing);
      expect(find.byTooltip('Chia sẻ'), findsOneWidget);
    });

    testWidgets('home_asset_cards_have_no_favourite', (tester) async {
      await open(tester, RouteNames.home);
      expect(find.text('Tài sản số nổi bật'), findsOneWidget);
      expect(find.byTooltip('Yêu thích'), findsNothing);
    });

    testWidgets('marketplace_cards_have_no_favourite', (tester) async {
      await open(tester, RouteNames.marketplace);
      expect(find.text('Prova Marketplace'), findsOneWidget);
      expect(find.byTooltip('Yêu thích'), findsNothing);
    });

    testWidgets('job_list_has_no_saved_jobs', (tester) async {
      await open(tester, RouteNames.jobList);
      expect(find.byTooltip('Lưu job'), findsNothing);
      // The filter sheet only held "saved only"; category chips stay.
      expect(find.byTooltip('Lọc job'), findsNothing);
      expect(find.text('Web3'), findsWidgets);
    });

    testWidgets('ai_matching_has_no_saved_freelancers', (tester) async {
      await open(tester, RouteNames.jobMatching);
      expect(find.text('AI Matching Engine'), findsWidgets);
      expect(find.byTooltip('Lưu freelancer'), findsNothing);
      expect(find.textContaining('Đã lưu ('), findsNothing);
    });
  });

  group('X4 X14 X24 X25 marketplace data', () {
    testWidgets('product_seller_card_shows_only_backend_stats', (tester) async {
      await open(tester, RouteNames.projectDetail);
      expect(find.text('4.8 (124 đánh giá)'), findsOneWidget);
      expect(find.text('Phản hồi <1h'), findsNothing);
      expect(find.textContaining('Đã bán'), findsNothing);
      expect(find.textContaining('312 sản phẩm'), findsNothing);
      // N1: the strike-through price and discount stay (owner decision).
      expect(find.text('−26%'), findsOneWidget);
    });

    testWidgets('home_asset_cards_have_no_rating', (tester) async {
      await open(tester, RouteNames.home);
      for (final rating in ['4.7 (86)', '4.8 (156)', '4.9 (52)']) {
        expect(find.text(rating), findsNothing);
      }
    });

    testWidgets('marketplace_filter_has_no_licence_or_onchain', (tester) async {
      await open(tester, RouteNames.marketplace);
      await tester.tap(find.byTooltip('Bộ lọc'));
      await tester.pumpAndSettle();
      expect(find.text('Khoảng giá'), findsOneWidget);
      expect(find.text('Giấy phép sử dụng'), findsNothing);
      expect(find.text('Chỉ tài sản đã đăng ký on-chain'), findsNothing);
    });
  });

  group('X5 X6 X10 X26 jobs money and fields', () {
    testWidgets('create_job_is_vnd_only', (tester) async {
      await open(tester, RouteNames.jobCreate);
      expect(find.text('Đăng job mới'), findsWidgets);
      expect(find.text('AVAX'), findsNothing);
      expect(find.textContaining('USDT'), findsNothing);
      expect(find.text('Hình thức làm việc'), findsNothing);
      expect(find.text('Remote'), findsNothing);
      expect(
        find.textContaining('Ngân sách dự kiến (VND)', findRichText: true),
        findsOneWidget,
      );
    });

    testWidgets('application_is_vnd_only_without_links', (tester) async {
      await open(tester, RouteNames.jobDetailPath('staking'));
      expect(find.text('Gửi ứng tuyển'), findsWidgets);
      expect(find.text('AVAX'), findsNothing);
      expect(find.textContaining('USDT'), findsNothing);
      expect(find.text('Portfolio / Link sản phẩm (tùy chọn)'), findsNothing);
      expect(find.text('Thêm link hoặc file khác'), findsNothing);
      expect(
        find.textContaining('Mức phí đề xuất (VND)', findRichText: true),
        findsOneWidget,
      );
    });

    testWidgets('job_cards_show_vnd_budgets', (tester) async {
      await open(tester, RouteNames.jobList);
      expect(find.textContaining('US\$'), findsNothing);
      expect(find.textContaining('₫'), findsWidgets);
      expect(find.text('Remote'), findsNothing);
    });
  });

  group('X17 X18 X19 X22 X23 account, login and home', () {
    testWidgets('kyc_offers_backend_document_types', (tester) async {
      await open(tester, RouteNames.profileKyc);
      for (final type in ['CCCD', 'CMND', 'Hộ chiếu']) {
        expect(find.text(type), findsWidgets, reason: type);
      }
      expect(find.text('Giấy phép lái xe'), findsNothing);
      expect(find.text('CMND/CCCD'), findsNothing);
    });

    testWidgets('totp_has_no_role_chips', (tester) async {
      await open(tester, RouteNames.profileTotp);
      expect(find.text('Xác thực 2 lớp (2FA / TOTP)'), findsWidgets);
      expect(find.text('Super Admin'), findsNothing);
      expect(find.text('Moderator'), findsNothing);
    });

    testWidgets('edit_profile_has_no_ai_assist', (tester) async {
      await open(tester, RouteNames.profileEdit);
      expect(find.text('Chỉnh sửa hồ sơ'), findsOneWidget);
      expect(find.text('AI cập nhật thông tin'), findsNothing);
      expect(find.text('Gợi ý từ AI'), findsNothing);
      expect(find.text('Đề xuất kỹ năng từ AI'), findsNothing);
    });

    testWidgets('home_has_no_featured_freelancers', (tester) async {
      await open(tester, RouteNames.home);
      expect(find.text('Tài sản số nổi bật'), findsOneWidget);
      expect(find.text('Freelancer nổi bật'), findsNothing);
    });

    for (final path in [RouteNames.login, RouteNames.loginSocial]) {
      testWidgets('login_offers_google_not_github $path', (tester) async {
        await open(tester, path);
        expect(find.textContaining('Google'), findsWidgets);
        expect(find.textContaining('GitHub'), findsNothing);
      });
    }
  });
}
