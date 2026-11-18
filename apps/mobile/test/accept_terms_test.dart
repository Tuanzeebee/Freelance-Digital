import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/core/providers/core_providers.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/auth/data/auth_controller.dart';
import 'package:freelance_digital_mobile/features/auth/data/me.dart';
import 'package:freelance_digital_mobile/features/auth/presentation/accept_terms_screen.dart';
import 'package:freelance_digital_mobile/features/auth/providers/me_provider.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;

import 'support/auth_fakes.dart';
import 'support/me_fakes.dart';

const _accept = 'Đồng ý và tiếp tục';

Future<AuthController> _signedIn() async {
  final auth = controllerFor(
    MemoryCredentials()..supported = false,
    (http.Request _) async => apiResponse(sessionPayload()),
  );
  await auth.verifyCode('vy@example.com', '123456');
  return auth;
}

Future<GoRouter> _open(
  WidgetTester tester,
  AuthController auth,
  FakeMeRepository repo, {
  String path = RouteNames.marketplace,
  Size size = const Size(393, 852),
  double text = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final router = createAppRouter(initialLocation: path, auth: auth);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        authControllerProvider.overrideWithValue(auth),
        meRepositoryProvider.overrideWithValue(repo),
      ],
      child: MaterialApp.router(
        theme: AppTheme.light(),
        routerConfig: router,
        builder: (_, child) => TermsGate(child: child!),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return router;
}

String _where(GoRouter router) =>
    router.routerDelegate.currentConfiguration.uri.path;

FilledButton _button(WidgetTester tester) =>
    tester.widget(find.widgetWithText(FilledButton, _accept));

Future<void> _agree(WidgetTester tester) async {
  await tester.ensureVisible(find.byType(CheckboxListTile));
  await tester.pumpAndSettle();
  await tester.tap(find.byType(CheckboxListTile));
  await tester.pumpAndSettle();
  await tester.ensureVisible(find.text(_accept));
  await tester.pumpAndSettle();
  await tester.tap(find.text(_accept));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('every signed-in route waits for acceptance, with no way out', (
    tester,
  ) async {
    final router = await _open(tester, await _signedIn(), FakeMeRepository());
    expect(_where(router), RouteNames.termsAccept);
    router.go(RouteNames.home);
    await tester.pumpAndSettle();
    expect(_where(router), RouteNames.termsAccept);
    expect(find.byType(BackButton), findsNothing);
    expect(find.byTooltip('Quay lại'), findsNothing);
    expect(find.text('Đăng xuất'), findsOneWidget);
    expect(find.text('Điều khoản sử dụng'), findsOneWidget);
    expect(find.text('Chính sách bảo mật'), findsOneWidget);
  });

  testWidgets('accepting saves the version and returns to the destination', (
    tester,
  ) async {
    final repo = FakeMeRepository();
    final router = await _open(tester, await _signedIn(), repo);
    expect(_button(tester).onPressed, isNull);
    await _agree(tester);
    expect(repo.calls, contains('terms:$platformTermsVersion'));
    expect(_where(router), RouteNames.marketplace);
  });

  testWidgets('a failed save keeps the app locked', (tester) async {
    final repo = FakeMeRepository()
      ..termsError = const ApiException(
        status: 0,
        code: 'NETWORK_ERROR',
        message: 'Không có kết nối mạng.',
      );
    final router = await _open(tester, await _signedIn(), repo);
    await _agree(tester);
    expect(find.text('Không có kết nối mạng.'), findsOneWidget);
    expect(_where(router), RouteNames.termsAccept);
    router.go(RouteNames.home);
    await tester.pumpAndSettle();
    expect(_where(router), RouteNames.termsAccept);
  });

  testWidgets('an account on the current version is not stopped', (
    tester,
  ) async {
    final repo = FakeMeRepository(fakeMe(terms: platformTermsVersion));
    final router = await _open(tester, await _signedIn(), repo);
    expect(_where(router), RouteNames.marketplace);
  });

  testWidgets('an older accepted version must accept again', (tester) async {
    final repo = FakeMeRepository(fakeMe(terms: '2020-01'));
    final router = await _open(tester, await _signedIn(), repo);
    expect(_where(router), RouteNames.termsAccept);
  });

  testWidgets('signing out from the terms screen goes to login', (
    tester,
  ) async {
    final router = await _open(tester, await _signedIn(), FakeMeRepository());
    await tester.ensureVisible(find.text('Đăng xuất'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Đăng xuất'));
    await tester.pumpAndSettle();
    expect(_where(router), RouteNames.login);
  });

  test('an unusable return address falls back to home', () async {
    final auth = await _signedIn();
    for (final from in ['https://evil.example', '//evil.example', '']) {
      final uri = Uri(
        path: RouteNames.termsAccept,
        queryParameters: {'from': from},
      );
      expect(authRedirect(auth, uri), RouteNames.home);
    }
  });

  for (final size in const [Size(393, 852), Size(320, 640)]) {
    for (final text in const [1.0, 1.3]) {
      testWidgets('terms fit ${size.width}x${size.height} at $text', (
        tester,
      ) async {
        await _open(
          tester,
          await _signedIn(),
          FakeMeRepository(),
          size: size,
          text: text,
        );
        expect(find.byType(AcceptTermsScreen), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }
  }
}
