// Run: flutter test --no-pub tool/render_navigation_headers.dart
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

void main() {
  testWidgets('Render shared light headers and More scroll states', (
    tester,
  ) async {
    await loadAppFonts(tester);
    await tester.runAsync(() async {
      for (final (family, asset) in [
        ('MaterialIcons', 'fonts/MaterialIcons-Regular.otf'),
        ('LucideHome', 'assets/fonts/LucideHome.ttf'),
      ]) {
        await (FontLoader(family)..addFont(rootBundle.load(asset))).load();
      }
    });
    final disabled = debugDisableShadows;
    debugDisableShadows = false;
    addTearDown(() => debugDisableShadows = disabled);
    tester.view.devicePixelRatio = 1;
    tester.view.padding = const FakeViewPadding(top: 44, bottom: 34);
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    for (final (label, size, textScale) in [
      ('phone', const Size(393, 852), 1.0),
      ('narrow', const Size(320, 568), 1.5),
      ('tablet', const Size(768, 1024), 1.0),
    ]) {
      tester.view.physicalSize = size;
      tester.platformDispatcher.textScaleFactorTestValue = textScale;
      for (final (name, route) in [
        ('explore', RouteNames.jobs),
        ('work', RouteNames.exploreWork),
        ('assets', RouteNames.exploreAssets),
        ('account', RouteNames.profile),
        ('more', RouteNames.more),
        if (label == 'phone') ('home-unchanged', RouteNames.home),
      ]) {
        final router = createAppRouter(initialLocation: route);
        final capture = GlobalKey();
        await tester.pumpWidget(
          RepaintBoundary(
            key: capture,
            child: MaterialApp.router(
              key: ValueKey('$label-$name'),
              debugShowCheckedModeBanner: false,
              theme: AppTheme.light(),
              routerConfig: router,
            ),
          ),
        );
        await tester.pumpAndSettle();
        final images = tester
            .widgetList<Image>(find.byType(Image))
            .map((image) => image.image)
            .whereType<AssetImage>()
            .toSet();
        await tester.runAsync(
          () => Future.wait([
            for (final provider in images)
              precacheImage(provider, capture.currentContext!),
          ]),
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        Future<void> save(String suffix) async {
          final boundary =
              capture.currentContext!.findRenderObject()!
                  as RenderRepaintBoundary;
          await tester.runAsync(() async {
            final pixelRatio = label == 'tablet' ? 1.5 : 2.0;
            final image = await boundary.toImage(pixelRatio: pixelRatio);
            if (name == 'work') {
              final tile = tester.getRect(
                find.descendant(
                  of: find.byKey(const Key('explore-post-job')),
                  matching: find.byType(Container),
                ),
              );
              final rgba = (await image.toByteData(
                format: ui.ImageByteFormat.rawRgba,
              ))!;
              var left = image.width,
                  top = image.height,
                  right = -1,
                  bottom = -1;
              for (
                var y = (tile.top * pixelRatio).ceil();
                y < (tile.bottom * pixelRatio).floor();
                y++
              ) {
                for (
                  var x = (tile.left * pixelRatio).ceil();
                  x < (tile.right * pixelRatio).floor();
                  x++
                ) {
                  final offset = (y * image.width + x) * 4;
                  if (rgba.getUint8(offset) < 80 &&
                      rgba.getUint8(offset + 1) < 155 &&
                      rgba.getUint8(offset + 2) > 180) {
                    if (x < left) left = x;
                    if (x > right) right = x;
                    if (y < top) top = y;
                    if (y > bottom) bottom = y;
                  }
                }
              }
              expect(
                right,
                greaterThan(left),
                reason: 'The Lucide plus must render.',
              );
              expect(
                (left + right + 1) / (2 * pixelRatio),
                closeTo(tile.center.dx, 0.5),
                reason: 'Plus ink must be horizontally centered.',
              );
              expect(
                (top + bottom + 1) / (2 * pixelRatio),
                closeTo(tile.center.dy, 0.5),
                reason: 'Plus ink must be vertically centered.',
              );
            }
            final bytes = await image.toByteData(
              format: ui.ImageByteFormat.png,
            );
            final file = File(
              '../../output/mobile-more-header-search/$label-$name$suffix.png',
            );
            await file.parent.create(recursive: true);
            await file.writeAsBytes(bytes!.buffer.asUint8List());
            image.dispose();
          });
        }

        await save('');
        if (name == 'more' && label != 'tablet') {
          final scroll = find.byKey(const PageStorageKey('more-scroll'));
          await tester.drag(scroll, const Offset(0, -180));
          await tester.pumpAndSettle();
          await save('-scroll-down');
          await tester.drag(scroll, const Offset(0, 90));
          await tester.pumpAndSettle();
          await save('-scroll-up');
          expect(tester.takeException(), isNull);
        }
        router.dispose();
      }
    }
    debugDisableShadows = disabled;
  });
}
