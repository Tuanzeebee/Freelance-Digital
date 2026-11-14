import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/config/theme/explore_background_theme.dart';
import 'package:freelance_digital_mobile/features/explore/presentation/widgets/explore_page.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/bottom_nav_bar.dart';

Future<GoRouter> _open(
  WidgetTester tester, {
  String route = RouteNames.jobs,
  Size size = const Size(393, 852),
  double textScale = 1,
  ThemeData? theme,
}) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = size;
  tester.view.padding = const FakeViewPadding(top: 44, bottom: 34);
  tester.platformDispatcher.textScaleFactorTestValue = textScale;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final router = createAppRouter(initialLocation: route);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      child: MaterialApp.router(
        theme: theme ?? AppTheme.light(),
        routerConfig: router,
      ),
    ),
  );
  await tester.pumpAndSettle();
  return router;
}

Future<void> _tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'A theme extension recolors all three backgrounds without tinting cards',
    (tester) async {
      const mint = ExploreBackgroundTheme(
        canvas: Color(0xFFF5FAF8),
        top: Color(0xFFE8F5EE),
        bottom: Color(0xFFEEF8F6),
        ribbon: Color(0xFFBFE2D2),
      );
      final router = await _open(
        tester,
        theme: AppTheme.light().copyWith(extensions: [mint]),
      );
      for (final route in [
        RouteNames.jobs,
        '/jobs/workspace',
        '/jobs/assets',
      ]) {
        router.go(route);
        await tester.pumpAndSettle();
        final decoration = tester.widget<DecoratedBox>(
          find
              .descendant(
                of: find.byType(ExploreBackground),
                matching: find.byType(DecoratedBox),
              )
              .first,
        );
        final gradient =
            (decoration.decoration as BoxDecoration).gradient!
                as LinearGradient;
        expect(gradient.colors, [mint.top, mint.canvas, mint.bottom]);
        final surface = tester.widget<Material>(
          find
              .descendant(
                of: find.byType(ExploreSurface).first,
                matching: find.byType(Material),
              )
              .first,
        );
        expect(surface.color, Colors.white);
      }
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('Explore presents both portals and horizontal VND inventories', (
    tester,
  ) async {
    await _open(tester);
    expect(find.byKey(const Key('explore-work')), findsOneWidget);
    expect(find.byKey(const Key('explore-assets')), findsOneWidget);
    expect(find.byKey(const Key('explore-job-0')), findsOneWidget);
    expect(find.byKey(const Key('explore-job-2')), findsOneWidget);
    expect(find.byKey(const Key('explore-asset-a1')), findsOneWidget);
    expect(find.byKey(const Key('explore-asset-a5')), findsOneWidget);
    expect(find.text('50–120 triệu ₫'), findsOneWidget);
    expect(find.text('1.490.000đ'), findsOneWidget);
    for (final label in [
      'Tìm kiếm',
      'Đơn hàng của tôi',
      'Thông báo',
      'Menu Trang chủ',
    ]) {
      expect(find.byTooltip(label), findsOneWidget);
    }
    final jobs = find.byKey(const Key('explore-jobs-rail'));
    await tester.drag(jobs, const Offset(-550, 0));
    await tester.pumpAndSettle();
    expect(
      find.byKey(const Key('explore-job-2')).hitTestable(),
      findsOneWidget,
    );
    expect(tester.takeException(), isNull);
  });

  testWidgets('Work hub preserves Explore tab and opens the four job actions', (
    tester,
  ) async {
    final router = await _open(tester);
    await _tap(tester, find.byKey(const Key('explore-work')));
    expect(router.state.uri.path, '/jobs/workspace');
    expect(find.byType(HomeBottomNav), findsOneWidget);
    expect(
      tester.widget<HomeBottomNav>(find.byType(HomeBottomNav)).currentIndex,
      1,
    );
    for (final label in [
      'Đăng công việc',
      'Công việc gợi ý',
      'Xem hợp đồng',
      'Job đã ứng tuyển',
    ]) {
      expect(find.text(label), findsOneWidget);
    }
    for (final (key, route) in [
      ('explore-post-job', RouteNames.jobCreate),
      ('explore-recommendations', RouteNames.jobRecommendations),
      ('explore-applications', RouteNames.jobApplications),
    ]) {
      await _tap(tester, find.byKey(Key(key)));
      expect(router.state.uri.path, route);
      router.pop();
      await tester.pumpAndSettle();
    }
    await _tap(tester, find.byKey(const Key('explore-contracts')));
    // The real contract list (demo data here), not a placeholder.
    expect(find.text('Tôi là client'), findsOneWidget);
    await _tap(tester, find.byTooltip('Quay lại'));
    expect(router.state.uri.path, '/jobs/workspace');
    await _tap(tester, find.byTooltip('Về Khám phá'));
    expect(router.state.uri.path, RouteNames.jobs);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Asset hub routes each entry and explains license choices', (
    tester,
  ) async {
    final router = await _open(tester);
    await _tap(tester, find.byKey(const Key('explore-assets')));
    expect(router.state.uri.path, '/jobs/assets');
    expect(find.byType(HomeBottomNav), findsOneWidget);
    for (final (key, route) in [
      ('explore-marketplace', RouteNames.marketplace),
      ('explore-orders', RouteNames.orders),
      ('explore-nft', RouteNames.nftOwnership),
      ('explore-portfolio', RouteNames.portfolio),
    ]) {
      await _tap(tester, find.byKey(Key(key)));
      expect(router.state.uri.path, route);
      router.pop();
      await tester.pumpAndSettle();
    }
    await _tap(tester, find.text('Giấy phép sử dụng'));
    expect(find.text('Cá nhân'), findsOneWidget);
    expect(find.text('Thương mại'), findsOneWidget);
    expect(find.text('Mở rộng'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Cards preserve selected job and asset when opening detail', (
    tester,
  ) async {
    final router = await _open(tester);
    await _tap(tester, find.byKey(const Key('explore-job-0')));
    expect(router.state.uri.path, RouteNames.jobDetailPath('staking'));
    expect(find.text('Xây dựng dApp staking trên Ethereum'), findsWidgets);
    router.pop();
    await tester.pumpAndSettle();
    await _tap(tester, find.byKey(const Key('explore-asset-a1')));
    expect(router.state.uri.path, RouteNames.projectDetailPath('a1'));
    expect(find.text('DevStudio'), findsWidgets);
    expect(tester.takeException(), isNull);
  });

  testWidgets('All jobs stays searchable and re-tapping Explore returns home', (
    tester,
  ) async {
    final router = await _open(tester);
    await _tap(tester, find.byKey(const Key('explore-all-jobs')));
    expect(router.state.uri.path, '/jobs/list');
    await tester.enterText(find.byKey(const Key('job-search')), 'NFT');
    await tester.pump(const Duration(milliseconds: 500));
    await tester.pumpAndSettle();
    expect(
      find.text('NFT Marketplace (Frontend + Smart Contract)'),
      findsOneWidget,
    );
    expect(find.text('Web3 Mobile App'), findsNothing);
    await tester.tap(find.text('Khám phá'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.jobs);
    expect(find.byKey(const Key('explore-work')), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  for (final route in [RouteNames.jobs, '/jobs/workspace', '/jobs/assets']) {
    for (final (size, scale) in [
      (const Size(320, 568), 1.5),
      (const Size(768, 1024), 1.0),
    ]) {
      testWidgets('$route scrolls at $size text $scale without overflow', (
        tester,
      ) async {
        await _open(tester, route: route, size: size, textScale: scale);
        await tester.drag(
          find.byKey(const Key('explore-scroll')),
          const Offset(0, -650),
        );
        await tester.pumpAndSettle();
        expect(find.byType(HomeBottomNav), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }
  }
}
