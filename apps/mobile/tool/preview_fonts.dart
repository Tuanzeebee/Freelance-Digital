import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

/// Widget tests render with a placeholder font; the render tools load the
/// app's bundled fonts (pubspec `fonts:`) so previews match the device.
/// Call before mocking the `flutter/assets` channel.
Future<void> loadAppFonts(WidgetTester tester) => tester.runAsync(() async {
      const families = {
        'Inter': ['Regular', 'Medium', 'SemiBold', 'Bold', 'ExtraBold'],
        'PlusJakartaSans': [
          'Regular',
          'Medium',
          'SemiBold',
          'Bold',
          'ExtraBold'
        ],
        'JetBrainsMono': ['Regular', 'Medium'],
      };
      for (final MapEntry(key: family, value: files) in families.entries) {
        final loader = FontLoader(family);
        for (final file in files) {
          loader.addFont(rootBundle.load('assets/fonts/$family-$file.ttf'));
        }
        await loader.load();
      }
    });
