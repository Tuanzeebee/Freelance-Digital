import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/auth/data/me.dart';
import 'package:freelance_digital_mobile/features/auth/presentation/accept_terms_screen.dart';
import 'package:http/http.dart' as http;

import 'support/auth_fakes.dart';
import 'support/me_fakes.dart';

Map<String, Object?> _account([Map<String, Object?> extra = const {}]) => {
  'account': {'id': 'a1', 'email': 'vy@example.com', ...extra},
};

void main() {
  testWidgets('the email and code fields start empty, without sample text', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(393, 852);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final router = createAppRouter(initialLocation: RouteNames.loginEmail);
    addTearDown(router.dispose);
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp.router(
          theme: AppTheme.light(),
          routerConfig: router,
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.textContaining('@example.com'), findsNothing);
    final email = tester.widget<TextField>(
      find.descendant(
        of: find.byKey(const Key('auth-email')),
        matching: find.byType(TextField),
      ),
    );
    expect(email.controller?.text ?? '', isEmpty);
    expect(email.decoration?.hintText, isNull);
    for (var i = 0; i < 6; i++) {
      final box = find.descendant(
        of: find.byKey(Key('auth-otp-$i')),
        matching: find.byType(TextField),
      );
      if (box.evaluate().isEmpty) continue;
      expect(tester.widget<TextField>(box).decoration?.hintText, isNull);
    }
  });

  test('a server without terms records is not gated', () {
    final old = Me.fromApi(_account());
    final current = Me.fromApi(_account({'terms_accepted_version': ''}));
    expect(old.termsSupported, isFalse);
    expect(current.termsSupported, isTrue);

    final auth = controllerFor(
      MemoryCredentials(),
      (http.Request _) async => apiResponse(sessionPayload()),
    );
    syncTermsGate(auth, AsyncData(old));
    expect(auth.termsRequired, isFalse);
    syncTermsGate(auth, AsyncData(current));
    expect(auth.termsRequired, isTrue);
    syncTermsGate(
      auth,
      AsyncData(fakeMe().copyWith(termsAcceptedVersion: platformTermsVersion)),
    );
    expect(auth.termsRequired, isFalse);
  });
}
