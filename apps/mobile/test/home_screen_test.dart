import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_colors.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_typography.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/bottom_nav_bar.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/hero_card.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/feature_shortcuts.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/home_icons.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/home_app_bar.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/project_card.dart';
import 'package:freelance_digital_mobile/shared/widgets/prova_logo.dart';

GoRouter _router() => createAppRouter(initialLocation: RouteNames.home);

Future<void> _pumpHome(
  WidgetTester tester,
  GoRouter router, {
  Size size = const Size(354, 817),
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('Home uses readable product rows and preserves its brand', (
    tester,
  ) async {
    await _pumpHome(tester, _router(), size: const Size(393, 852));
    final cards = find.byType(ProjectCard);
    final first = tester.getRect(cards.first);
    final second = tester.getRect(cards.at(1));
    expect(second.top, greaterThanOrEqualTo(first.bottom));
    expect(second.left, first.left);
    expect(first.width, greaterThan(350));

    final wordmark = tester.widget<ProvaWordmark>(find.byType(ProvaWordmark));
    expect(wordmark.proColor, Colors.white);
    expect(wordmark.vaColor, Colors.white);
    expect(find.byType(ProvaLogoMark), findsOneWidget);
    expect(
      find.byWidgetPredicate(
        (widget) =>
            widget is Image &&
            widget.image is AssetImage &&
            (widget.image as AssetImage).assetName ==
                'assets/images/home/background.png',
      ),
      findsOneWidget,
    );

    for (final label in [
      'Khám phá ngay',
      'Thuê Freelancer',
      'Mua tài sản số',
    ]) {
      final action = find
          .ancestor(
            of: find.text(label),
            matching: find.byWidgetPredicate(
              (widget) => widget is FilledButton || widget is InkWell,
            ),
          )
          .first;
      expect(
        find.descendant(
          of: action,
          matching: find.byIcon(HomeIcons.arrowRight),
        ),
        findsNothing,
      );
    }
    final hero = find.byType(HeroCard);
    expect(
      find.descendant(
        of: hero,
        matching: find.text('Marketplace tài sản số & Freelance'),
      ),
      findsOneWidget,
    );
    expect(
      find.descendant(of: hero, matching: find.byIcon(HomeIcons.circleCheck)),
      findsOneWidget,
    );
    expect(
      find.descendant(
        of: find.byType(FeatureShortcuts),
        matching: find.text('AI\nMatching'),
      ),
      findsOneWidget,
    );
    expect(
      tester.getSize(find.widgetWithText(FilledButton, 'Khám phá ngay')).height,
      greaterThanOrEqualTo(44),
    );

    await tester.ensureVisible(cards.first);
    await tester.pumpAndSettle();
    final favourite = find.descendant(
      of: cards.first,
      matching: find.byTooltip('Yêu thích'),
    );
    expect(tester.getSize(favourite).shortestSide, greaterThanOrEqualTo(44));
    expect(tester.takeException(), isNull);
  });

  testWidgets('Home renders the new reference with the supplied background', (
    tester,
  ) async {
    await _pumpHome(tester, _router());
    expect(find.byType(TextField), findsNothing);
    expect(
      find.byWidgetPredicate((widget) {
        return widget is Image &&
            widget.image is AssetImage &&
            (widget.image as AssetImage).assetName ==
                'assets/images/home/background.png';
      }),
      findsOneWidget,
    );
    expect(
      find.text('AI Matching\nSmart Escrow\nNFT Ownership'),
      findsOneWidget,
    );
    final shortcuts = find.byType(FeatureShortcuts);
    expect(
      find.descendant(of: shortcuts, matching: find.byType(InkWell)),
      findsNWidgets(4),
    );
    final shortcutIcons = tester.widgetList<Icon>(
      find.descendant(of: shortcuts, matching: find.byType(Icon)),
    );
    expect(shortcutIcons.map((icon) => icon.icon), [
      HomeIcons.brainCircuit,
      const IconData(0xe322, fontFamily: 'LucideHome'),
      HomeIcons.layers,
      HomeIcons.scale,
    ]);
    expect(
      shortcutIcons.map((icon) => icon.color),
      everyElement(AppColors.primary),
    );
    final smartContract = find.descendant(
      of: shortcuts,
      matching: find.text('Smart Contract'),
    );
    expect(
      tester.widget<Text>(smartContract).style!.fontFamily,
      AppTypography.sans,
    );
    expect(
      find.descendant(
        of: shortcuts,
        matching: find.textContaining('Portfolio'),
      ),
      findsNothing,
    );
    expect(find.text('Thuê Freelancer'), findsOneWidget);
    expect(find.text('Mua tài sản số'), findsOneWidget);
    for (final label in ['Thuê Freelancer', 'Mua tài sản số']) {
      expect(
        tester.getRect(find.text(label)).bottom,
        lessThan(tester.getRect(shortcuts).top),
      );
    }
    expect(find.text('Tài sản số nổi bật'), findsOneWidget);
    expect(find.byType(ProjectCard), findsNWidgets(3));
    expect(find.text('890.000đ'), findsOneWidget);
    expect(find.text('4.7 (86)'), findsOneWidget);
    expect(find.text('On-chain'), findsNWidgets(2));
    expect(find.text('Freelancer nổi bật'), findsOneWidget);
    expect(find.text('Ngọc Anh'), findsOneWidget);
    final nav = tester.widget<HomeBottomNav>(find.byType(HomeBottomNav));
    expect(nav.unreadMessages, 3);
    for (final label in [
      'Trang chủ',
      'Khám phá',
      'Tin nhắn',
      'Tài khoản',
      'Thêm',
    ]) {
      expect(find.text(label), findsOneWidget);
    }
    expect(tester.takeException(), isNull);
  });

  testWidgets('Home header centers its white icons on matching glass tiles', (
    tester,
  ) async {
    await _pumpHome(tester, _router(), size: const Size(320, 568));
    final centers = <Offset>[];
    for (final (label, icon) in [
      ('Tìm kiếm', HomeIcons.search),
      ('Đơn hàng của tôi', HomeIcons.shoppingCart),
      ('Thông báo', HomeIcons.bell),
      ('Menu Trang chủ', HomeIcons.menu),
    ]) {
      final button = find.byTooltip(label);
      final glyph = find.descendant(of: button, matching: find.byIcon(icon));
      final glass = find.descendant(
        of: button,
        matching: find.byType(BackdropFilter),
      );
      final center = tester.getCenter(glyph);
      centers.add(center);
      expect(tester.widget<Icon>(glyph).color, AppColors.textOnDark);
      expect(center, tester.getCenter(glass));
      expect(center, tester.getCenter(button));
      expect(tester.getSize(glyph), const Size.square(22));
      expect(tester.getSize(glass), const Size.square(44));
      expect(tester.getSize(button), const Size.square(44));
    }
    expect(centers.map((center) => center.dy).toSet(), hasLength(1));
    for (var i = 1; i < centers.length; i++) {
      expect(centers[i].dx - centers[i - 1].dx, 52);
    }
    expect(tester.takeException(), isNull);
  });

  testWidgets('Home menu slides in from the right and closes on navigation', (
    tester,
  ) async {
    final router = _router();
    await _pumpHome(tester, router);
    final trigger = find.byTooltip('Menu Trang chủ');
    final drawer = find.byType(Drawer);

    await tester.tap(trigger);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 80));
    final sliding = tester.getRect(drawer);
    await tester.pumpAndSettle();
    final open = tester.getRect(drawer);
    expect(sliding.left, greaterThan(open.left));
    expect(open.right, tester.view.physicalSize.width);
    expect(open.width, closeTo(tester.view.physicalSize.width * 0.85, 0.01));
    expect(open.bottom, tester.getRect(find.byType(HomeBottomNav)).bottom);

    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.byType(Drawer), findsNothing);
    expect(router.state.uri.path, RouteNames.home);

    await tester.tap(trigger);
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Đóng menu'));
    await tester.pumpAndSettle();
    expect(find.byType(Drawer), findsNothing);

    await tester.tap(trigger);
    await tester.pumpAndSettle();
    await tester.tap(
      find.descendant(of: drawer, matching: find.text('Marketplace')),
    );
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.marketplace);
    router.pop();
    await tester.pumpAndSettle();
    expect(find.byType(Drawer), findsNothing);
    expect(router.state.uri.path, RouteNames.home);

    tester.view.physicalSize = const Size(440, 817);
    await tester.pumpAndSettle();
    await tester.tap(trigger);
    await tester.pumpAndSettle();
    expect(tester.getSize(drawer).width, 360);
  });

  testWidgets('Home, Explore and Wallet keep working shared header actions', (
    tester,
  ) async {
    final router = _router();
    await _pumpHome(tester, router);
    final initialSearchX = tester.getCenter(find.byTooltip('Tìm kiếm')).dx;

    for (final route in [RouteNames.jobs, RouteNames.wallet, RouteNames.home]) {
      router.go(route);
      await tester.pumpAndSettle();
      expect(router.state.uri.path, route);
      expect(find.byType(HomeAppBar), findsOneWidget);
      expect(find.byType(ProvaWordmark), findsOneWidget);
      final plain = route == RouteNames.jobs;
      expect(tester.widget<HomeAppBar>(find.byType(HomeAppBar)).plain, plain);
      if (!plain) {
        expect(tester.getCenter(find.byTooltip('Tìm kiếm')).dx, initialSearchX);
      }
      for (final (tooltip, icon) in [
        ('Tìm kiếm', HomeIcons.search),
        ('Đơn hàng của tôi', HomeIcons.shoppingCart),
        ('Thông báo', HomeIcons.bell),
        ('Menu Trang chủ', HomeIcons.menu),
      ]) {
        final button = find.byTooltip(tooltip);
        final glyph = find.descendant(of: button, matching: find.byIcon(icon));
        expect(tester.getSize(button), const Size.square(44));
        expect(tester.getCenter(button), tester.getCenter(glyph));
        expect(
          tester.widget<Icon>(glyph).color,
          plain ? AppColors.textPrimary : AppColors.textOnDark,
        );
      }

      await tester.tap(find.byTooltip('Menu Trang chủ'));
      await tester.pumpAndSettle();
      expect(find.byType(Drawer), findsOneWidget);
      expect(tester.getRect(find.byType(Drawer)).right, 354);
      await tester.tap(find.byTooltip('Đóng menu'));
      await tester.pumpAndSettle();

      for (final (tooltip, destination) in [
        ('Đơn hàng của tôi', RouteNames.orders),
        ('Thông báo', RouteNames.notifications),
      ]) {
        await tester.tap(find.byTooltip(tooltip));
        await tester.pumpAndSettle();
        expect(router.state.uri.path, destination);
        router.pop();
        await tester.pumpAndSettle();
        expect(router.state.uri.path, route);
      }

      await tester.tap(find.byTooltip('Tìm kiếm'));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.descendant(
          of: find.byType(BottomSheet),
          matching: find.byType(TextField),
        ),
        'workflow',
      );
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pumpAndSettle();
      expect(
        router.state.uri.toString(),
        RouteNames.marketplacePath(query: 'workflow'),
      );
      router.pop();
      await tester.pumpAndSettle();
      expect(router.state.uri.path, route);
      expect(tester.takeException(), isNull);
    }
  });

  for (final route in [RouteNames.jobs, RouteNames.walletHistory]) {
    testWidgets('Shared header fits $route on a narrow phone with large text', (
      tester,
    ) async {
      final router = createAppRouter(initialLocation: route);
      tester.platformDispatcher.textScaleFactorTestValue = 1.5;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await _pumpHome(tester, router, size: const Size(320, 568));
      final header = tester.getRect(find.byType(HomeAppBar));
      for (final label in [
        'Tìm kiếm',
        'Đơn hàng của tôi',
        'Thông báo',
        'Menu Trang chủ',
      ]) {
        final button = tester.getRect(find.byTooltip(label));
        expect(button.size, const Size.square(44));
        expect(header.contains(button.center), isTrue);
        expect(button.right, lessThanOrEqualTo(320));
      }
      await tester.tap(find.byTooltip('Menu Trang chủ'));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Đóng menu'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('Home categories open Marketplace and assets open their detail', (
    tester,
  ) async {
    final router = _router();
    await _pumpHome(tester, router);
    await tester.tap(find.byTooltip('Tìm kiếm'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Template'));
    await tester.pumpAndSettle();
    expect(
      router.state.uri.toString(),
      RouteNames.marketplacePath(type: 'template_web'),
    );
    router.pop();
    await tester.pumpAndSettle();

    final card = find.byType(ProjectCard).first;
    await tester.ensureVisible(card);
    await tester.pumpAndSettle();
    await tester.tap(
      find.descendant(of: card, matching: find.byTooltip('Yêu thích')),
    );
    await tester.pumpAndSettle();
    expect(find.byTooltip('Bỏ yêu thích'), findsOneWidget);
    expect(router.state.uri.path, RouteNames.home);
    for (final (index, id, title, seller, price, onchain) in [
      (
        0,
        'a2',
        'Dashboard Admin Template (React + Tailwind)',
        'Pixel Hub',
        '890.000đ',
        true,
      ),
      (
        1,
        'a4',
        'Landing page SaaS (Next.js 14)',
        'Linh Đào',
        '450.000đ',
        false,
      ),
      (
        2,
        'a3',
        'Ứng dụng quản lý dự án (Flutter)',
        'Minh Trần',
        '1.290.000đ',
        true,
      ),
    ]) {
      final featured = find.byType(ProjectCard).at(index);
      await tester.ensureVisible(featured);
      await tester.tap(featured);
      await tester.pumpAndSettle();
      expect(router.state.uri.path, RouteNames.projectDetailPath(id));
      expect(find.text(title), findsOneWidget);
      expect(find.text(seller), findsOneWidget);
      expect(find.text(price), findsOneWidget);
      expect(
        find.text('Đã đăng ký trên blockchain'),
        onchain ? findsOneWidget : findsNothing,
      );
      expect(find.text('1 / 6'), findsNothing);
      await tester.tap(find.byTooltip('Quay lại'));
      await tester.pumpAndSettle();
      expect(router.state.uri.path, RouteNames.home);
    }
    expect(tester.takeException(), isNull);
  });

  testWidgets('Submitting the Home search opens the Marketplace on it', (
    tester,
  ) async {
    final router = _router();
    await _pumpHome(tester, router);
    await tester.tap(find.byTooltip('Tìm kiếm'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'dashboard');
    await tester.testTextInput.receiveAction(TextInputAction.search);
    await tester.pumpAndSettle();
    expect(
      router.state.uri.toString(),
      RouteNames.marketplacePath(query: 'dashboard'),
    );
    expect(
      find.text('Dashboard Admin Template (React + Tailwind)'),
      findsOneWidget,
    );
  });

  testWidgets('Home carousel and header open their existing destinations', (
    tester,
  ) async {
    final router = _router();
    await _pumpHome(tester, router);
    await tester.tap(find.text('Khám phá ngay'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.marketplace);
    router.pop();
    await tester.pumpAndSettle();

    await tester.drag(find.byType(PageView), const Offset(-300, 0));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Xem AI Matching'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.jobMatching);
    router.pop();
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('Đơn hàng của tôi'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.orders);
    router.pop();
    await tester.pumpAndSettle();

    await tester.tap(find.text('Thuê Freelancer'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.jobCreate);
  });

  testWidgets('Bottom nav switches tabs and keeps each tab state', (
    tester,
  ) async {
    final router = _router();
    await _pumpHome(tester, router);
    HomeBottomNav nav() => tester.widget(find.byType(HomeBottomNav));

    await tester.tap(find.byTooltip('Tìm kiếm'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'dashboard');
    router.pop();
    await tester.pumpAndSettle();

    await tester.tap(find.text('Khám phá'));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('explore-work')), findsOneWidget);
    expect(find.byTooltip('Quay lại'), findsNothing);
    expect(nav().currentIndex, 1);

    await tester.tap(find.text('Tin nhắn'));
    await tester.pumpAndSettle();
    expect(find.text('Hộp thư'), findsOneWidget);
    expect(nav().currentIndex, 2);

    await tester.tap(find.text('Tài khoản'));
    await tester.pumpAndSettle();
    expect(find.text('Hồ sơ cá nhân'), findsOneWidget);
    expect(nav().currentIndex, 3);

    await tester.tap(find.text('Trang chủ'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Tìm kiếm'));
    await tester.pumpAndSettle();
    expect(
      tester.widget<TextField>(find.byType(TextField)).controller!.text,
      'dashboard',
    );
    expect(tester.takeException(), isNull);
  });

  testWidgets('Explore opens the posting sheet and its entry navigates', (
    tester,
  ) async {
    await _pumpHome(tester, _router());
    await tester.tap(find.text('Khám phá'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('explore-all-jobs')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Đăng và quản lý job'));
    await tester.pumpAndSettle();
    expect(find.text('AI gợi ý giá'), findsOneWidget);
    expect(find.text('Job đã đăng'), findsOneWidget);
    await tester.tap(
      find.descendant(
        of: find.byType(BottomSheet),
        matching: find.text('Đăng job mới'),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('job-title')), findsOneWidget);
    expect(find.byType(HomeBottomNav), findsNothing);
    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();
    expect(find.text('Danh sách Job'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Explore tab links to recommendations and AI matching', (
    tester,
  ) async {
    final router = createAppRouter(initialLocation: RouteNames.jobs);
    await _pumpHome(tester, router);
    await tester.tap(find.byKey(const Key('explore-all-jobs')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Job gợi ý'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.jobRecommendations);
    router.pop();
    await tester.pumpAndSettle();
    await tester.tap(find.text('AI Matching'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.jobMatching);
    expect(tester.takeException(), isNull);
  });

  for (final size in [const Size(320, 568), const Size(393, 852)]) {
    testWidgets('Home scrolls without overflow at $size with large text', (
      tester,
    ) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final router = _router();
      addTearDown(router.dispose);
      await tester.pumpWidget(
        MaterialApp.router(
          theme: AppTheme.light(),
          routerConfig: router,
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(
              textScaler: const TextScaler.linear(1.5),
              padding: const EdgeInsets.only(top: 44, bottom: 34),
            ),
            child: child!,
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byType(ProjectCard).first);
      await tester.pumpAndSettle();
      expect(
        tester.getRect(find.byType(HomeBottomNav)).bottom,
        lessThanOrEqualTo(size.height),
      );
      expect(tester.takeException(), isNull);
    });
  }

  // Small phone, reference phone, large phone, phone landscape, tablet.
  for (final size in const [
    Size(320, 568),
    Size(393, 852),
    Size(430, 932),
    Size(852, 393),
    Size(800, 1280),
  ]) {
    testWidgets('Home fits $size without overflow', (tester) async {
      await _pumpHome(tester, _router(), size: size);
      expect(tester.takeException(), isNull);

      // Content column is capped on wide screens and centred.
      final hero = tester.getRect(find.byType(HeroCard));
      expect(hero.width, lessThanOrEqualTo(840));
      expect(hero.center.dx, closeTo(size.width / 2, 0.5));

      // The bottom nav no longer grows with the screen width.
      final navIcon = tester.getSize(
        find
            .descendant(
              of: find.byType(HomeBottomNav),
              matching: find.byType(Icon),
            )
            .first,
      );
      expect(navIcon.width, lessThanOrEqualTo(24 * 1.15 + 0.01));

      // Hero artwork keeps its near-square shape.
      final art = tester.getSize(
        find.descendant(
          of: find.byType(HeroCard),
          matching: find.byType(ShaderMask),
        ),
      );
      expect(art.width / art.height, lessThanOrEqualTo(1.1 + 0.01));

      await tester.ensureVisible(find.byType(ProjectCard).last);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  }
}
