import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/providers/core_providers.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/auth/data/me.dart';
import 'package:freelance_digital_mobile/features/auth/providers/me_provider.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/home_tour.dart';
import 'package:http/http.dart' as http;

import 'support/auth_fakes.dart';
import 'support/me_fakes.dart';

Future<void> _open(WidgetTester tester, FakeMeRepository repo) async {
  tester.view.physicalSize = const Size(354, 817);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  addTearDown(() => HomeTour.autoStart = false);
  final auth = controllerFor(
    MemoryCredentials()..supported = false,
    (http.Request _) async => apiResponse(sessionPayload()),
  );
  await auth.verifyCode('vy@example.com', '123456');
  final router = createAppRouter(initialLocation: RouteNames.home, auth: auth);
  addTearDown(router.dispose);
  HomeTour.autoStart = true;
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        authControllerProvider.overrideWithValue(auth),
        meRepositoryProvider.overrideWithValue(repo),
      ],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
}

Me _me({List<String> seen = const []}) => fakeMe().copyWith(toursSeen: seen);

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  testWidgets('a tour seen on this device stays closed when the server '
      'forgot it', (tester) async {
    final repo = FakeMeRepository(_me());
    await _open(tester, repo);
    await tester.tap(find.text('Bỏ qua'));
    await tester.pumpAndSettle();
    await tester.pumpWidget(const SizedBox());
    await _open(tester, FakeMeRepository(_me()));
    expect(find.text('Bỏ qua'), findsNothing);
  });

  test('/me carries the tours the account has seen', () {
    final me = Me.fromApi({
      'account': {
        'id': 'a',
        'tours_seen': ['main', mobileHomeTour],
      },
    });
    expect(me.toursSeen, ['main', mobileHomeTour]);
  });

  testWidgets('a seen tour does not open again', (tester) async {
    await _open(tester, FakeMeRepository(_me(seen: [mobileHomeTour])));
    expect(find.text('Bỏ qua'), findsNothing);
  });

  testWidgets('a web tour does not count as the mobile one', (tester) async {
    await _open(tester, FakeMeRepository(_me(seen: ['main'])));
    expect(find.text('Bỏ qua'), findsOneWidget);
  });

  testWidgets('skipping saves the tour for this account', (tester) async {
    final repo = FakeMeRepository(_me());
    await _open(tester, repo);
    await tester.tap(find.text('Bỏ qua'));
    await tester.pumpAndSettle();
    expect(repo.calls, contains('tour:$mobileHomeTour'));
  });

  testWidgets('a failed save does not block the app', (tester) async {
    final repo = FakeMeRepository(_me())..tourError = StateError('offline');
    await _open(tester, repo);
    await tester.tap(find.text('Bỏ qua'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text('Bỏ qua'), findsNothing);
  });

  testWidgets('no tour opens while the account cannot load', (tester) async {
    final repo = FakeMeRepository(_me())..fetchError = StateError('offline');
    await _open(tester, repo);
    expect(find.text('Bỏ qua'), findsNothing);
    expect(tester.takeException(), isNull);
  });
}
