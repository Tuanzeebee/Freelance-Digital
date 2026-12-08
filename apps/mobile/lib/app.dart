import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:go_router/go_router.dart';

import 'core/config/app_prefs.dart';
import 'core/config/theme/app_theme.dart';
import 'core/network/network_status.dart';
import 'core/router/app_router.dart';
import 'features/inbox/presentation/call_layer.dart';
import 'shared/widgets/network_gate.dart';

/// Root widget of the Prova mobile app.
class ProvaApp extends StatefulWidget {
  const ProvaApp({super.key, this.router});

  /// Tests pass their own; the app uses [appRouter].
  final GoRouter? router;

  @override
  State<ProvaApp> createState() => _ProvaAppState();
}

class _ProvaAppState extends State<ProvaApp> with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    AppPrefs.changes.addListener(_changed);
  }

  @override
  void dispose() {
    AppPrefs.changes.removeListener(_changed);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangePlatformBrightness() => AppPrefs.refresh();

  /// Language and colours are read without a BuildContext (`tr`,
  /// `AppColors`), so every widget builds again; state is kept.
  void _changed() {
    setState(() {});
    void rebuild(Element element) {
      element.markNeedsBuild();
      element.visitChildren(rebuild);
    }

    (context as Element).visitChildren(rebuild);
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp.router(
      title: 'Prova',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(),
      darkTheme: AppTheme.dark(),
      themeMode: AppPrefs.dark ? ThemeMode.dark : ThemeMode.light,
      // Built-in widgets (date picker, text selection menu) follow the
      // app's language.
      locale: Locale(AppPrefs.english ? 'en' : 'vi'),
      supportedLocales: const [Locale('vi'), Locale('en')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      routerConfig: widget.router ?? appRouter,
      builder: (context, child) => NetworkGate(
        status: appNetwork,
        child: CallLayer(child: child!),
      ),
    );
  }
}
