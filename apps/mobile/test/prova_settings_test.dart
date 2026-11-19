import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/account_settings/presentation/prova_settings.dart';
import 'package:freelance_digital_mobile/features/account_settings/presentation/widgets/prova_settings_widgets.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/home_icons.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/prova_side_right_menu.dart';

Future<GoRouter> _openApp(
  WidgetTester tester, {
  String path = RouteNames.home,
  Size size = const Size(393, 852),
  double textScale = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.view.padding = const FakeViewPadding(top: 44, bottom: 34);
  tester.platformDispatcher.textScaleFactorTestValue = textScale;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final router = createAppRouter(initialLocation: path);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return router;
}

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'Lucide outlines are centered within the menu and settings tiles',
    (tester) async {
      await tester.runAsync(() async {
        final font = FontLoader('LucideHome')
          ..addFont(rootBundle.load('assets/fonts/LucideHome.ttf'));
        await font.load();
      });
      const glyphs = [
        HomeIcons.user,
        HomeIcons.monitorSmartphone,
        HomeIcons.briefcase,
      ];
      final capture = GlobalKey();
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light(),
          home: Scaffold(
            body: RepaintBoundary(
              key: capture,
              child: SizedBox(
                width: 220,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    for (final glyph in glyphs)
                      ProvaSettingsRow(
                        icon: glyph,
                        title: 'Icon',
                        showChevron: false,
                      ),
                  ],
                ),
              ),
            ),
          ),
        ),
      );

      final boundary =
          capture.currentContext!.findRenderObject()! as RenderRepaintBoundary;
      const scale = 4;
      final tiles = [
        for (final glyph in glyphs)
          tester
              .getRect(
                find.ancestor(
                  of: find.byIcon(glyph),
                  matching: find.byWidgetPredicate(
                    (widget) =>
                        widget is SizedBox &&
                        widget.width == 36 &&
                        widget.height == 36,
                  ),
                ),
              )
              .shift(-boundary.localToGlobal(Offset.zero)),
      ];
      await tester.runAsync(() async {
        final image = await boundary.toImage(pixelRatio: scale.toDouble());
        try {
          final pixels = (await image.toByteData(
            format: ui.ImageByteFormat.rawRgba,
          ))!;
          for (final tile in tiles) {
            var left = image.width;
            var top = image.height;
            var right = 0;
            var bottom = 0;
            for (
              var y = (tile.top * scale).round();
              y < tile.bottom * scale;
              y++
            ) {
              for (
                var x = (tile.left * scale).round();
                x < tile.right * scale;
                x++
              ) {
                final byte = (y * image.width + x) * 4;
                if (pixels.getUint8(byte) > 75 ||
                    pixels.getUint8(byte + 1) > 145 ||
                    pixels.getUint8(byte + 2) < 210) {
                  continue;
                }
                left = math.min(left, x);
                top = math.min(top, y);
                right = math.max(right, x);
                bottom = math.max(bottom, y);
              }
            }
            expect(right, greaterThan(left));
            expect(bottom, greaterThan(top));
            expect(
              (left + right + 1) / (2 * scale),
              closeTo(tile.center.dx, 0.55),
            );
            expect(
              (top + bottom + 1) / (2 * scale),
              closeTo(tile.center.dy, 0.55),
            );
          }
        } finally {
          image.dispose();
        }
      });
    },
  );

  testWidgets(
    'Drawer links to settings, profile and the shared language sheet',
    (tester) async {
      final router = await _openApp(tester);
      final menu = find.byTooltip('Menu Trang chủ');
      await _tap(tester, menu);
      expect(find.text('Tài khoản Prova'), findsOneWidget);
      expect(find.text('KHÔNG GIAN LÀM VIỆC'), findsOneWidget);
      expect(find.byIcon(HomeIcons.settings), findsOneWidget);
      await _tap(tester, find.text('Ngôn ngữ'));
      expect(
        find.descendant(
          of: find.byType(BottomSheet),
          matching: find.byIcon(HomeIcons.circleCheck),
        ),
        findsOneWidget,
      );
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.byType(ProvaSideRightMenu), findsOneWidget);
      await _tap(tester, find.text('Cài đặt'));
      expect(router.state.uri.path, RouteNames.settings);
      expect(find.byType(ProvaSettings), findsOneWidget);
      await _tap(tester, find.byTooltip('Quay lại'));
      expect(router.state.uri.path, RouteNames.home);
      expect(find.byType(Drawer), findsNothing);
      await _tap(tester, menu);
      await _tap(tester, find.text('Xem hồ sơ của tôi'));
      expect(router.state.uri.path, RouteNames.profile);
    },
  );

  testWidgets('Settings opens existing account and TOTP screens', (
    tester,
  ) async {
    final router = await _openApp(tester, path: RouteNames.settings);
    await _tap(tester, find.text('Thông tin tài khoản'));
    expect(router.state.uri.path, RouteNames.profileEdit);
    router.pop();
    await tester.pumpAndSettle();
    await _tap(tester, find.text('Xác thực hai bước'));
    expect(router.state.uri.path, RouteNames.profileTotp);
    router.pop();
    await tester.pumpAndSettle();
    await _tap(tester, find.text('Thiết bị đăng nhập'));
    expect(find.textContaining('kết nối đăng nhập'), findsOneWidget);
  });

  testWidgets(
    'Settings applies the selected wallpaper and remembers preview toggle',
    (tester) async {
      final router = await _openApp(tester, path: RouteNames.settings);
      final toggle = find.byType(Switch);
      expect(tester.widget<Switch>(toggle).value, isTrue);
      await _tap(tester, toggle);
      expect(tester.widget<Switch>(toggle).value, isFalse);
      expect(find.textContaining('đang mô phỏng'), findsOneWidget);
      await tester.scrollUntilVisible(
        find.text('Ảnh nền trang chủ'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.pumpAndSettle();
      await _tap(tester, find.text('Ảnh nền trang chủ'));
      await _tap(tester, find.text('Xanh tối giản'));
      await _tap(tester, find.byTooltip('Về Trang chủ'));
      expect(router.state.uri.path, RouteNames.home);
      expect(
        find.byWidgetPredicate(
          (widget) =>
              widget is Image &&
              widget.image is AssetImage &&
              (widget.image as AssetImage).assetName ==
                  'assets/images/home/background.png',
        ),
        findsNothing,
      );
      await _tap(tester, find.byTooltip('Menu Trang chủ'));
      await _tap(tester, find.text('Cài đặt'));
      expect(tester.widget<Switch>(toggle).value, isFalse);
    },
  );

  testWidgets('Drawer and settings scroll on a narrow device with large text', (
    tester,
  ) async {
    final router = await _openApp(
      tester,
      size: const Size(320, 568),
      textScale: 1.5,
    );
    await _tap(tester, find.byTooltip('Menu Trang chủ'));
    final drawer = find.byType(ProvaSideRightMenu);
    final drawerScroll = find.descendant(
      of: drawer,
      matching: find.byType(Scrollable),
    );
    final logout = find.text('Đăng xuất');
    await tester.scrollUntilVisible(
      logout.hitTestable(),
      220,
      scrollable: drawerScroll,
    );
    await _tap(tester, logout);
    expect(find.text('Đăng xuất khỏi Prova?'), findsOneWidget);
    await _tap(tester, find.text('Huỷ'));
    expect(router.state.uri.path, RouteNames.home);
    expect(find.byType(Drawer), findsOneWidget);
    await _tap(tester, logout);
    await _tap(tester, find.widgetWithText(TextButton, 'Đăng xuất'));
    expect(router.state.uri.path, RouteNames.login);

    router.go(RouteNames.settings);
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(find.text('Ngôn ngữ').hitTestable(), 180);
    expect(find.text('Ngôn ngữ').hitTestable(), findsOneWidget);
    expect(find.byTooltip('Về Trang chủ').hitTestable(), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
