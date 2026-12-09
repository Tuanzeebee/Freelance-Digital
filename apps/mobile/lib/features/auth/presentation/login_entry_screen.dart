import 'package:flutter/material.dart';

import '../../../core/config/theme/app_colors.dart';
import '../data/auth_controller.dart';
import 'login_screen.dart';
import 'quick_login_screen.dart';
import '../../../core/config/app_prefs.dart';

/// Cold start reads display metadata only; no native biometric prompt on launch.
class LoginEntryScreen extends StatefulWidget {
  const LoginEntryScreen({
    super.key,
    required this.auth,
    this.chooseMethod = false,
  });
  final AuthController auth;
  final bool chooseMethod;
  @override
  State<LoginEntryScreen> createState() => _LoginEntryScreenState();
}

class _LoginEntryScreenState extends State<LoginEntryScreen> {
  late final _loaded = widget.auth.initialize();
  @override
  Widget build(BuildContext context) => widget.auth.ready
      ? _content()
      : FutureBuilder<void>(
          future: _loaded,
          builder: (context, snapshot) {
            if (snapshot.connectionState != ConnectionState.done) {
              return Scaffold(
                backgroundColor: AppColors.darkBgStart,
                body: Center(
                  child: CircularProgressIndicator(
                    semanticsLabel: tr(
                      'Đang tải tài khoản đã lưu',
                      'Loading your saved account',
                    ),
                  ),
                ),
              );
            }
            return _content();
          },
        );

  Widget _content() {
    final account = widget.auth.remembered;
    return !widget.chooseMethod && account != null
        ? QuickLoginScreen(auth: widget.auth, account: account)
        : LoginScreen(auth: widget.auth);
  }
}
