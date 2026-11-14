import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/features/auth/data/device_credentials.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
    'Native token storage enforces strong biometric protection per operation',
    () async {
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
      final device = SecureDeviceCredentials();
      await device.writeAccount('{"display_name":"Illustrative"}');
      await device.saveRefreshToken('test-token');
      await device.unlockRefreshToken();
      final metadata = calls[0].arguments['options'] as Map;
      expect(metadata['storageNamespace'], 'prova_login_metadata');
      for (final call in calls.skip(1)) {
        final options = call.arguments['options'] as Map;
        expect(options['storageNamespace'], 'prova_login_biometric');
        expect(options['enforceBiometrics'], 'true');
        expect(options['requireBiometricsPerOperation'], 'true');
        expect(options['biometricType'], 'strongBiometricOnly');
        expect(options['resetOnError'], 'false');
      }
    },
  );
}
