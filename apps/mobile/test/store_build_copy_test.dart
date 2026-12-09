import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/app_config.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/providers/core_providers.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/home_artwork.dart';

const _storeConfig = AppConfig(
  apiOrigin: '',
  privyAppId: '',
  privyClientId: '',
  reownProjectId: '',
  storeBuild: true,
);

/// Wording a Play reviewer would read as escrow, crypto or purchase (ADR-055).
const _banned = [
  'Smart Escrow',
  'NFT Ownership',
  'Smart Contract',
  'On-chain',
  'on-chain',
  'giao dịch an toàn',
];

Future<void> _pump(WidgetTester tester, String location, bool store) async {
  tester.view.physicalSize = const Size(393, 852);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final router = createAppRouter(initialLocation: location, storeBuild: store);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [if (store) appConfigProvider.overrideWithValue(_storeConfig)],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  for (final location in [
    RouteNames.home,
    RouteNames.marketplace,
    RouteNames.more,
  ]) {
    testWidgets('storeBuild_${location}_hasNoCryptoOrEscrowWording', (
      tester,
    ) async {
      await _pump(tester, location, true);
      for (final word in _banned) {
        expect(find.textContaining(word), findsNothing, reason: word);
      }
    });
  }

  testWidgets('devBuild_home_keepsOriginalWording', (tester) async {
    await _pump(tester, RouteNames.home, false);
    expect(find.textContaining('Smart Escrow'), findsWidgets);
  });

  // The trust artwork has no NFT badge, so the Play build shows it too.
  for (final store in [true, false]) {
    testWidgets('home_hero_shows_artwork_store_$store', (tester) async {
      await _pump(tester, RouteNames.home, store);
      expect(
        find.byWidgetPredicate((w) => w is HomeArtwork && w.file == 'hero'),
        findsOneWidget,
      );
    });
  }
}
