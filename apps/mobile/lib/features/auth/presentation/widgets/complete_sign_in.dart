import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/router/route_names.dart';
import '../../data/auth_controller.dart';

Future<void> completeSignIn(BuildContext context, AuthController auth,
    {bool offerBiometrics = true}) async {
  if (auth.session == null) return;
  await auth.initialize();
  if (!context.mounted) return;
  if (offerBiometrics && auth.biometricAvailable && !auth.quickLoginEnabled) {
    final enable = await showDialog<bool>(
        context: context,
        builder: (dialogContext) => AlertDialog(
              title: const Text('Bật đăng nhập nhanh?'),
              content: const Text(
                  'Dùng vân tay hoặc Face ID đã đăng ký trên thiết bị này để đăng nhập lần sau. Prova không thu thập dữ liệu sinh trắc học của bạn.'),
              actions: [
                TextButton(
                    onPressed: () => Navigator.pop(dialogContext, false),
                    child: const Text('Để sau')),
                FilledButton(
                    onPressed: () => Navigator.pop(dialogContext, true),
                    child: const Text('Bật sinh trắc học')),
              ],
            ));
    if (enable == true) {
      final enabled = await auth.enableBiometrics();
      if (!context.mounted) return;
      if (!enabled && auth.error != null) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(auth.error!)));
      }
    }
  }
  if (context.mounted && auth.session != null) context.go(RouteNames.home);
}
