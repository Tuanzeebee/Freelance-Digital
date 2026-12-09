import 'package:flutter/material.dart';

import '../data/auth_controller.dart';
import 'widgets/auth_option_scaffold.dart';
import 'widgets/complete_sign_in.dart';
import 'widgets/login_reference_icon.dart';
import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/app_prefs.dart';

class SocialLoginScreen extends StatefulWidget {
  const SocialLoginScreen({super.key, this.initialProvider, this.auth});
  final String? initialProvider;
  final AuthController? auth;
  @override
  State<SocialLoginScreen> createState() => _SocialLoginScreenState();
}

class _SocialLoginScreenState extends State<SocialLoginScreen> {
  late String? _selected = widget.initialProvider;
  static const _providers = <(String, String, Rect)>[
    ('google', 'Google', Rect.fromLTWH(180, 1320, 49, 47)),
  ];

  @override
  Widget build(BuildContext context) => AuthOptionScaffold(
    page: AuthOptionPage.social,
    body: (context, scale) => Padding(
      padding: EdgeInsets.symmetric(horizontal: 9 * scale),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            tr('Đăng nhập nhanh', 'Quick sign-in'),
            style: authText(24, weight: FontWeight.w700, height: 1.2),
          ),
          SizedBox(height: 8 * scale),
          Text(
            tr(
              'Sử dụng tài khoản có sẵn để tiếp tục',
              'Use an existing account to continue',
            ),
            style: authText(
              14,
              color: AppColors.tone(
                const Color(0xFF7B8AA8),
                const Color(0xFF94A3B8),
              ),
            ),
          ),
          SizedBox(height: 34 * scale),
          for (int i = 0; i < _providers.length; i++) ...[
            if (i != 0) SizedBox(height: 14 * scale),
            Material(
              color: AppColors.surface,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14 * scale),
                side: BorderSide(
                  color: _selected == _providers[i].$1
                      ? const Color(0xFF005BFF)
                      : AppColors.tone(
                          const Color(0xFFE1E8F4),
                          const Color(0xFF1E293B),
                        ),
                ),
              ),
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: () {
                  setState(() => _selected = _providers[i].$1);
                  final auth = widget.auth;
                  if (auth != null && auth.privy.configured) {
                    runSignIn(context, auth, auth.signInWithGoogle);
                  } else {
                    authUnavailable(
                      context,
                      tr(
                        'Đăng nhập với ${_providers[i].$2} sẽ sớm khả dụng.',
                        'Sign-in with ${_providers[i].$2} is coming soon.',
                      ),
                    );
                  }
                },
                child: Padding(
                  padding: EdgeInsets.symmetric(
                    horizontal: 16 * scale,
                    vertical: 15 * scale,
                  ),
                  child: Row(
                    children: [
                      LoginReferenceIcon(
                        region: _providers[i].$3,
                        width: 33 * scale,
                        height: 33 * scale,
                      ),
                      SizedBox(width: 25 * scale),
                      Expanded(
                        child: Text(
                          tr(
                            'Đăng nhập với ${_providers[i].$2}',
                            'Sign in with ${_providers[i].$2}',
                          ),
                          style: authText(15, weight: FontWeight.w600),
                        ),
                      ),
                      Icon(
                        Icons.chevron_right_rounded,
                        color: AppColors.tone(
                          const Color(0xFF7585A2),
                          const Color(0xFF94A3B8),
                        ),
                        size: 22 * scale,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ],
      ),
    ),
  );
}
