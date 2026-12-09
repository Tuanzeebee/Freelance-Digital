import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_gradients.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_shadows.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/responsive.dart';
import '../../../shared/media/open_url.dart';
import '../../../shared/widgets/app_text.dart';
import '../../../shared/widgets/prova_logo.dart';
import '../../home/presentation/widgets/home_icons.dart';
import '../data/auth_controller.dart';
import '../data/auth_session.dart';
import 'widgets/complete_sign_in.dart';
import 'widgets/login_reference_icon.dart';
import 'widgets/otp_code_input.dart';
import '../../../core/config/app_prefs.dart';

class QuickLoginScreen extends StatefulWidget {
  const QuickLoginScreen({
    super.key,
    required this.auth,
    required this.account,
  });
  final AuthController auth;
  final SavedAccount account;
  @override
  State<QuickLoginScreen> createState() => _QuickLoginScreenState();
}

class _QuickLoginScreenState extends State<QuickLoginScreen> {
  final _code = TextEditingController();
  Timer? _timer;
  int _remaining = 0;
  String? _inputError;
  @override
  void initState() {
    super.initState();
    widget.auth.resetChallenge();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _code.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (_remaining > 0) return;
    if (await widget.auth.sendCode(widget.account.email) && mounted) {
      setState(() {
        _remaining = 45;
        _inputError = null;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            tr(
              'Đã gửi mã xác thực đến ${widget.account.maskedEmail}.',
              'A verification code was sent to ${widget.account.maskedEmail}.',
            ),
          ),
        ),
      );
      _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
        if (!mounted) {
          timer.cancel();
          return;
        }
        setState(() => _remaining--);
        if (_remaining == 0) timer.cancel();
      });
    }
  }

  Future<void> _verify() async {
    if (_code.text.length != 6) {
      setState(
        () => _inputError = tr(
          'Vui lòng nhập đủ 6 số xác thực.',
          'Please enter all 6 digits.',
        ),
      );
      return;
    }
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() => _inputError = null);
    final wasMfa = widget.auth.needsMfa;
    final success = await widget.auth.verifyCode(
      widget.account.email,
      _code.text,
    );
    if (!mounted) return;
    if (success) {
      await completeSignIn(context, widget.auth);
    } else if (widget.auth.needsMfa && !wasMfa) {
      _code.clear();
    }
  }

  Future<void> _biometric() async {
    FocusManager.instance.primaryFocus?.unfocus();
    if (await widget.auth.quickSignIn() && mounted) {
      await completeSignIn(context, widget.auth, offerBiometrics: false);
    }
  }

  @override
  Widget build(BuildContext context) => AnnotatedRegion<SystemUiOverlayStyle>(
    value: SystemUiOverlayStyle.light.copyWith(
      statusBarColor: Colors.transparent,
      systemNavigationBarColor: AppColors.surfaceSecondary,
      systemNavigationBarIconBrightness: Brightness.dark,
    ),
    child: Scaffold(
      backgroundColor: AppColors.surfaceSecondary,
      body: Stack(
        fit: StackFit.expand,
        children: [
          DecoratedBox(
            decoration: BoxDecoration(
              gradient: AppGradients.quickLoginBackground,
            ),
          ),
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            child: ShaderMask(
              blendMode: BlendMode.dstIn,
              shaderCallback: (bounds) => const LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [Colors.white, Colors.white, Colors.transparent],
                stops: [0, 0.30, 0.72],
              ).createShader(bounds),
              child: Image.asset(
                'assets/images/backgroundlogin.png',
                fit: BoxFit.fitWidth,
                excludeFromSemantics: true,
              ),
            ),
          ),
          SafeArea(
            bottom: false,
            child: SingleChildScrollView(
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              padding: EdgeInsets.only(
                bottom: MediaQuery.paddingOf(context).bottom + AppSpacing.lg,
              ),
              child: ResponsiveCenter(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 460),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpacing.sm,
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Padding(
                          padding: const EdgeInsets.fromLTRB(8, 12, 8, 0),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              ProvaWordmark(
                                markSize: 42,
                                textStyle: AppTypography.displayLarge,
                                proColor: AppColors.textOnDark,
                                vaColor: AppColors.textOnDark,
                              ),
                              const Padding(
                                padding: EdgeInsets.only(left: 54, top: 8),
                                child: AppText.body(
                                  'Freelance Digital Assets\non Blockchain',
                                  color: AppColors.textOnDarkSub,
                                ),
                              ),
                              const SizedBox(height: 38),
                              AppText.headingXL(
                                tr('Đăng nhập nhanh', 'Quick sign-in'),
                                color: AppColors.textOnDark,
                                weight: FontWeight.w700,
                              ),
                              const SizedBox(height: AppSpacing.sm),
                              AppText.body(
                                tr(
                                  'Tiếp tục bằng tài khoản đã lưu',
                                  'Continue with your saved account',
                                ),
                                color: AppColors.textOnDarkSub,
                              ),
                              const SizedBox(height: AppSpacing.xl),
                            ],
                          ),
                        ),
                        ListenableBuilder(
                          listenable: widget.auth,
                          builder: (context, _) => _panel(),
                        ),
                        const SizedBox(height: AppSpacing.xl),
                        Row(
                          children: [
                            Expanded(child: Divider(color: AppColors.border)),
                            const Padding(
                              padding: EdgeInsets.symmetric(
                                horizontal: AppSpacing.md,
                              ),
                              child: Icon(
                                HomeIcons.shieldCheck,
                                color: AppColors.primary,
                                size: 22,
                              ),
                            ),
                            Expanded(child: Divider(color: AppColors.border)),
                          ],
                        ),
                        const SizedBox(height: AppSpacing.sm),
                        Text.rich(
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
                                AppTypography.bodySM.copyWith(
                                  color: AppColors.primary,
                                ),
                              ),
                              TextSpan(text: tr(' và ', ' and ')),
                              legalLinkSpan(
                                context,
                                tr('Chính sách bảo mật', 'Privacy Policy'),
                                LegalPage.privacy,
                                AppTypography.bodySM.copyWith(
                                  color: AppColors.primary,
                                ),
                              ),
                              TextSpan(text: tr(' của Prova.', '.')),
                            ],
                          ),
                          textAlign: TextAlign.center,
                          style: AppTypography.bodySM.copyWith(
                            color: AppColors.textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    ),
  );

  Widget _panel() {
    final auth = widget.auth;
    final error = _inputError ?? auth.error;
    return Container(
      key: const Key('quick-login-panel'),
      decoration: BoxDecoration(
        color: AppColors.surface.withValues(alpha: 0.96),
        borderRadius: BorderRadius.circular(AppRadius.xxl),
        boxShadow: AppShadows.card,
      ),
      padding: const EdgeInsets.all(AppSpacing.xl),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Align(
            alignment: Alignment.centerLeft,
            child: Icon(
              HomeIcons.shieldCheck,
              color: AppColors.primary,
              size: 26,
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    AppText.headingLG(tr('Xin chào,', 'Hello,')),
                    const SizedBox(height: AppSpacing.xs),
                    AppText.headingXL(
                      widget.account.displayName,
                      weight: FontWeight.w700,
                    ),
                    const SizedBox(height: AppSpacing.xs),
                    AppText.bodySM(widget.account.maskedEmail),
                  ],
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              SizedBox(
                width: 88,
                child: Column(
                  children: [
                    IconButton(
                      key: const Key('quick-login-biometric'),
                      tooltip: tr(
                        'Đăng nhập bằng sinh trắc học',
                        'Sign in with biometrics',
                      ),
                      onPressed:
                          auth.busy ||
                              !auth.biometricAvailable ||
                              !auth.quickLoginEnabled
                          ? null
                          : _biometric,
                      style: IconButton.styleFrom(
                        minimumSize: const Size.square(72),
                        backgroundColor: AppColors.primary.withValues(
                          alpha: 0.06,
                        ),
                        foregroundColor: AppColors.primary,
                        shape: const CircleBorder(),
                      ),
                      icon: const Icon(HomeIcons.fingerprint, size: 44),
                    ),
                    const SizedBox(height: AppSpacing.xs),
                    AppText.labelSM(
                      tr('Sinh trắc học', 'Biometrics'),
                      color: AppColors.primary,
                      align: TextAlign.center,
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.xl),
          if (auth.needsMfa || widget.account.email.isNotEmpty) ...[
            AppText.label(
              auth.needsMfa
                  ? tr('Nhập mã xác thực hai bước', 'Enter your two-step code')
                  : tr('Nhập mã xác thực', 'Enter the verification code'),
              color: AppColors.textSecondary,
            ),
            const SizedBox(height: AppSpacing.sm),
            OtpCodeInput(
              key: const Key('quick-login-otp'),
              controller: _code,
              enabled: !auth.busy,
              onSubmitted: _verify,
              onChanged: (_) {
                if (_inputError != null) setState(() => _inputError = null);
              },
              label: auth.needsMfa
                  ? tr('Mã xác thực hai bước 6 số', '6-digit two-step code')
                  : tr('Mã xác thực email 6 số', '6-digit email code'),
            ),
          ],
          if (error != null)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.sm),
              child: Semantics(
                liveRegion: true,
                child: AppText.bodySM(error, color: AppColors.error),
              ),
            ),
          const SizedBox(height: AppSpacing.md),
          if (auth.needsMfa)
            AppText.bodySM(
              tr(
                'Mở ứng dụng xác thực của bạn để lấy mã 6 số.',
                'Open your authenticator app to get the 6-digit code.',
              ),
            )
          else if (widget.account.email.isEmpty &&
              widget.account.method == 'wallet')
            AppText.bodySM(
              tr(
                'Tài khoản này đăng nhập bằng ví. Hãy dùng sinh trắc học hoặc "Đăng nhập bằng Ví".',
                'This account signs in with a wallet. Use biometrics or "Sign in with a wallet".',
              ),
              key: const Key('quick-login-wallet'),
            )
          else if (widget.account.email.isEmpty)
            // Google (or saved before the method was recorded): a code sent
            // to the Gmail address would open another Privy account.
            OutlinedButton.icon(
              key: const Key('quick-login-google'),
              onPressed: auth.busy
                  ? null
                  : () => runSignIn(
                      context,
                      widget.auth,
                      widget.auth.signInWithGoogle,
                    ),
              style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(44),
                foregroundColor: AppColors.primary,
                side: BorderSide(
                  color: AppColors.primary.withValues(alpha: 0.18),
                ),
                shape: RoundedRectangleBorder(borderRadius: AppRadius.cardSM),
              ),
              icon: const LoginReferenceIcon(
                region: Rect.fromLTWH(180, 1320, 49, 47),
                width: 22,
                height: 22,
              ),
              label: Text(tr('Tiếp tục với Google', 'Continue with Google')),
            )
          else
            OutlinedButton.icon(
              onPressed: auth.busy || _remaining > 0 ? null : _send,
              style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(44),
                padding: const EdgeInsets.symmetric(
                  horizontal: 8,
                  vertical: 10,
                ),
                foregroundColor: AppColors.primary,
                side: BorderSide(
                  color: AppColors.primary.withValues(alpha: 0.18),
                ),
                shape: RoundedRectangleBorder(borderRadius: AppRadius.cardSM),
              ),
              icon: const Icon(Icons.send_outlined, size: 20),
              label: Text(
                _remaining > 0
                    ? tr(
                        'Gửi lại sau ${_remaining}s',
                        'Resend in ${_remaining}s',
                      )
                    : tr(
                        'Gửi yêu cầu mã xác nhận',
                        'Request a verification code',
                      ),
                textAlign: TextAlign.center,
              ),
            ),
          // Without an email there is no code: the Google (or wallet) button
          // and the fingerprint are the ways in.
          if (auth.needsMfa || widget.account.email.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.lg),
            FilledButton(
              onPressed: auth.busy ? null : _verify,
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(48),
                backgroundColor: AppColors.primary,
                shape: RoundedRectangleBorder(borderRadius: AppRadius.cardMD),
              ),
              child: auth.busy
                  ? SizedBox.square(
                      dimension: 20,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: AppColors.surface,
                        semanticsLabel: tr('Đang xác thực', 'Verifying'),
                      ),
                    )
                  : Text(tr('Đăng nhập', 'Sign in')),
            ),
          ],
          const SizedBox(height: AppSpacing.md),
          AdaptiveRow(
            minItemWidth: 120,
            gap: AppSpacing.sm,
            children: [
              _alternative(
                HomeIcons.wallet,
                tr('Đăng nhập bằng Ví', 'Sign in with a wallet'),
                RouteNames.loginWallet,
              ),
              _alternative(
                Icons.sync_rounded,
                tr('Đổi phương thức', 'Use another method'),
                RouteNames.loginMethods,
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _alternative(IconData icon, String label, String route) => TextButton(
    onPressed: widget.auth.busy ? null : () => context.push(route),
    style: TextButton.styleFrom(
      foregroundColor: AppColors.textPrimary,
      minimumSize: const Size(44, 60),
      padding: const EdgeInsets.all(AppSpacing.sm),
    ),
    child: Column(
      children: [
        Icon(icon, color: AppColors.primary, size: 24),
        const SizedBox(height: AppSpacing.sm),
        AppText.bodySM(label, align: TextAlign.center, weight: FontWeight.w600),
      ],
    ),
  );
}
