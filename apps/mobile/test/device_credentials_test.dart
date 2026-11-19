import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/features/auth/data/auth_session.dart';
import 'package:freelance_digital_mobile/features/auth/data/device_credentials.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test('Native token storage enforces strong biometric protection', () async {
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    addTearDown(() => debugDefaultTargetPlatformOverride = null);
    const channel = MethodChannel(
      'plugins.it_nomads.com/flutter_secure_storage',
    );
    final calls = <MethodCall>[];
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
          calls.add(call);
          return null;
        });
    addTearDown(
      () => TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, null),
    );
    final device = SecureDeviceCredentials(confirm: () async => true);
    await device.writeAccount('{"display_name":"Illustrative"}');
    await device.unlockRefreshToken();
    await device.saveRefreshToken('test-token');
    final metadata = calls[0].arguments['options'] as Map;
    expect(metadata['storageNamespace'], 'prova_login_metadata');
    for (final call in calls.skip(1)) {
      final options = call.arguments['options'] as Map;
      expect(options['storageNamespace'], 'prova_login_biometric');
      expect(options['enforceBiometrics'], 'true');
      // One fingerprint per sign-in: the unlocked key serves the rotation
      // write (ADR-044, amended 19/11/2026).
      expect(options['requireBiometricsPerOperation'], 'false');
      expect(options['biometricType'], 'strongBiometricOnly');
      expect(options['resetOnError'], 'false');
    }
  });

  test(
    'a second sign-in in the same run asks for the fingerprint first',
    () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      addTearDown(() => debugDefaultTargetPlatformOverride = null);
      const channel = MethodChannel(
        'plugins.it_nomads.com/flutter_secure_storage',
      );
      final reads = <MethodCall>[];
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, (call) async {
            if (call.method == 'read') reads.add(call);
            return 'token';
          });
      addTearDown(
        () => TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
            .setMockMethodCallHandler(channel, null),
      );
      var asked = 0;
      var allow = true;
      final device = SecureDeviceCredentials(
        confirm: () async {
          asked++;
          return allow;
        },
      );
      expect(await device.unlockRefreshToken(), 'token');
      expect(asked, 0, reason: 'the Keystore asks on the first read');
      expect(await device.unlockRefreshToken(), 'token');
      expect(asked, 1);
      allow = false;
      await expectLater(
        device.unlockRefreshToken(),
        throwsA(isA<AuthFailure>()),
      );
      expect(asked, 2);
      expect(reads, hasLength(2), reason: 'a refused prompt reads nothing');
    },
  );
}
