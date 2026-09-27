import 'package:flutter/material.dart';

import 'core/config/theme/app_theme.dart';
import 'core/router/app_router.dart';

/// Root widget of the Prova mobile app.
class ProvaApp extends StatelessWidget {
  const ProvaApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp.router(
      title: 'Prova',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(),
      routerConfig: appRouter,
    );
  }
}
