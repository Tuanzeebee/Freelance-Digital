import 'package:flutter/material.dart';

import 'core/config/theme/app_theme.dart';
import 'core/router/app_router.dart';

/// Root widget of the FDASmart mobile app.
class FdaSmartApp extends StatelessWidget {
  const FdaSmartApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp.router(
      title: 'FDASmart',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(),
      routerConfig: appRouter,
    );
  }
}
