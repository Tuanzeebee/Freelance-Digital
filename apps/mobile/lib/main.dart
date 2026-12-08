import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'dart:async';

import 'app.dart';
import 'core/config/app_config.dart';
import 'core/config/app_prefs.dart';
import 'core/network/network_status.dart';
import 'features/auth/presentation/accept_terms_screen.dart';
import 'core/push/phone_push.dart';
import 'core/router/app_router.dart';
import 'features/auth/data/auth_controller.dart';
import 'features/inbox/data/inbox_preview.dart';
import 'features/home/presentation/widgets/home_tour.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Before anything reads `mobileAuth`/`appRouter`: Privy only starts on
  // Android 9+ (AppConfig.privyConfigured).
  AppConfig.deviceSdk = await androidSdk();
  await AppPrefs.load();
  // Show the bundled text and icon font licences on Flutter's licences page.
  LicenseRegistry.addLicense(() async* {
    for (final font in ['inter', 'plusjakartasans', 'jetbrainsmono']) {
      yield LicenseEntryWithLineBreaks([
        font,
      ], await rootBundle.loadString('assets/fonts/OFL-$font.txt'));
    }
    yield LicenseEntryWithLineBreaks([
      'lucide-static',
    ], await rootBundle.loadString('assets/fonts/LICENSE-lucide.txt'));
  });
  HomeTour.autoStart = true;
  ApiInbox.realtime = true;
  NetworkStatus.enabled = true;
  appNetwork.probe = NetworkStatus.socketProbe(
    AppConfig.fromEnvironment().apiOrigin,
  );
  runApp(const ProviderScope(child: TermsGate(child: ProvaApp())));
  unawaited(PhonePush.start(mobileAuth, appRouter));
}

/// API level from MainActivity; 0 when the channel fails (no Privy, safe).
Future<int?> androidSdk() async {
  if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return null;
  try {
    return await const MethodChannel(
          'prova/device',
        ).invokeMethod<int>('sdkInt') ??
        0;
  } on Object {
    return 0;
  }
}
