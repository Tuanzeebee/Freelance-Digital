import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';

import 'auth_gate_test.dart' show gateway, open, where;
import 'support/auth_fakes.dart';

void main() {
  test('a successful email sign-in marks the intro as seen', () async {
    final device = MemoryCredentials()..supported = false;
    final auth = controllerFor(device, gateway());
    await auth.initialize();
    expect(auth.introSeen, isFalse);

    expect(await auth.verifyCode('vy@example.com', '123456'), isTrue);

    expect(auth.introSeen, isTrue);
    expect(device.introSeen, isTrue);
  });

  test('sign-out keeps the intro seen', () async {
    final device = MemoryCredentials()..supported = false;
    final auth = controllerFor(device, gateway());
    await auth.initialize();
    await auth.verifyCode('vy@example.com', '123456');

    await auth.signOut();

    expect(device.introSeen, isTrue);
  });

  testWidgets('onboarding opens login once the intro was seen', (tester) async {
    final device = MemoryCredentials()
      ..supported = false
      ..introSeen = true;
    final router = await open(
      tester,
      controllerFor(device, gateway()),
      RouteNames.onboarding,
    );
    expect(where(router), RouteNames.login);
  });

  testWidgets('first launch shows the onboarding intro', (tester) async {
    final device = MemoryCredentials()..supported = false;
    final router = await open(
      tester,
      controllerFor(device, gateway()),
      RouteNames.onboarding,
    );
    expect(where(router), RouteNames.onboarding);
  });
}
