import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/network/network_status.dart';
import 'package:freelance_digital_mobile/features/auth/data/auth_session.dart';
import 'package:freelance_digital_mobile/shared/widgets/network_gate.dart';
import 'package:http/http.dart' as http;

import 'support/auth_fakes.dart';

class _Probe {
  bool online = false;
  int calls = 0;
  Future<bool> call() async {
    calls++;
    return online;
  }
}

Future<NetworkStatus> _open(
  WidgetTester tester,
  _Probe probe, {
  Size size = const Size(393, 852),
  double text = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  NetworkStatus.enabled = true;
  addTearDown(() => NetworkStatus.enabled = false);
  final status = NetworkStatus(probe: probe.call);
  addTearDown(status.dispose);
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.light(),
      home: NetworkGate(
        status: status,
        child: const Scaffold(body: Text('Trang chủ')),
      ),
    ),
  );
  await tester.pump();
  return status;
}

/// The retry timer must not outlive a test: come back online.
Future<void> _reconnect(
  WidgetTester tester,
  _Probe probe,
  NetworkStatus status,
) async {
  probe.online = true;
  await tester.pump(status.retryEvery);
  await tester.pump();
}

http.Response _offline(http.Request _) =>
    throw http.ClientException('no route');

void main() {
  testWidgets('offline at launch covers the app with a retry', (tester) async {
    final probe = _Probe();
    await _open(tester, probe);
    expect(find.text(offlineMessage), findsOneWidget);
    expect(find.text('Thử lại'), findsOneWidget);
    expect(find.text('Trang chủ'), findsOneWidget, reason: 'kept underneath');

    probe.online = true;
    await tester.tap(find.text('Thử lại'));
    await tester.pump();
    expect(find.text(offlineMessage), findsNothing);
  });

  testWidgets('while offline it checks again by itself', (tester) async {
    final probe = _Probe();
    final status = await _open(tester, probe);
    expect(probe.calls, 1);
    probe.online = true;
    await tester.pump(status.retryEvery);
    await tester.pump();
    expect(probe.calls, 2);
    expect(find.text(offlineMessage), findsNothing);
  });

  testWidgets('returning to the app checks the network', (tester) async {
    final probe = _Probe()..online = true;
    final status = await _open(tester, probe);
    expect(find.text(offlineMessage), findsNothing);
    probe.online = false;
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pump();
    expect(find.text(offlineMessage), findsOneWidget);
    await _reconnect(tester, probe, status);
  });

  test('a login without an answer checks the network', () async {
    final probe = _Probe();
    NetworkStatus.enabled = true;
    addTearDown(() => NetworkStatus.enabled = false);
    final saved = appNetwork.probe;
    appNetwork.probe = probe.call;
    addTearDown(() => appNetwork.probe = saved);
    final auth = controllerFor(MemoryCredentials(), (r) async => _offline(r));
    expect(await auth.sendCode('vy@example.com'), isFalse);
    await pumpEventQueue();
    expect(probe.calls, 1);
    expect(appNetwork.offline, isTrue);
    probe.online = true;
    await appNetwork.check();
  });

  test('an offline quick sign-in keeps the saved login', () async {
    final device = MemoryCredentials();
    final first = controllerFor(
      device,
      (_) async => apiResponse(sessionPayload()),
    );
    await first.verifyCode('vy@example.com', '123456');
    await first.enableBiometrics();

    final offline = controllerFor(device, (r) async => _offline(r));
    await offline.initialize();
    expect(await offline.quickSignIn(), isFalse);
    expect(offline.error, 'Không kết nối được Prova. Vui lòng kiểm tra mạng.');
    expect(offline.quickLoginEnabled, isTrue);
    expect(device.refreshToken, 'refresh-one');
    expect(device.accountJson, isNotNull);

    // The next launch still offers the quick login, and it works online.
    final online = controllerFor(
      device,
      (_) async => apiResponse(sessionPayload(token: 'refresh-two')),
    );
    await online.initialize();
    expect(online.remembered, isNotNull);
    expect(await online.quickSignIn(), isTrue);
    expect(device.refreshToken, 'refresh-two');
  });

  test('a token the server refuses still clears the saved login', () async {
    final device = MemoryCredentials();
    final first = controllerFor(
      device,
      (_) async => apiResponse(sessionPayload()),
    );
    await first.verifyCode('vy@example.com', '123456');
    await first.enableBiometrics();
    final refused = controllerFor(
      device,
      (_) async => http.Response(
        '{"success":false,"error":{"code":"TOKEN_INVALID","message":"x"}}',
        401,
        headers: {'content-type': 'application/json'},
      ),
    );
    await refused.initialize();
    expect(await refused.quickSignIn(), isFalse);
    expect(refused.quickLoginEnabled, isFalse);
    expect(device.refreshToken, isNull);
  });

  test('an offline refresh keeps the session', () async {
    var offline = false;
    final auth = controllerFor(
      MemoryCredentials()..supported = false,
      (r) async => offline ? _offline(r) : apiResponse(sessionPayload()),
    );
    await auth.verifyCode('vy@example.com', '123456');
    offline = true;
    expect(await auth.refresh(), isNull);
    expect(auth.session, isNotNull);
  });

  test('network failures carry their own code', () {
    const failure = AuthFailure('x', code: AuthFailure.networkCode);
    expect(failure.isNetwork, isTrue);
    expect(AuthFailure.cancelled.isNetwork, isFalse);
  });

  for (final size in const [Size(393, 852), Size(320, 640)]) {
    for (final text in const [1.0, 1.3]) {
      testWidgets('the notice fits ${size.width}x${size.height} at $text', (
        tester,
      ) async {
        final probe = _Probe();
        final status = await _open(tester, probe, size: size, text: text);
        expect(tester.takeException(), isNull);
        await _reconnect(tester, probe, status);
      });
    }
  }
}
