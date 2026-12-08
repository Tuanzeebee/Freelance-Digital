// Run: flutter test --no-pub tool/render_ux.dart
// Captures the main screens (demo data) to PNG for a visual check.
// Output: RENDER_OUT env var, default build/render_ux. Routes: RENDER_ROUTES
// (comma separated, no leading slash: `home,jobs/list`), default the tabs +
// main screens.
// Store build: RENDER_STORE=1. Dark mode: RENDER_DARK=1. English: RENDER_EN=1.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/app_config.dart';
import 'package:freelance_digital_mobile/app.dart';
import 'package:freelance_digital_mobile/core/config/app_prefs.dart';
import 'package:freelance_digital_mobile/core/providers/core_providers.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';

import 'preview_fonts.dart';

const _defaultRoutes = [
  RouteNames.home,
  RouteNames.jobs,
  RouteNames.jobList,
  RouteNames.jobApplications,
  RouteNames.marketplace,
  RouteNames.inbox,
  RouteNames.profile,
  RouteNames.more,
  RouteNames.settings,
  RouteNames.login,
  RouteNames.onboarding,
  RouteNames.onboardingRole,
];

void main() {
  testWidgets('Capture screens', (tester) async {
    await loadAppFonts(tester);
    await tester.runAsync(() async {
      await (FontLoader(
        'MaterialIcons',
      )..addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'))).load();
      await (FontLoader(
        'LucideHome',
      )..addFont(rootBundle.load('assets/fonts/LucideHome.ttf'))).load();
    });
    final env = Platform.environment;
    final out = env['RENDER_OUT'] ?? 'build/render_ux';
    final store = env['RENDER_STORE'] == '1';
    // Secure storage never answers inside a widget test: keep prefs in memory.
    AppPrefs.store = _MemoryPrefs();
    if (env['RENDER_DARK'] == '1') await AppPrefs.setTheme(AppThemeChoice.dark);
    if (env['RENDER_EN'] == '1') await AppPrefs.setLang(AppLangChoice.en);
    final tag = [
      store ? 'store' : 'dev',
      if (AppPrefs.dark) 'dark',
      if (AppPrefs.english) 'en',
    ].join('-');
    final routes = (env['RENDER_ROUTES'] ?? '').isEmpty
        ? _defaultRoutes
        // Without the leading '/': Git Bash rewrites '/x' into a Windows path.
        : [for (final r in env['RENDER_ROUTES']!.split(',')) '/$r'];
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(393, 852);
    tester.view.padding = const FakeViewPadding(top: 47, bottom: 34);
    addTearDown(tester.view.reset);

    for (final route in routes) {
      final router = createAppRouter(initialLocation: route, storeBuild: store);
      final boundaryKey = GlobalKey();
      await tester.pumpWidget(
        ProviderScope(
          key: ValueKey(route),
          overrides: [
            if (store)
              appConfigProvider.overrideWithValue(
                const AppConfig(
                  apiOrigin: '',
                  privyAppId: '',
                  privyClientId: '',
                  reownProjectId: '',
                  storeBuild: true,
                ),
              ),
          ],
          child: RepaintBoundary(
            key: boundaryKey,
            child: ProvaApp(router: router),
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
      final boundary =
          boundaryKey.currentContext!.findRenderObject()!
              as RenderRepaintBoundary;
      await tester.runAsync(() async {
        final image = await boundary.toImage(pixelRatio: 2);
        final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
        final name = route.replaceAll(RegExp(r'[^a-zA-Z0-9]+'), '_');
        final file = File('$out/$tag$name.png');
        await file.parent.create(recursive: true);
        await file.writeAsBytes(bytes!.buffer.asUint8List());
        image.dispose();
      });
      router.dispose();
    }
  });
}

class _MemoryPrefs implements PrefsStore {
  final _values = <String, String>{};
  @override
  Future<String?> read(String key) async => _values[key];
  @override
  Future<void> write(String key, String value) async => _values[key] = value;
}
