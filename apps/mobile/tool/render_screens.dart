// Run: flutter test --no-pub tool/render_screens.dart
// Renders the screens ported from web (docs/ui/port-preview/) with the real
// fonts and Material icons, for visual review.
import 'dart:io';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';

import 'preview_fonts.dart';

/// (file name, start location, optional tap before capture).
final _shots = <(String, String, Finder?)>[
  ('marketplace', RouteNames.marketplace, null),
  ('marketplace-filters', RouteNames.marketplace, find.byTooltip('Bộ lọc')),
  ('marketplace-sort', RouteNames.marketplace, find.text('Mới nhất')),
  ('marketplace-empty', RouteNames.marketplacePath(query: 'blockchain'), null),
  ('checkout', RouteNames.checkoutPath('a1'), null),
  (
    'checkout-qr',
    RouteNames.checkoutPath('a1'),
    find.text('Tạo mã thanh toán'),
  ),
  ('orders', RouteNames.orders, null),
  ('order-claim-window', RouteNames.orderDetailPath('o1'), null),
  ('order-disputed', RouteNames.orderDetailPath('o3'), null),
];

void main() {
  testWidgets('Render ported screens', (tester) async {
    await loadAppFonts(tester);
    await tester.runAsync(() async {
      final icons = FontLoader('MaterialIcons')
        ..addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'));
      await icons.load();
    });
    tester.view.physicalSize = const Size(393, 852);
    tester.view.devicePixelRatio = 1;
    tester.view.padding = const FakeViewPadding(top: 47, bottom: 34);
    addTearDown(tester.view.reset);

    for (final (name, location, tap) in _shots) {
      final key = GlobalKey();
      final router = createAppRouter(initialLocation: location);
      await tester.pumpWidget(
        RepaintBoundary(
          key: key,
          child: MaterialApp.router(
            key: ValueKey(name),
            debugShowCheckedModeBanner: false,
            theme: AppTheme.light(),
            routerConfig: router,
          ),
        ),
      );
      await tester.pumpAndSettle();
      final images = tester.widgetList<Image>(find.byType(Image)).toList();
      await tester.runAsync(() async {
        for (final image in images) {
          await precacheImage(image.image, key.currentContext!);
        }
      });
      await tester.pumpAndSettle();
      if (tap != null) {
        await tester.tap(tap);
        await tester.pumpAndSettle();
      }
      expect(tester.takeException(), isNull);
      final boundary =
          key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
      final file = File('../../docs/ui/port-preview/$name.png');
      await tester.runAsync(() async {
        final image = await boundary.toImage(pixelRatio: 2);
        final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
        await file.parent.create(recursive: true);
        await file.writeAsBytes(bytes!.buffer.asUint8List());
        image.dispose();
      });
      router.dispose();
    }
  });
}
