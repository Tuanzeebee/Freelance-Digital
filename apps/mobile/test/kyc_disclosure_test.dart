import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/account_settings/presentation/kyc_disclosure_screen.dart';
import 'package:freelance_digital_mobile/shared/media/pick_image.dart';

Future<List<String>> _open(
  WidgetTester tester, {
  Size size = const Size(393, 852),
  double text = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final picked = <String>[];
  final router = createAppRouter(initialLocation: RouteNames.profileKyc);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        pickImageProvider.overrideWithValue((source, {camera = .rear}) async {
          picked.add(source.name);
          return (bytes: const [1], name: 'a.jpg');
        }),
      ],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return picked;
}

Future<void> _tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

Finder get _document => find.text('Mặt trước');

void main() {
  testWidgets('kyc_showsDisclosureBeforeCamera', (tester) async {
    final picked = await _open(tester);
    await _tap(tester, _document);
    expect(find.byType(KycDisclosureScreen), findsOneWidget);
    for (final title in [
      'Prova thu thập',
      'Để làm gì',
      'Ai xử lý',
      'Lưu bao lâu',
      'Không đồng ý',
      'Đồng ý và tiếp tục',
    ]) {
      expect(find.text(title), findsOneWidget);
    }
    expect(picked, isEmpty);
  });

  testWidgets('declining returns to the form without opening the camera', (
    tester,
  ) async {
    final picked = await _open(tester);
    await _tap(tester, _document);
    await _tap(tester, find.text('Không đồng ý'));
    expect(find.byType(KycDisclosureScreen), findsNothing);
    expect(find.text('Chụp ảnh'), findsNothing);
    expect(picked, isEmpty);
  });

  testWidgets('agreeing continues and is asked only once', (tester) async {
    final picked = await _open(tester);
    await _tap(tester, _document);
    await _tap(tester, find.text('Đồng ý và tiếp tục'));
    await _tap(tester, find.text('Chụp ảnh'));
    expect(picked, ['camera']);
    await _tap(tester, _document);
    expect(find.byType(KycDisclosureScreen), findsNothing);
    expect(find.text('Chụp ảnh'), findsOneWidget);
  });

  for (final size in const [Size(393, 852), Size(320, 640)]) {
    for (final text in const [1.0, 1.3]) {
      testWidgets('disclosure fits ${size.width}x${size.height} at $text', (
        tester,
      ) async {
        await _open(tester, size: size, text: text);
        await _tap(tester, _document);
        expect(find.byType(KycDisclosureScreen), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }
  }
}
