import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/app.dart';
import 'package:freelance_digital_mobile/core/config/app_config.dart';
import 'package:freelance_digital_mobile/core/config/app_prefs.dart';
import 'package:freelance_digital_mobile/core/providers/core_providers.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';

import 'support/prefs_fakes.dart';

const _storeConfig = AppConfig(
  apiOrigin: '',
  privyAppId: '',
  privyClientId: '',
  reownProjectId: '',
  storeBuild: true,
);

/// English words a Play reviewer would read as escrow or crypto (ADR-055).
/// "on Blockchain" in the sign-in tagline predates this list and stays.
final _bannedEnglish = RegExp(
  r'escrow|\bNFT\b|on-chain|crypto',
  caseSensitive: false,
);

Future<void> openEnglish(
  WidgetTester tester,
  String location, {
  bool store = false,
}) async {
  tester.view.physicalSize = const Size(393, 852);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final router = createAppRouter(initialLocation: location, storeBuild: store);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [if (store) appConfigProvider.overrideWithValue(_storeConfig)],
      child: ProvaApp(router: router),
    ),
  );
  await tester.pumpAndSettle();
}

/// Every visible text on screen, joined.
String screenText(WidgetTester tester) => [
  for (final e in find.byType(RichText).evaluate())
    (e.widget as RichText).text.toPlainText(),
].join('\n');

void main() {
  setUp(() async {
    useMemoryPrefs();
    await AppPrefs.setLang(AppLangChoice.en);
  });
  tearDown(() => AppPrefs.debugReset());

  testWidgets('home and the bottom bar read in English', (tester) async {
    await openEnglish(tester, RouteNames.home);
    expect(find.text('Explore now'), findsWidgets);
    for (final tab in ['Home', 'Explore', 'Messages', 'Account', 'More']) {
      expect(find.text(tab), findsOneWidget, reason: tab);
    }
    expect(find.text('Trang chủ'), findsNothing);
  });

  testWidgets('sign-in reads in English', (tester) async {
    await openEnglish(tester, RouteNames.login);
    expect(find.text('Sign in with email'), findsOneWidget);
    expect(find.text('Choose how to sign in'), findsOneWidget);
  });

  testWidgets('settings and More read in English', (tester) async {
    await openEnglish(tester, RouteNames.settings);
    expect(find.text('Settings'), findsWidgets);
    expect(find.text('Display mode'), findsOneWidget);
    await openEnglish(tester, RouteNames.more);
    expect(find.text('Quick access'), findsOneWidget);
  });

  for (final location in [
    RouteNames.home,
    RouteNames.login,
    RouteNames.onboarding,
    RouteNames.onboardingRole,
    RouteNames.more,
  ]) {
    testWidgets('Play build in English has no escrow or crypto words on '
        '$location', (tester) async {
      await openEnglish(tester, location, store: true);
      final text = screenText(tester);
      expect(_bannedEnglish.hasMatch(text), isFalse, reason: text);
    });
  }
}
