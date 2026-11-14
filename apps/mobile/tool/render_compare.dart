// Run: flutter test --no-pub tool/render_compare.dart
// Renders ported screens at the reference frame size (1×) next to which the
// template images are compared block by block (docs/ui/port-compare/).
import 'dart:io';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/hero_card.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/project_card.dart';
import 'package:freelance_digital_mobile/features/marketplace/presentation/widgets/market_asset_card.dart';
import 'package:freelance_digital_mobile/shared/widgets/ref_widgets.dart';

import 'preview_fonts.dart';

/// (name, location, frame size, widgets whose rects are printed, tap first).
final _shots = <(String, String, Size, Map<String, Finder>, Finder?)>[
  (
    'home',
    RouteNames.home,
    const Size(393, 845),
    {
      'search': find.byTooltip('Tìm kiếm'),
      'hero': find.byType(HeroCard),
      'heading': find.text('Tài sản số nổi bật'),
      'card0': find.byType(ProjectCard).first,
    },
    null,
  ),
  (
    'marketplace',
    RouteNames.marketplace,
    const Size(354, 817),
    {
      'heading': find.textContaining('sản phẩm'),
      'header': find.byType(RefHeader),
      'search': find.byType(RefSearchField),
      'chip0': find.byType(RefChip).first,
      'card0': find.byType(MarketAssetCard).first,
      'card1': find.byType(MarketAssetCard).at(1),
    },
    null,
  ),
  ('marketplace-full', RouteNames.marketplace, const Size(354, 1720), {}, null),
  (
    'product',
    RouteNames.projectDetail,
    const Size(353, 817),
    {
      'back': find.byTooltip('Quay lại'),
      'seller': find.text('DevStudio'),
      'panelTitle': find.text('Đã đăng ký trên blockchain'),
      'section': find.text('Mô tả sản phẩm'),
      'cta': find.widgetWithText(FilledButton, 'Mua ngay'),
    },
    null,
  ),
  (
    'checkout',
    RouteNames.checkoutPath('a1'),
    const Size(353, 817),
    {
      'back': find.byTooltip('Quay lại'),
      'section': find.text('Cách thanh toán'),
      'panelTitle': find.text('Chuyển khoản VietQR'),
      'cta': find.widgetWithText(FilledButton, 'Tạo mã thanh toán'),
    },
    null,
  ),
  (
    'checkout-qr',
    RouteNames.checkoutPath('a1'),
    const Size(353, 1420),
    {
      'badge': find.text('Chờ chuyển khoản'),
      'card': find.text('Ngân hàng'),
      'cancel': find.text('Huỷ đơn'),
    },
    find.text('Tạo mã thanh toán'),
  ),
  (
    'orders',
    RouteNames.orders,
    const Size(354, 817),
    {
      'back': find.byTooltip('Quay lại'),
      'chip0': find.byType(RefChip).first,
      'card0': find.byType(InkWell).at(3),
    },
    null,
  ),
  (
    'orders-sold',
    RouteNames.orders,
    const Size(354, 817),
    {},
    find.text('Đã bán'),
  ),
];

void main() {
  testWidgets('Render at reference size', (tester) async {
    await loadAppFonts(tester);
    await tester.runAsync(() async {
      final icons = FontLoader('MaterialIcons')
        ..addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'));
      await icons.load();
    });
    tester.view.devicePixelRatio = 1;
    tester.view.padding = const FakeViewPadding(top: 47);
    addTearDown(tester.view.reset);
    for (final shot in _shots) {
      final (name, location, size, rects) = (
        shot.$1,
        shot.$2,
        shot.$3,
        shot.$4,
      );
      final tap = shot.$5;
      tester.view.physicalSize = size;
      final key = GlobalKey();
      final router = createAppRouter(initialLocation: location);
      await tester.pumpWidget(
        RepaintBoundary(
          key: key,
          child: MaterialApp.router(
            debugShowCheckedModeBanner: false,
            theme: AppTheme.light(),
            routerConfig: router,
          ),
        ),
      );
      await tester.pumpAndSettle();
      if (tap != null) {
        await tester.tap(tap);
        await tester.pumpAndSettle();
      }
      expect(tester.takeException(), isNull);
      for (final MapEntry(:key, :value) in rects.entries) {
        debugPrint('RECT $name.$key ${tester.getRect(value)}');
      }
      final boundary =
          key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
      final file = File('../../docs/ui/port-compare/$name-build.png');
      await tester.runAsync(() async {
        final image = await boundary.toImage(pixelRatio: 1);
        final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
        await file.parent.create(recursive: true);
        await file.writeAsBytes(bytes!.buffer.asUint8List());
        image.dispose();
      });
      router.dispose();
    }
  });
}
