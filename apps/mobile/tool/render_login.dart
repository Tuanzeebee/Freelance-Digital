// Run: flutter test --no-pub tool/render_login.dart --dart-define=PREVIEW_FONT=<Inter.ttf path>
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
// The font package exposes this hook for offline test rendering.
// ignore: implementation_imports
import 'package:google_fonts/src/google_fonts_base.dart' as font_test;
import 'package:freelance_digital_mobile/features/auth/presentation/login_screen.dart';
import 'package:freelance_digital_mobile/features/auth/presentation/email_login_screen.dart';
import 'package:freelance_digital_mobile/features/auth/presentation/wallet_login_screen.dart';
import 'package:freelance_digital_mobile/features/auth/presentation/social_login_screen.dart';

void main() {
  testWidgets('Render reference screens for visual inspection', (tester) async {
    const fontPath = String.fromEnvironment('PREVIEW_FONT');
    if (fontPath.isEmpty) {
      throw StateError(
          'Pass --dart-define=PREVIEW_FONT=<path to Inter.ttf> to render with the real font.');
    }
    for (final family in [
      'Inter',
      'Inter_regular',
      'Inter_500',
      'Inter_600',
      'Inter_700',
      'Inter_800'
    ]) {
      final loader = FontLoader(family);
      loader.addFont(
          Future.value(ByteData.sublistView(File(fontPath).readAsBytesSync())));
      await loader.load();
    }
    debugPrint('Preview font loaded');
    final fontBytes = ByteData.sublistView(File(fontPath).readAsBytesSync());
    final artworkBytes = await tester
        .runAsync(() => rootBundle.load('assets/images/login_reference.png'));
    final backgroundBytes = await tester
        .runAsync(() => rootBundle.load('assets/images/backgroundlogin.png'));
    final optionsBytes = await tester.runAsync(
        () => rootBundle.load('assets/images/auth_options_reference.png'));
    final iconBytes = await tester
        .runAsync(() => rootBundle.load('fonts/MaterialIcons-Regular.otf'));
    final manifestBytes =
        await tester.runAsync(() => rootBundle.load('AssetManifest.bin'));
    debugPrint('Preview assets loaded');
    // This opt-in widget test harness lives outside test/.
    // ignore: invalid_use_of_visible_for_testing_member
    font_test.assetManifest = _PreviewFontManifest();
    tester.binding.defaultBinaryMessenger
        .setMockMessageHandler('flutter/assets', (message) {
      final asset = utf8.decode(message!.buffer.asUint8List());
      if (asset == 'preview/Inter-Regular.ttf') return Future.value(fontBytes);
      if (asset == 'assets/images/backgroundlogin.png') {
        return Future.value(backgroundBytes);
      }
      if (asset == 'assets/images/login_reference.png') {
        return Future.value(artworkBytes);
      }
      if (asset == 'assets/images/auth_options_reference.png') {
        return Future.value(optionsBytes);
      }
      if (asset == 'fonts/MaterialIcons-Regular.otf') {
        return Future.value(iconBytes);
      }
      if (asset == 'AssetManifest.bin') return Future.value(manifestBytes);
      return Future.value(null);
    });
    final textStyle = GoogleFonts.inter();
    await tester.runAsync(() async {
      // Material glyphs are not automatically loaded by Flutter widget tests.
      final icons = FontLoader('MaterialIcons');
      icons.addFont(Future.value(iconBytes!));
      await icons.load();
    });
    debugPrint('Preview icons loaded');
    tester.view.physicalSize = const Size(384, 784);
    tester.view.devicePixelRatio = 1;
    tester.view.padding = const FakeViewPadding(top: 46);
    addTearDown(tester.view.reset);
    final screens = <(String, Widget)>[
      ('login', const LoginScreen()),
      ('login-email', const EmailLoginScreen()),
      ('login-wallet', const WalletLoginScreen()),
      ('login-social', const SocialLoginScreen()),
    ];
    for (final (name, screen) in screens) {
      tester.view.physicalSize = Size(384, name == 'login' ? 784 : 748);
      final key = GlobalKey();
      await tester.pumpWidget(RepaintBoundary(
          key: key,
          child: MaterialApp(
              key: ValueKey(name),
              debugShowCheckedModeBanner: false,
              theme: ThemeData(
                  colorScheme: ColorScheme.fromSeed(
                      seedColor: const Color(0xFF005BFF),
                      primary: const Color(0xFF005BFF)),
                  useMaterial3: true,
                  textTheme: TextTheme(bodyMedium: textStyle)),
              home: screen)));
      debugPrint('Preview mounted: $name');
      await tester.runAsync(() => precacheImage(
          const AssetImage('assets/images/login_reference.png'),
          key.currentContext!));
      await tester.runAsync(() => precacheImage(
          const AssetImage('assets/images/backgroundlogin.png'),
          key.currentContext!));
      await tester.runAsync(() => precacheImage(
          const AssetImage('assets/images/auth_options_reference.png'),
          key.currentContext!));
      await tester.pumpAndSettle();
      debugPrint('Preview settled: $name');
      debugPrint(
          'Panel: ${tester.getRect(find.byKey(Key(name == 'login' ? 'login-methods-panel' : 'auth-option-panel')))}');
      expect(tester.takeException(), isNull);
      final boundary =
          key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
      final file = File('../../docs/ui/login-preview/$name.png');
      await tester.runAsync(() async {
        final image = await boundary.toImage(pixelRatio: 2);
        final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
        await file.parent.create(recursive: true);
        await file.writeAsBytes(bytes!.buffer.asUint8List());
        debugPrint('Saved ${file.absolute.path}: ${file.lengthSync()} bytes');
        image.dispose();
      });
      expect(tester.takeException(), isNull);
    }
  });
}

class _PreviewFontManifest implements AssetManifest {
  @override
  List<String> listAssets() => ['preview/Inter-Regular.ttf'];
  @override
  List<AssetMetadata>? getAssetVariants(String key) => null;
}
