// Run: flutter test --no-pub tool/render_more.dart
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
  testWidgets('Capture the More menu with real fonts and safe areas', (
    tester,
  ) async {
    await loadAppFonts(tester);
    final shadowsWereDisabled = debugDisableShadows;
    debugDisableShadows = false;
    addTearDown(() => debugDisableShadows = shadowsWereDisabled);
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

    for (final (name, size, textScale, showUtilities) in [
      ('more-home', const Size(393, 852), 1.0, false),
      ('more-utilities', const Size(393, 852), 1.0, true),
      ('more-narrow-large-text', const Size(320, 568), 1.5, true),
    ]) {
      tester.view.physicalSize = size;
      tester.platformDispatcher.textScaleFactorTestValue = textScale;
      final router = createAppRouter(initialLocation: RouteNames.more);
      final capture = GlobalKey();
      await tester.pumpWidget(
        RepaintBoundary(
          key: capture,
          child: MaterialApp.router(
            key: ValueKey(name),
            debugShowCheckedModeBanner: false,
            theme: AppTheme.light(),
            routerConfig: router,
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.runAsync(
        () => precacheImage(
          const AssetImage('assets/images/home/background.png'),
          capture.currentContext!,
        ),
      );
      await tester.pumpAndSettle();
      if (showUtilities) {
        await tester.ensureVisible(find.byKey(const ValueKey('more-wallet')));
        await tester.pumpAndSettle();
      }
      expect(tester.takeException(), isNull);
      final boundary =
          capture.currentContext!.findRenderObject()! as RenderRepaintBoundary;
      await tester.runAsync(() async {
        final image = await boundary.toImage(pixelRatio: 3);
        final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
        final file = File('../../output/mobile-more/$name.png');
        await file.parent.create(recursive: true);
        await file.writeAsBytes(bytes!.buffer.asUint8List());
        image.dispose();
      });
      router.dispose();
    }
    debugDisableShadows = shadowsWereDisabled;
  });
}
