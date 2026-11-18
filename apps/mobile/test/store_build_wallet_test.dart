import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:http/testing.dart';
import 'package:freelance_digital_mobile/core/config/app_config.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/providers/core_providers.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/auth/data/auth_controller.dart';
import 'package:freelance_digital_mobile/features/auth/data/auth_api.dart';

import 'support/auth_fakes.dart';

const _storeConfig = AppConfig(
  apiOrigin: '',
  privyAppId: '',
  privyClientId: '',
  reownProjectId: '',
  storeBuild: true,
);

Future<GoRouter> _pump(WidgetTester tester, String location) async {
  tester.view.physicalSize = const Size(393, 852);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final router = createAppRouter(initialLocation: location, storeBuild: true);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [appConfigProvider.overrideWithValue(_storeConfig)],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return router;
}

void main() {
  test('storeBuild_login_doesNotCreateEmbeddedWallet', () async {
    final privy = FakePrivy(hasWallet: false);
    final client = MockClient(
      (request) async => apiResponse(
        request.url.path.endsWith('/auth/privy/exchange')
            ? sessionPayload()
            : <String, dynamic>{},
      ),
    );
    final auth = AuthController(
      api: AuthApi(baseUrl: 'https://gateway.example', client: client),
      device: MemoryCredentials(),
      privy: privy,
      storeBuild: true,
    );
    expect(await auth.signInWithGoogle(), isTrue);
    expect(auth.session, isNotNull);
    expect(privy.calls.where((call) => call == 'wallet'), isEmpty);
  });

  testWidgets('storeBuild_hidesWalletLoginLinkedWalletsAndAvax', (
    tester,
  ) async {
    await _pump(tester, RouteNames.login);
    expect(find.text('Đăng nhập bằng Ví'), findsNothing);
    expect(find.text('MetaMask'), findsNothing);
    expect(find.text('Đăng nhập bằng Email'), findsOneWidget);

    await _pump(tester, RouteNames.settings);
    expect(find.text('Ví đã liên kết'), findsNothing);

    await _pump(tester, RouteNames.wallet);
    expect(find.textContaining('AVAX'), findsNothing);
    expect(find.textContaining('Fuji'), findsNothing);
  });

  testWidgets('storeBuild_walletRoutes_redirect', (tester) async {
    var router = await _pump(tester, RouteNames.loginWallet);
    expect(router.state.uri.path, RouteNames.login);
    router = await _pump(tester, RouteNames.settingsWallets);
    expect(router.state.uri.path, RouteNames.settings);
  });

  testWidgets('storeBuild_walletTitle_isEarningsAndSpending', (tester) async {
    await _pump(tester, RouteNames.wallet);
    expect(find.text('Thu nhập & chi tiêu'), findsOneWidget);
    expect(find.text('Ví của bạn'), findsNothing);
    expect(find.text('Lịch sử giao dịch'), findsOneWidget);
  });
}
