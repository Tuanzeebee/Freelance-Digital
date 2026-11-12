import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/providers/core_providers.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/account_settings/presentation/linked_wallets_screen.dart';
import 'package:freelance_digital_mobile/features/auth/data/auth_controller.dart';
import 'package:freelance_digital_mobile/features/auth/data/me.dart';
import 'package:freelance_digital_mobile/features/auth/data/wallet_connector.dart';
import 'package:freelance_digital_mobile/features/auth/providers/me_provider.dart';
import 'package:freelance_digital_mobile/features/inbox/data/inbox_preview.dart';
import 'package:http/http.dart' as http;

import 'support/auth_fakes.dart';
import 'support/me_fakes.dart';

final primary = LinkedWallet(
  id: 'w-1',
  address: '0xabcdef0000000000000000000000000000001234',
  type: 'metamask',
  primary: true,
  linkedAt: DateTime.utc(2026, 11, 2),
);
const second = LinkedWallet(
  id: 'w-2',
  address: '0x9999990000000000000000000000000000005678',
  type: 'okx',
);

class Setup {
  Setup(this.auth, this.me, this.wallet, this.paths);
  final AuthController auth;
  final FakeMeRepository me;
  final FakeWallet wallet;
  final List<String> paths;
}

Future<Setup> signedIn({
  List<LinkedWallet> wallets = const [],
  bool walletsReady = true,
}) async {
  final paths = <String>[];
  final wallet = FakeWallet();
  final auth = controllerFor(MemoryCredentials()..supported = false, (
    http.Request r,
  ) async {
    paths.add(r.url.path.replaceFirst('/api/v1', ''));
    return apiResponse(sessionPayload());
  }, wallets: walletsReady ? wallet : null);
  await auth.verifyCode('vy@example.com', '123456');
  paths.clear();
  final me = FakeMeRepository(
    fakeMe(onboardedAt: DateTime.utc(2026, 11), wallets: wallets),
  );
  return Setup(auth, me, wallet, paths);
}

List<Override> overrides(Setup s) => [
  authControllerProvider.overrideWithValue(s.auth),
  meRepositoryProvider.overrideWithValue(s.me),
];

Future<void> pumpScreen(WidgetTester tester, Setup s) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: overrides(s),
      child: MaterialApp(
        theme: AppTheme.light(),
        home: LinkedWalletsScreen(inbox: InboxPreview()),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('lists_wallets_with_primary_badge', (tester) async {
    final s = await signedIn(wallets: [primary, second]);
    await pumpScreen(tester, s);
    expect(find.text('0xabcd…1234'), findsOneWidget);
    expect(find.text('0x9999…5678'), findsOneWidget);
    expect(find.text('Chính'), findsOneWidget);
    expect(find.text('MetaMask · Liên kết 02/11/2026'), findsOneWidget);
    expect(find.text('OKX Wallet'), findsOneWidget);
  });

  testWidgets('empty_state_when_no_wallets', (tester) async {
    await pumpScreen(tester, await signedIn());
    expect(find.text('Chưa liên kết ví nào.'), findsOneWidget);
  });

  testWidgets('link_signs_nonce_and_reloads', (tester) async {
    final s = await signedIn();
    await pumpScreen(tester, s);
    s.me.calls.clear();
    await tap(tester, find.text('Liên kết ví'));
    await tap(tester, find.text('OKX Wallet'));
    expect(s.wallet.calls, ['connect:okx', 'sign:${s.wallet.address}']);
    expect(s.me.calls, [
      'nonce:${s.wallet.address}:$fujiChainId',
      'link:0xsigned:okx',
      'fetch',
    ]);
  });

  testWidgets('link_explains_when_wallets_not_configured', (tester) async {
    final s = await signedIn(walletsReady: false);
    await pumpScreen(tester, s);
    await tap(tester, find.text('Liên kết ví'));
    expect(find.text('Liên kết ví sẽ sớm khả dụng.'), findsOneWidget);
    expect(find.text('OKX Wallet'), findsNothing);
  });

  testWidgets('unlink_confirms_then_reloads', (tester) async {
    final s = await signedIn(wallets: [primary, second]);
    await pumpScreen(tester, s);
    await tap(tester, find.bySemanticsLabel('Gỡ ví 0x9999…5678'));
    await tap(tester, find.text('Gỡ ví'));
    expect(s.me.calls, contains('unlink:w-2'));
    expect(s.me.calls.last, 'fetch');
    expect(find.text('0x9999…5678'), findsNothing);
    expect(s.paths, isEmpty); // not the token's wallet: no refresh
  });

  testWidgets('unlink_primary_refreshes_session', (tester) async {
    final s = await signedIn(wallets: [primary]);
    await pumpScreen(tester, s);
    await tap(tester, find.bySemanticsLabel('Gỡ ví 0xabcd…1234'));
    await tap(tester, find.text('Gỡ ví'));
    expect(s.paths, ['/auth/refresh']);
  });

  testWidgets('unlink_cancel_keeps_wallet', (tester) async {
    final s = await signedIn(wallets: [primary, second]);
    await pumpScreen(tester, s);
    await tap(tester, find.bySemanticsLabel('Gỡ ví 0x9999…5678'));
    await tap(tester, find.text('Huỷ'));
    expect(s.me.calls, isNot(contains('unlink:w-2')));
    expect(find.text('0x9999…5678'), findsOneWidget);
  });

  testWidgets('settings_opens_linked_wallets', (tester) async {
    final s = await signedIn(wallets: [primary]);
    final router = createAppRouter(
      initialLocation: RouteNames.settings,
      auth: s.auth,
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      ProviderScope(
        overrides: overrides(s),
        child: MaterialApp.router(
          theme: AppTheme.light(),
          routerConfig: router,
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tap(tester, find.text('Ví đã liên kết'));
    expect(find.text('0xabcd…1234'), findsOneWidget);
  });
}
