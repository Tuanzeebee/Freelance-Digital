// Run: flutter test --no-pub tool/render_home.dart
// Capture the implemented Home with its real background, fonts and icons.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/project_card.dart';

import 'preview_fonts.dart';

void main() {
  testWidgets('Capture Home and its readable asset list', (tester) async {
    await loadAppFonts(tester);
    await tester.runAsync(() async {
      await (FontLoader(
        'MaterialIcons',
      )..addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'))).load();
      await (FontLoader(
        'LucideHome',
      )..addFont(rootBundle.load('assets/fonts/LucideHome.ttf'))).load();
    });
    tester.view.devicePixelRatio = 1;
    tester.view.padding = const FakeViewPadding(top: 47, bottom: 34);
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);

    for (final (name, size, textScale, showAssets) in [
      ('home-c-implemented', const Size(393, 852), 1.0, false),
      ('home-c-assets', const Size(393, 852), 1.0, true),
      ('home-c-narrow-large-text', const Size(320, 568), 1.5, true),
    ]) {
      tester.view.physicalSize = size;
      tester.platformDispatcher.textScaleFactorTestValue = textScale;
      final router = createAppRouter(initialLocation: RouteNames.home);
      final boundaryKey = GlobalKey();
      await tester.pumpWidget(
        RepaintBoundary(
          key: boundaryKey,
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
          await precacheImage(image.image, boundaryKey.currentContext!);
        }
      });
      await tester.pumpAndSettle();
      if (showAssets) {
        await tester.ensureVisible(find.byType(ProjectCard).first);
        await tester.pumpAndSettle();
      }
      expect(tester.takeException(), isNull);
      final boundary =
          boundaryKey.currentContext!.findRenderObject()!
              as RenderRepaintBoundary;
      await tester.runAsync(() async {
        final image = await boundary.toImage(pixelRatio: 3);
        final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
        final file = File('../../docs/ui/home-mockup-2026-11-11/$name.png');
        await file.parent.create(recursive: true);
        await file.writeAsBytes(bytes!.buffer.asUint8List());
        image.dispose();
      });
      router.dispose();
    }
  });
}
