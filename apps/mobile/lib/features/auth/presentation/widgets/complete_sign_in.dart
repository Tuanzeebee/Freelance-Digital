import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/network/api_exception.dart';
import '../../../../core/router/route_names.dart';
import '../../data/auth_controller.dart';
import '../../providers/me_provider.dart';
import 'auth_option_scaffold.dart';
import '../../../../core/config/app_prefs.dart';

Future<void> completeSignIn(
  BuildContext context,
  AuthController auth, {
  bool offerBiometrics = true,
}) async {
  if (auth.session == null) return;
  await auth.initialize();
  if (!context.mounted) return;
  // Asked on the home screen, once terms and onboarding are done.
  _offerQuickLogin =
      offerBiometrics && auth.biometricAvailable && !auth.quickLoginEnabled;
  if (context.mounted) await enterApp(context, auth);
}

bool _offerQuickLogin = false;

/// After a fresh sign-in, offers fingerprint sign-in once the account is in
/// the app.
Future<void> offerQuickLogin(BuildContext context, AuthController auth) async {
  if (!_offerQuickLogin) return;
  _offerQuickLogin = false;
  if (auth.session == null || auth.quickLoginEnabled) return;
  {
    final enable = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(tr('Bật đăng nhập nhanh?', 'Turn on quick sign-in?')),
        content: Text(
          tr(
            'Dùng vân tay hoặc Face ID đã đăng ký trên thiết bị này để đăng nhập lần sau. Prova không thu thập dữ liệu sinh trắc học của bạn.',
            'Use the fingerprint or Face ID set up on this device to sign in next time. Prova does not collect your biometric data.',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: Text(tr('Để sau', 'Not now')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: Text(tr('Bật sinh trắc học', 'Turn on biometrics')),
          ),
        ],
      ),
    );
    if (enable == true) {
      final enabled = await auth.enableBiometrics();
      if (!context.mounted) return;
      if (!enabled && auth.error != null) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(auth.error!)));
      }
    }
  }
}

/// Home once the account has finished onboarding. Answers chosen before
/// sign-in are saved first; without them the onboarding steps open.
Future<void> enterApp(BuildContext context, AuthController auth) async {
  if (auth.session == null) return;
  var route = RouteNames.home;
  if (auth.api.configured) {
    final container = ProviderScope.containerOf(context, listen: false);
    final account = container.read(currentMeProvider.notifier);
    final pending = container.read(pendingOnboardingProvider.notifier);
    final me = await account.reload();
    // An account that did not load keeps the answers for the next sign-in.
    final draft = me == null ? null : pending.take();
    if (me != null && me.onboardingCompletedAt == null) {
      if (draft == null) {
        route = RouteNames.onboardingRole;
      } else {
        try {
          await container.read(meRepositoryProvider).completeOnboarding(draft);
          await auth.refresh(); // the access token carries the new roles
          await account.reload();
        } on ApiException catch (e) {
          pending.hold(draft); // retried at the next sign-in
          if (context.mounted) {
            ScaffoldMessenger.of(
              context,
            ).showSnackBar(SnackBar(content: Text(e.message)));
          }
        }
      }
    }
  }
  if (context.mounted && auth.session != null) context.go(route);
}

/// Runs a one-tap sign-in (Google, wallet). A TOTP account continues on the
/// code step of the email screen; a closed sheet shows nothing.
Future<void> runSignIn(
  BuildContext context,
  AuthController auth,
  Future<bool> Function() signIn,
) async {
  if (auth.busy) return;
  final signedIn = await signIn();
  if (!context.mounted) return;
  if (signedIn) {
    await completeSignIn(context, auth);
  } else if (auth.needsMfa) {
    context.push(RouteNames.loginMfa);
  } else if (auth.error != null) {
    authUnavailable(context, auth.error!);
  }
}
