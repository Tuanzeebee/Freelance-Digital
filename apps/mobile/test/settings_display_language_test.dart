import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/app.dart';
import 'package:freelance_digital_mobile/core/config/app_prefs.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/account_settings/presentation/prova_settings.dart';

import 'support/prefs_fakes.dart';

Future<void> _openSettings(WidgetTester tester) async {
  tester.view.physicalSize = const Size(393, 852);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final router = createAppRouter(initialLocation: RouteNames.settings);
  addTearDown(router.dispose);
  await tester.pumpWidget(ProviderScope(child: ProvaApp(router: router)));
  await tester.pumpAndSettle();
}

Future<void> _tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

void main() {
  setUp(useMemoryPrefs);
  tearDown(() => AppPrefs.debugReset());

  testWidgets('picking Tối switches the app to dark', (tester) async {
    await _openSettings(tester);
    await _tap(tester, find.text('Chế độ hiển thị'));
    await _tap(tester, find.text('Tối'));
    final context = tester.element(find.byType(ProvaSettings));
    expect(Theme.of(context).brightness, Brightness.dark);
    expect(AppPrefs.theme, AppThemeChoice.dark);
  });

  testWidgets('picking English relabels the settings row', (tester) async {
    await _openSettings(tester);
    await _tap(tester, find.text('Ngôn ngữ'));
    await _tap(tester, find.text('English'));
    expect(find.text('Language'), findsOneWidget);
    expect(find.text('Ngôn ngữ'), findsNothing);
    final context = tester.element(find.byType(ProvaSettings));
    expect(Localizations.localeOf(context).languageCode, 'en');
  });
}
