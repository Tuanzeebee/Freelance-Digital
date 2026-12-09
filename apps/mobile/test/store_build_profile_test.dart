import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/app_config.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/providers/core_providers.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/profile/data/preview_profile_repository.dart';
import 'package:freelance_digital_mobile/features/profile/data/profile_models.dart';
import 'package:freelance_digital_mobile/features/profile/providers/profile_providers.dart';

class _Profiles extends PreviewProfileRepository {
  @override
  Future<ProfileOverview> overview({String? cursor}) async =>
      const ProfileOverview(
        earnings: [
          Money(currency: 'VND', amount: '12500000'),
          Money(currency: 'AVAX_WEI', amount: '1500000000000000000'),
        ],
      );
}

Future<void> _open(WidgetTester tester, String path, bool store) async {
  tester.view.physicalSize = const Size(393, 852);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final router = createAppRouter(initialLocation: path, storeBuild: store);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        profileRepositoryProvider.overrideWithValue(_Profiles()),
        appConfigProvider.overrideWithValue(
          AppConfig(
            apiOrigin: '',
            privyAppId: '',
            privyClientId: '',
            reownProjectId: '',
            storeBuild: store,
          ),
        ),
      ],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _openOnChainTab(WidgetTester tester, bool store) async {
  // The Play build names the tab "Chứng nhận" (no on-chain wording, ADR-055).
  final tab = find.text(store ? 'Chứng nhận' : 'On-chain').first;
  await tester.ensureVisible(tab);
  await tester.pumpAndSettle();
  await tester.tap(tab);
  await tester.pumpAndSettle();
}

void main() {
  for (final store in const [false, true]) {
    final found = store ? findsNothing : findsWidgets;
    final label = store ? 'Play build' : 'normal build';

    testWidgets('$label: the profile and its testnet earnings', (tester) async {
      await _open(tester, RouteNames.profile, store);
      expect(find.textContaining('AVAX'), found);
      expect(find.text('12.500.000đ'), findsOneWidget);
      expect(tester.widget<Text>(find.text('12.500.000đ')).maxLines, 1);
      await _openOnChainTab(tester, store);
      expect(find.text('Avalanche Fuji'), found);
    });

    testWidgets('$label: the portfolio names no test network', (tester) async {
      await _open(tester, RouteNames.portfolio, store);
      expect(find.text('Fuji · Demo'), found);
      await _openOnChainTab(tester, store);
      expect(find.text('Avalanche Fuji'), found);
    });
  }
}
