// Run: flutter test --no-pub tool/render_quick_login.dart
import 'dart:io';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';

import '../test/support/auth_fakes.dart';
import 'preview_fonts.dart';

void main() {
  testWidgets('Capture quick login using real fonts and illustrative account', (
    tester,
  ) async {
    await loadAppFonts(tester);
    await tester.runAsync(() async {
      for (final (family, path) in [
        ('MaterialIcons', 'fonts/MaterialIcons-Regular.otf'),
        ('LucideHome', 'assets/fonts/LucideHome.ttf'),
      ]) {
        await (FontLoader(family)..addFont(rootBundle.load(path))).load();
      }
    });
    final oldShadows = debugDisableShadows;
    debugDisableShadows = false;
    tester.view.devicePixelRatio = 1;
    tester.view.padding = const FakeViewPadding(top: 47, bottom: 34);
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    for (final (name, size, scale) in [
      ('quick-login', const Size(393, 852), 1.0),
      ('quick-login-narrow', const Size(320, 568), 1.5),
    ]) {
      tester.view.physicalSize = size;
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      final device = MemoryCredentials();
      final first = controllerFor(
        device,
        (_) async => apiResponse(sessionPayload()),
      );
      await first.verifyCode('vy@example.com', '123456');
      await first.enableBiometrics();
      final auth = controllerFor(
        device,
        (_) async => apiResponse(sessionPayload()),
      );
      final router = createAppRouter(
        initialLocation: RouteNames.login,
        auth: auth,
      );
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
          const AssetImage('assets/images/backgroundlogin.png'),
          capture.currentContext!,
        ),
      );
      await tester.pumpAndSettle();
      if (scale > 1) {
        await tester.ensureVisible(find.text('Đổi phương thức'));
        await tester.pumpAndSettle();
      }
      expect(tester.takeException(), isNull);
      final boundary =
          capture.currentContext!.findRenderObject()! as RenderRepaintBoundary;
      await tester.runAsync(() async {
        final bitmap = await boundary.toImage(pixelRatio: 3);
        final bytes = await bitmap.toByteData(format: ui.ImageByteFormat.png);
        final file = File('../../output/mobile-quick-login/$name.png');
        await file.parent.create(recursive: true);
        await file.writeAsBytes(bytes!.buffer.asUint8List());
        bitmap.dispose();
      });
      router.dispose();
    }
    debugDisableShadows = oldShadows;
  });
}
