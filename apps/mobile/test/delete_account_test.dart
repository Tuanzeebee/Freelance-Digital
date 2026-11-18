import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/core/providers/core_providers.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/auth/data/auth_controller.dart';
import 'package:freelance_digital_mobile/features/auth/providers/me_provider.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;

import 'support/auth_fakes.dart';
import 'support/me_fakes.dart';

const _delete = 'Xoá tài khoản';

Future<(AuthController, MemoryCredentials)> _signedIn() async {
  final device = MemoryCredentials()..supported = false;
  final auth = controllerFor(
    device,
    (http.Request _) async => apiResponse(sessionPayload()),
  );
  await auth.verifyCode('vy@example.com', '123456');
  return (auth, device);
}

Future<GoRouter> _open(
  WidgetTester tester,
  AuthController auth,
  FakeMeRepository repo, {
  Size size = const Size(393, 852),
  double text = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final router = createAppRouter(
    initialLocation: RouteNames.settingsDelete,
    auth: auth,
  );
  addTearDown(router.dispose);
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
  return router;
}

FilledButton _button(WidgetTester tester) =>
    tester.widget(find.widgetWithText(FilledButton, _delete));

Future<void> _type(WidgetTester tester, String value) async {
  await tester.enterText(find.byType(TextField), value);
  await tester.pump();
}

Future<void> _tapDelete(WidgetTester tester) async {
  final button = find.widgetWithText(FilledButton, _delete);
  await tester.ensureVisible(button);
  await tester.pumpAndSettle();
  await tester.tap(button);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('the screen states what happens before anything is sent', (
    tester,
  ) async {
    final (auth, _) = await _signedIn();
    await _open(tester, auth, FakeMeRepository());
    expect(find.text('Dữ liệu sẽ bị xoá'), findsOneWidget);
    expect(find.text('Dữ liệu được giữ lại'), findsOneWidget);
    expect(find.textContaining('sau 30 ngày'), findsOneWidget);
    expect(find.textContaining('đang chạy'), findsOneWidget);
  });

  testWidgets('a wrong email cannot be sent', (tester) async {
    final (auth, _) = await _signedIn();
    final repo = FakeMeRepository();
    await _open(tester, auth, repo);
    expect(_button(tester).onPressed, isNull);
    await _type(tester, 'other@example.com');
    expect(_button(tester).onPressed, isNull);
    expect(repo.calls.where((c) => c.startsWith('deletion')), isEmpty);
    await _type(tester, ' VY@example.com ');
    expect(_button(tester).onPressed, isNotNull);
  });

  testWidgets('success clears the session and returns to login', (
    tester,
  ) async {
    final (auth, device) = await _signedIn();
    device.accountJson = '{}';
    device.refreshToken = 'saved';
    final repo = FakeMeRepository();
    final router = await _open(tester, auth, repo);
    await _type(tester, 'vy@example.com');
    await _tapDelete(tester);
    expect(repo.calls, contains('deletion:vy@example.com'));
    expect(auth.session, isNull);
    expect(device.refreshToken, isNull);
    expect(
      router.routerDelegate.currentConfiguration.uri.path,
      RouteNames.login,
    );
    expect(find.textContaining('19/12/2026'), findsOneWidget);
  });

  testWidgets('a refused request keeps the session', (tester) async {
    final (auth, _) = await _signedIn();
    final repo = FakeMeRepository()
      ..deletionError = const ApiException(
        status: 403,
        code: 'STAFF_ACCOUNT',
        message: 'Tài khoản nhân sự không tự xoá được.',
      );
    await _open(tester, auth, repo);
    await _type(tester, 'vy@example.com');
    await _tapDelete(tester);
    expect(auth.session, isNotNull);
    expect(find.text('Tài khoản nhân sự không tự xoá được.'), findsOneWidget);
  });

  for (final size in const [Size(393, 852), Size(320, 640)]) {
    for (final text in const [1.0, 1.3]) {
      testWidgets('fits ${size.width}x${size.height} at $text', (tester) async {
        final (auth, _) = await _signedIn();
        await _open(tester, auth, FakeMeRepository(), size: size, text: text);
        expect(tester.takeException(), isNull);
      });
    }
  }
}
