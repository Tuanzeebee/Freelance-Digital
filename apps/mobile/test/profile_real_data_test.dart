import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/app_config.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/core/providers/core_providers.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/profile/presentation/widgets/profile_ui.dart';
import 'package:freelance_digital_mobile/features/profile/providers/profile_providers.dart';

import 'support/profile_fakes.dart';

const configured = AppConfig(
  apiOrigin: 'https://gateway.example',
  privyAppId: '',
  privyClientId: '',
  reownProjectId: '',
);

Future<FakeProfileRepository> openProfile(
  WidgetTester tester, {
  FakeProfileRepository? repo,
  bool backend = true,
}) async {
  tester.view.physicalSize = const Size(393, 852);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final fake = repo ?? FakeProfileRepository();
  final router = createAppRouter(initialLocation: RouteNames.profile);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        profileRepositoryProvider.overrideWithValue(fake),
        if (backend) appConfigProvider.overrideWithValue(configured),
      ],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return fake;
}

Future<void> tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('header_shows_real_identity', (tester) async {
    await openProfile(tester);
    expect(find.text('Trọng Vỹ'), findsOneWidget);
    expect(find.text('Flutter developer'), findsOneWidget);
    expect(find.text('Đà Nẵng'), findsOneWidget);
    expect(find.text('Xây ứng dụng di động.'), findsOneWidget);
    expect(find.text('Flutter'), findsOneWidget);
    expect(find.bySemanticsLabel('Đã xác minh'), findsOneWidget);
  });

  testWidgets('stats_come_from_overview', (tester) async {
    await openProfile(tester);
    for (final (value, label) in [
      ('4.8', 'Đánh giá (5)'),
      ('7', 'Dự án hoàn thành'),
      ('3', 'NFT sở hữu'),
      ('2', 'Ví đã liên kết'),
      ('12.500.000đ', 'Thu nhập'),
      ('88', 'Điểm uy tín'),
    ]) {
      expect(
        find.descendant(
          of: find.byType(ProfileStats),
          matching: find.text(value),
        ),
        findsOneWidget,
        reason: label,
      );
      expect(find.text(label), findsOneWidget);
    }
  });

  testWidgets('no_rate_or_availability_box', (tester) async {
    await openProfile(tester);
    expect(find.text('Mức giá dịch vụ'), findsNothing);
    expect(find.text('Sẵn sàng hợp tác'), findsNothing);
    expect(find.textContaining('Đang nhận việc'), findsNothing);
  });

  testWidgets('assets_tab_lists_listed_and_sold', (tester) async {
    final fake = await openProfile(tester);
    await tap(tester, find.text('Tài sản'));
    expect(find.text('Template Đang Bán'), findsOneWidget);
    expect(find.text('Template Đã Bán'), findsOneWidget);
    expect(find.text('NFT Một'), findsNothing);
    expect(fake.calls, contains('portfolio:vy:'));
  });

  testWidgets('reviews_tab_lists_received_reviews', (tester) async {
    await openProfile(tester);
    await tap(tester, find.text('Đánh giá'));
    expect(find.text('Làm rất tốt'), findsOneWidget);
    expect(find.text('An'), findsOneWidget);
  });

  testWidgets('activity_tab_pages_with_cursor', (tester) async {
    final fake = await openProfile(tester);
    await tap(tester, find.text('Hoạt động'));
    expect(find.text('Hoạt động 1'), findsOneWidget);
    expect(find.text('Hoạt động 3'), findsNothing);
    await tap(tester, find.text('Xem thêm'));
    expect(find.text('Hoạt động 3'), findsOneWidget);
    expect(fake.calls, contains('overview:c2'));
  });

  testWidgets('onchain_tab_shows_wallets_and_nfts', (tester) async {
    await openProfile(tester);
    await tap(tester, find.text('On-chain'));
    expect(find.text('Bằng chứng on-chain'), findsOneWidget);
    expect(find.text('Giao dịch'), findsNothing);
    expect(find.text('Tham gia'), findsNothing);
  });

  testWidgets('demo_public_profile_row_hidden_when_configured', (tester) async {
    await openProfile(tester);
    expect(find.text('Hồ sơ công khai mẫu (Linh Đào)'), findsNothing);
  });

  testWidgets('demo_keeps_public_profile_row', (tester) async {
    await openProfile(tester, backend: false);
    expect(find.text('Hồ sơ công khai mẫu (Linh Đào)'), findsOneWidget);
  });

  testWidgets('profile_load_error_offers_retry', (tester) async {
    final fake = FakeProfileRepository()..meError = ApiException.network;
    await openProfile(tester, repo: fake);
    expect(find.text(ApiException.network.message), findsOneWidget);
    fake.meError = null;
    await tap(tester, find.text('Thử lại'));
    expect(find.text('Trọng Vỹ'), findsOneWidget);
  });
}
