import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../shared/media/open_url.dart';
import '../../../shared/widgets/store_purchase_notice.dart';
import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../data/auth_controller.dart';
import 'widgets/auth_option_scaffold.dart' show authUnavailable;
import 'widgets/complete_sign_in.dart';
import 'widgets/login_reference_icon.dart';
import '../../../core/config/app_prefs.dart';

/// Native login selector measured inside the phone frame at 384 × 784.
class LoginScreen extends StatelessWidget {
  const LoginScreen({super.key, this.auth});

  /// Null or without a backend: the demo, which keeps "Xem trước Prova".
  final AuthController? auth;

  TextStyle _text(
    double size, {
    Color? color,
    FontWeight weight = FontWeight.w400,
    double height = 1.3,
  }) => AppTypography.sized(size).copyWith(
    color:
        color ??
        AppColors.tone(const Color(0xFF07172F), const Color(0xFFF1F5F9)),
    fontWeight: weight,
    height: height,
  );

  void _openWallet(BuildContext context, [String? provider]) {
    context.push(
      Uri(
        path: RouteNames.loginWallet,
        queryParameters: provider == null ? null : {'provider': provider},
      ).toString(),
    );
  }

  @override
  Widget build(BuildContext context) => AnnotatedRegion<SystemUiOverlayStyle>(
    value: SystemUiOverlayStyle.light.copyWith(
      statusBarColor: Colors.transparent,
      systemNavigationBarColor: AppColors.tone(
        const Color(0xFFFAFCFF),
        const Color(0xFF020617),
      ),
      systemNavigationBarIconBrightness: Brightness.dark,
    ),
    child: Scaffold(
      backgroundColor: const Color(0xFF001126),
      body: LayoutBuilder(
        builder: (context, constraints) {
          final insets = MediaQuery.paddingOf(context);
          final width = math.min(
            430.0,
            constraints.maxWidth - insets.horizontal,
          );
          final scale = width / 384;
          final textScale = math.max(
            1.0,
            MediaQuery.textScalerOf(context).scale(1),
          );
          final topInset = math.max(0.0, insets.top - 46 * scale);
          final headerHeight = (277 + 70 * (textScale - 1)) * scale + topInset;
          final panelHeight = math.max(
            0.0,
            constraints.maxHeight - headerHeight,
          );
          return Stack(
            fit: StackFit.expand,
            children: [
              Positioned(
                top: 15 * scale,
                left: 0,
                right: 0,
                child: Image.asset(
                  'assets/images/backgroundlogin.png',
                  fit: BoxFit.fitWidth,
                  excludeFromSemantics: true,
                ),
              ),
              SingleChildScrollView(
                padding: EdgeInsets.only(
                  left: insets.left,
                  right: insets.right,
                ),
                child: Align(
                  alignment: Alignment.topCenter,
                  child: SizedBox(
                    width: width,
                    child: Column(
                      children: [
                        SizedBox(
                          height: headerHeight,
                          child: Stack(
                            children: [
                              Positioned(
                                top: 75.5 * scale + topInset,
                                left: 20 * scale,
                                right: 20 * scale,
                                child: Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    LoginReferenceIcon(
                                      region: const Rect.fromLTWH(
                                        128,
                                        201,
                                        74,
                                        91,
                                      ),
                                      width: 37 * scale,
                                      height: 45.5 * scale,
                                    ),
                                    SizedBox(width: 14 * scale),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            'Prova',
                                            style: _text(
                                              29,
                                              color: Colors.white,
                                              weight: FontWeight.w700,
                                              height: 1.2,
                                            ),
                                          ),
                                          SizedBox(height: 6 * scale),
                                          Text(
                                            'Freelance Digital Assets\non Blockchain',
                                            style: _text(
                                              13,
                                              color: const Color(0xFFC4CEE0),
                                              height: 1.22,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              Positioned(
                                left: 20 * scale,
                                right: 20 * scale,
                                bottom: 18 * scale,
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      tr(
                                        'Chọn cách đăng nhập',
                                        'Choose how to sign in',
                                      ),
                                      style: _text(
                                        23,
                                        color: Colors.white,
                                        weight: FontWeight.w700,
                                        height: 1.25,
                                      ),
                                    ),
                                    SizedBox(height: 5 * scale),
                                    Text(
                                      tr(
                                        'Tiếp tục với phương thức phù hợp cho bạn',
                                        'Continue with the method that suits you',
                                      ),
                                      style: _text(
                                        13.5,
                                        color: const Color(0xFFC4CEE0),
                                        height: 1.35,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                        Container(
                          key: const Key('login-methods-panel'),
                          constraints: BoxConstraints(minHeight: panelHeight),
                          decoration: BoxDecoration(
                            color: AppColors.tone(
                              const Color(0xFFFAFCFF),
                              const Color(0xFF020617),
                            ),
                            borderRadius: BorderRadius.vertical(
                              top: Radius.circular(28 * scale),
                            ),
                          ),
                          padding: EdgeInsets.fromLTRB(
                            16 * scale,
                            25 * scale,
                            16 * scale,
                            math.max(24 * scale, insets.bottom + 8 * scale),
                          ),
                          child: Column(
                            children: [
                              _card(
                                context,
                                scale,
                                key: const Key('login-email-card'),
                                title: tr(
                                  'Đăng nhập bằng Email',
                                  'Sign in with email',
                                ),
                                subtitle: tr(
                                  'Nhận mã OTP qua email',
                                  'Get a code by email',
                                ),
                                leading: LoginReferenceIcon(
                                  region: const Rect.fromLTWH(
                                    151,
                                    688,
                                    106,
                                    106,
                                  ),
                                  width: 53 * scale,
                                  height: 53 * scale,
                                ),
                                onTap: () =>
                                    context.push(RouteNames.loginEmail),
                              ),
                              SizedBox(height: 14 * scale),
                              if (!storeBuildOf(context)) ...[
                                _card(
                                  context,
                                  scale,
                                  title: tr(
                                    'Đăng nhập bằng Ví',
                                    'Sign in with a wallet',
                                  ),
                                  subtitle: 'Core.app, MetaMask, OKX Wallet',
                                  leading: LoginReferenceIcon(
                                    region: const Rect.fromLTWH(
                                      151,
                                      885,
                                      106,
                                      106,
                                    ),
                                    width: 53 * scale,
                                    height: 53 * scale,
                                  ),
                                  onTap: () => _openWallet(context),
                                  providers: [
                                    _walletProvider(
                                      context,
                                      scale,
                                      'Core.app',
                                      'core',
                                      const Rect.fromLTWH(180, 1025, 49, 48),
                                    ),
                                    _walletProvider(
                                      context,
                                      scale,
                                      'MetaMask',
                                      'metamask',
                                      const Rect.fromLTWH(404, 1027, 47, 45),
                                    ),
                                    _walletProvider(
                                      context,
                                      scale,
                                      'OKX',
                                      'okx',
                                      const Rect.fromLTWH(633, 1025, 51, 48),
                                    ),
                                  ],
                                ),
                                SizedBox(height: 14 * scale),
                              ],
                              // Privy Flutter has no GitHub OAuth (ADR-045);
                              // phones below Android 9 cannot run Privy.
                              if (auth?.api.configured != true ||
                                  auth!.privy.configured)
                                SizedBox(
                                  width: double.infinity,
                                  child: _socialButton(
                                    context,
                                    scale,
                                    'Google',
                                    const Rect.fromLTWH(180, 1320, 49, 47),
                                  ),
                                ),
                              if (auth?.api.configured != true) ...[
                                SizedBox(height: 8 * scale),
                                TextButton(
                                  onPressed: () => context.go(RouteNames.home),
                                  child: Text(
                                    tr('Xem trước Prova', 'Preview Prova'),
                                  ),
                                ),
                              ],
                              SizedBox(height: 8 * scale),
                              Padding(
                                padding: EdgeInsets.symmetric(
                                  horizontal: 35 * scale,
                                ),
                                child: Row(
                                  children: [
                                    Expanded(
                                      child: Divider(
                                        color: AppColors.tone(
                                          const Color(0xFFDDE6F4),
                                          const Color(0xFF1E293B),
                                        ),
                                      ),
                                    ),
                                    Container(
                                      margin: EdgeInsets.symmetric(
                                        horizontal: 10 * scale,
                                      ),
                                      width: 30 * scale,
                                      height: 30 * scale,
                                      decoration: BoxDecoration(
                                        color: AppColors.tone(
                                          const Color(0xFFEDF4FF),
                                          const Color(0xFF10204A),
                                        ),
                                        shape: BoxShape.circle,
                                      ),
                                      child: Icon(
                                        Icons.shield_outlined,
                                        color: const Color(0xFF0067FF),
                                        size: 18 * scale,
                                      ),
                                    ),
                                    Expanded(
                                      child: Divider(
                                        color: AppColors.tone(
                                          const Color(0xFFDDE6F4),
                                          const Color(0xFF1E293B),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              SizedBox(height: 5 * scale),
                              Text.rich(
                                key: const Key('login-legal'),
                                TextSpan(
                                  children: [
                                    TextSpan(
                                      text: tr(
                                        'Bằng việc tiếp tục, bạn đồng ý với\n',
                                        'By continuing, you agree to Prova’s\n',
                                      ),
                                    ),
                                    legalLinkSpan(
                                      context,
                                      tr('Điều khoản', 'Terms'),
                                      LegalPage.terms,
                                      _text(
                                        11,
                                        color: const Color(0xFF0067FF),
                                        weight: FontWeight.w600,
                                      ),
                                    ),
                                    TextSpan(text: tr(' và ', ' and ')),
                                    legalLinkSpan(
                                      context,
                                      tr(
                                        'Chính sách bảo mật',
                                        'Privacy Policy',
                                      ),
                                      LegalPage.privacy,
                                      _text(
                                        11,
                                        color: const Color(0xFF0067FF),
                                        weight: FontWeight.w600,
                                      ),
                                    ),
                                    TextSpan(text: tr(' của Prova.', '.')),
                                  ],
                                ),
                                textAlign: TextAlign.center,
                                style: _text(
                                  11,
                                  color: AppColors.tone(
                                    const Color(0xFF7889A9),
                                    const Color(0xFF94A3B8),
                                  ),
                                  height: 1.35,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          );
        },
      ),
    ),
  );

  Widget _card(
    BuildContext context,
    double scale, {
    Key? key,
    required String title,
    required String subtitle,
    required Widget leading,
    required VoidCallback onTap,
    List<Widget> providers = const [],
  }) => Material(
    key: key,
    color: AppColors.surface,
    shape: RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(14 * scale),
      side: BorderSide(
        color: AppColors.tone(const Color(0xFFE1E8F4), const Color(0xFF1E293B)),
      ),
    ),
    clipBehavior: Clip.antiAlias,
    child: InkWell(
      onTap: onTap,
      child: Padding(
        padding: EdgeInsets.all(16 * scale),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                leading,
                SizedBox(width: 17 * scale),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        title,
                        style: _text(
                          17.5,
                          weight: FontWeight.w700,
                          height: 1.22,
                        ),
                      ),
                      SizedBox(height: 5 * scale),
                      Text(
                        subtitle,
                        style: _text(
                          13,
                          color: AppColors.tone(
                            const Color(0xFF7B8AA8),
                            const Color(0xFF94A3B8),
                          ),
                          height: 1.3,
                        ),
                      ),
                    ],
                  ),
                ),
                SizedBox(width: 7 * scale),
                Icon(
                  Icons.chevron_right_rounded,
                  color: AppColors.tone(
                    const Color(0xFF6B7C9B),
                    const Color(0xFF94A3B8),
                  ),
                  size: 22 * scale,
                ),
              ],
            ),
            if (providers.isNotEmpty) ...[
              SizedBox(height: 12 * scale),
              Padding(
                padding: EdgeInsets.symmetric(horizontal: 5 * scale),
                child: Wrap(
                  spacing: 8 * scale,
                  runSpacing: 8 * scale,
                  children: providers,
                ),
              ),
            ],
          ],
        ),
      ),
    ),
  );

  Widget _walletProvider(
    BuildContext context,
    double scale,
    String label,
    String provider,
    Rect icon,
  ) => OutlinedButton(
    onPressed: () => _openWallet(context, provider),
    style: OutlinedButton.styleFrom(
      minimumSize: Size(0, 35 * scale),
      padding: EdgeInsets.symmetric(horizontal: 9 * scale, vertical: 5 * scale),
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      backgroundColor: AppColors.tone(
        const Color(0xFFF9FBFF),
        const Color(0xFF1E293B),
      ),
      side: BorderSide(
        color: AppColors.tone(const Color(0xFFE1E8F4), const Color(0xFF1E293B)),
      ),
      shape: const StadiumBorder(),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        LoginReferenceIcon(region: icon, width: 24 * scale, height: 24 * scale),
        SizedBox(width: 8 * scale),
        Text(
          label,
          style: _text(
            11.5,
            color: AppColors.tone(
              const Color(0xFF1B365F),
              const Color(0xFFCBD5E1),
            ),
          ),
        ),
      ],
    ),
  );

  Widget _socialButton(
    BuildContext context,
    double scale,
    String label,
    Rect icon,
  ) => OutlinedButton(
    onPressed: () {
      final auth = this.auth;
      if (auth != null && auth.privy.configured) {
        runSignIn(context, auth, auth.signInWithGoogle);
      } else {
        authUnavailable(
          context,
          tr(
            'Đăng nhập với $label sẽ sớm khả dụng.',
            'Sign-in with $label is coming soon.',
          ),
        );
      }
    },
    style: OutlinedButton.styleFrom(
      minimumSize: const Size(0, 48),
      padding: EdgeInsets.symmetric(
        horizontal: 10 * scale,
        vertical: 10 * scale,
      ),
      backgroundColor: AppColors.surface,
      foregroundColor: AppColors.textPrimary,
      side: BorderSide(color: AppColors.border),
      shape: RoundedRectangleBorder(borderRadius: AppRadius.cardSM),
      textStyle: AppTypography.labelLG,
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        LoginReferenceIcon(region: icon, width: 23 * scale, height: 23 * scale),
        SizedBox(width: 8 * scale),
        Flexible(child: Text(label)),
      ],
    ),
  );
}
