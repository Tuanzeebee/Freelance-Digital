import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'core/config/theme/app_theme.dart';
import 'core/network/network_status.dart';
import 'core/router/app_router.dart';
import 'features/inbox/presentation/call_layer.dart';
import 'shared/widgets/network_gate.dart';

/// Root widget of the Prova mobile app.
class ProvaApp extends StatelessWidget {
  const ProvaApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp.router(
      title: 'Prova',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(),
      // Built-in widgets (date picker, text selection menu) in Vietnamese,
      // like the rest of the app.
      locale: const Locale('vi'),
      supportedLocales: const [Locale('vi')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      routerConfig: appRouter,
      builder: (context, child) => NetworkGate(
        status: appNetwork,
        child: CallLayer(child: child!),
      ),
    );
  }
}
