import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_colors.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/bottom_nav_bar.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/home_icons.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/home_navigation_header.dart';
import 'package:freelance_digital_mobile/shared/widgets/prova_logo.dart';

Future<GoRouter> _open(
  WidgetTester tester, {
  String path = RouteNames.more,
  Size size = const Size(393, 852),
  double textScale = 1,
  bool reducedMotion = false,
}) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = size;
  tester.view.padding = const FakeViewPadding(top: 44, bottom: 34);
  tester.platformDispatcher.textScaleFactorTestValue = textScale;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final router = createAppRouter(initialLocation: path);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      child: MaterialApp.router(
        theme: AppTheme.light(),
        routerConfig: router,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(disableAnimations: reducedMotion),
          child: child!,
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return router;
}

Finder get _moreScroll => find.byKey(const PageStorageKey('more-scroll'));
Finder get _navigation => find.byKey(const Key('shell-navigation-visibility'));

double _navigationHeight(WidgetTester tester) =>
    tester.getSize(_navigation).height;

Future<void> _scroll(WidgetTester tester, Finder scroll, double dy) async {
  await tester.drag(scroll, Offset(0, dy));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'More swaps its logo for header search on scroll and restores it upwards',
    (tester) async {
      await _open(tester, size: const Size(320, 568), textScale: 1.5);
      expect(find.byType(TextField), findsNothing);
      expect(find.byType(ProvaWordmark), findsOneWidget);
      await _scroll(tester, _moreScroll, -180);
      final input = find.byKey(const Key('more-header-search'));
      expect(input.hitTestable(), findsOneWidget);
      expect(find.byType(ProvaWordmark), findsNothing);
      expect(tester.widget<TextField>(input).focusNode!.hasFocus, isFalse);
      expect(
        tester.getRect(input).bottom,
        lessThanOrEqualTo(tester.getRect(find.byType(ProvaTabAppBar)).bottom),
      );
      for (final label in ['Đơn hàng của tôi', 'Thông báo', 'Menu Trang chủ']) {
        expect(find.byTooltip(label).hitTestable(), findsOneWidget);
      }
      await _scroll(tester, _moreScroll, 80);
      expect(find.byType(TextField), findsNothing);
      expect(find.byType(ProvaWordmark), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'More can close or clear its header search without a scroll gesture',
    (tester) async {
      await _open(tester, size: const Size(320, 568), textScale: 1.5);
      await tester.tap(find.byTooltip('Tìm kiếm'));
      await tester.pumpAndSettle();
      final input = find.byKey(const Key('more-header-search'));
      tester.view.viewInsets = const FakeViewPadding(bottom: 300);
      await tester.enterText(input, 'vi cua toi');
      await tester.pumpAndSettle();
      expect(input.hitTestable(), findsOneWidget);
      expect(find.byKey(const Key('more-wallet')), findsOneWidget);
      expect(find.byKey(const Key('more-marketplace')), findsNothing);
      await tester.tap(find.byTooltip('Xóa tìm kiếm'));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('more-marketplace')), findsOneWidget);
      await tester.tap(find.byTooltip('Đóng tìm kiếm'));
      await tester.pumpAndSettle();
      expect(find.byType(TextField), findsNothing);
      expect(find.byType(ProvaWordmark), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  for (final route in [
    RouteNames.jobs,
    RouteNames.exploreWork,
    RouteNames.exploreAssets,
    RouteNames.profile,
    RouteNames.more,
  ]) {
    testWidgets('$route uses the white header with dark actions', (
      tester,
    ) async {
      await _open(
        tester,
        path: route,
        size: const Size(320, 568),
        textScale: 1.5,
      );
      final header = find.byType(ProvaTabAppBar);
      expect(tester.widget<ProvaTabAppBar>(header).plain, isTrue);
      final logo = tester.widget<ProvaWordmark>(
        find.descendant(of: header, matching: find.byType(ProvaWordmark)),
      );
      expect(logo.proColor, AppColors.textPrimary);
      expect(logo.vaColor, AppColors.textPrimary);
      expect(
        find.descendant(of: header, matching: find.byType(BackdropFilter)),
        findsNothing,
      );
      final search = tester.widget<Icon>(
        find.descendant(of: header, matching: find.byIcon(HomeIcons.search)),
      );
      expect(search.color, AppColors.textPrimary);
      for (final label in [
        'Tìm kiếm',
        'Đơn hàng của tôi',
        'Thông báo',
        'Menu Trang chủ',
      ]) {
        final button = find.byTooltip(label);
        expect(button.hitTestable(), findsOneWidget);
        final size = tester.getSize(button);
        expect(size.width, greaterThanOrEqualTo(44));
        expect(size.height, greaterThanOrEqualTo(44));
      }
      final overlay = tester.widget<AnnotatedRegion<SystemUiOverlayStyle>>(
        find.descendant(
          of: header,
          matching: find.byType(AnnotatedRegion<SystemUiOverlayStyle>),
        ),
      );
      expect(overlay.value.statusBarIconBrightness, Brightness.dark);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('Home keeps its blue backdrop and white glass actions', (
    tester,
  ) async {
    final router = await _open(tester);
    router.go(RouteNames.home);
    await tester.pumpAndSettle();
    expect(find.byType(ProvaTabAppBar), findsNothing);
    final header = find.byType(HomeNavigationHeader);
    expect(tester.widget<HomeNavigationHeader>(header).plain, isFalse);
    final logo = tester.widget<ProvaWordmark>(
      find.descendant(of: header, matching: find.byType(ProvaWordmark)),
    );
    expect(logo.proColor, Colors.white);
    expect(logo.vaColor, Colors.white);
    expect(
      find.descendant(of: header, matching: find.byType(BackdropFilter)),
      findsNWidgets(4),
    );
    expect(
      find.byWidgetPredicate(
        (widget) =>
            widget is Image &&
            widget.image is AssetImage &&
            (widget.image as AssetImage).assetName ==
                'assets/images/home/background.png',
      ),
      findsWidgets,
    );
    expect(tester.takeException(), isNull);
  });

  testWidgets('Account header opens search, orders, notifications and menu', (
    tester,
  ) async {
    final router = await _open(tester, path: RouteNames.profile);
    await tester.tap(find.byTooltip('Tìm kiếm'));
    await tester.pumpAndSettle();
    expect(find.text('Tìm tài sản số'), findsOneWidget);
    router.pop();
    await tester.pumpAndSettle();
    for (final (label, path) in [
      ('Đơn hàng của tôi', RouteNames.orders),
      ('Thông báo', RouteNames.notifications),
    ]) {
      await tester.tap(find.byTooltip(label));
      await tester.pumpAndSettle();
      expect(router.state.uri.path, path);
      router.pop();
      await tester.pumpAndSettle();
    }
    await tester.tap(find.byTooltip('Menu Trang chủ'));
    await tester.pumpAndSettle();
    expect(find.byType(Drawer), findsOneWidget);
    await tester.tap(find.byTooltip('Đóng menu'));
    await tester.pumpAndSettle();
    expect(find.text('Hồ sơ cá nhân'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('More hides navigation downwards and restores it upwards', (
    tester,
  ) async {
    await _open(tester, size: const Size(320, 568), textScale: 1.5);
    final height = _navigationHeight(tester);
    expect(height, greaterThan(44));
    await _scroll(tester, _moreScroll, -180);
    expect(_navigationHeight(tester), 0);
    expect(find.byType(HomeBottomNav).hitTestable(), findsNothing);
    expect(find.semantics.byLabel('Trang chủ'), findsNothing);
    await _scroll(tester, _moreScroll, 90);
    expect(_navigationHeight(tester), height);
    expect(find.byType(HomeBottomNav).hitTestable(), findsOneWidget);
    expect(find.semantics.byLabel('Trang chủ'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'Navigation restores on route changes and ignores other screens',
    (tester) async {
      final router = await _open(tester, size: const Size(320, 568));
      final height = _navigationHeight(tester);
      await _scroll(tester, _moreScroll, -180);
      expect(_navigationHeight(tester), 0);
      router.push(RouteNames.wallet);
      await tester.pumpAndSettle();
      expect(_navigationHeight(tester), height);
      router.pop();
      await tester.pumpAndSettle();
      expect(_navigationHeight(tester), height);
      router.go(RouteNames.profile);
      await tester.pumpAndSettle();
      await _scroll(tester, find.byType(SingleChildScrollView).first, -150);
      expect(_navigationHeight(tester), height);
      router.go(RouteNames.jobs);
      await tester.pumpAndSettle();
      await _scroll(tester, find.byKey(const Key('explore-scroll')), -150);
      expect(_navigationHeight(tester), height);
      await tester.drag(
        find.byKey(const Key('explore-jobs-rail')),
        const Offset(-120, 0),
      );
      await tester.pumpAndSettle();
      expect(_navigationHeight(tester), height);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'More does not hide for programmatic scrolling or a short result',
    (tester) async {
      await _open(tester);
      final height = _navigationHeight(tester);
      await tester.ensureVisible(find.byKey(const Key('more-settings')));
      await tester.pumpAndSettle();
      expect(_navigationHeight(tester), height);
      await tester.tap(find.byTooltip('Tìm kiếm'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'AI Matching');
      await tester.pumpAndSettle();
      await _scroll(tester, _moreScroll, -150);
      expect(_navigationHeight(tester), height);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'More restores navigation when filtering leaves no scroll extent',
    (tester) async {
      await _open(tester);
      await _scroll(tester, _moreScroll, -140);
      expect(_navigationHeight(tester), 0);
      await tester.enterText(find.byType(TextField), 'khong-co-ket-qua');
      await tester.pumpAndSettle();
      expect(_navigationHeight(tester), greaterThan(44));
      expect(find.text('Không tìm thấy chức năng'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'More respects reduced motion when hiding and revealing navigation',
    (tester) async {
      await _open(tester, reducedMotion: true, size: const Size(320, 568));
      final animation = tester.widget<AnimatedAlign>(_navigation);
      expect(animation.duration, Duration.zero);
      await _scroll(tester, _moreScroll, -150);
      expect(_navigationHeight(tester), 0);
      await _scroll(tester, _moreScroll, 80);
      expect(_navigationHeight(tester), greaterThan(44));
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'More keeps its last action above the gesture area when navigation is hidden',
    (tester) async {
      final router = await _open(
        tester,
        size: const Size(320, 568),
        textScale: 1.5,
      );
      await _scroll(tester, _moreScroll, -10000);
      expect(_navigationHeight(tester), 0);
      final wallet = find.byKey(const Key('more-wallet'));
      expect(wallet.hitTestable(), findsOneWidget);
      expect(tester.getRect(wallet).bottom, lessThanOrEqualTo(568 - 34));
      await tester.tap(wallet);
      await tester.pumpAndSettle();
      expect(router.state.uri.path, RouteNames.wallet);
      expect(_navigationHeight(tester), greaterThan(44));
      expect(tester.takeException(), isNull);
    },
  );
}
