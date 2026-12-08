import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../data/auth_controller.dart';
import 'widgets/auth_option_scaffold.dart';
import 'widgets/complete_sign_in.dart';
import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/app_prefs.dart';

class EmailLoginScreen extends StatefulWidget {
  const EmailLoginScreen({super.key, this.auth, this.mfaOnly = false});
  final AuthController? auth;

  /// Google or wallet sign-in asked for TOTP: show only the code step.
  final bool mfaOnly;
  @override
  State<EmailLoginScreen> createState() => _EmailLoginScreenState();
}

class _EmailLoginScreenState extends State<EmailLoginScreen> {
  final _form = GlobalKey<FormState>();
  final _email = TextEditingController();
  final _digits = List.generate(6, (_) => TextEditingController());
  final _focus = List.generate(6, (_) => FocusNode());
  String? _otpError;

  @override
  void initState() {
    super.initState();
    if (!widget.mfaOnly) widget.auth?.resetChallenge();
    widget.auth?.initialize();
    widget.auth?.addListener(_authChanged);
  }

  void _authChanged() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    widget.auth?.removeListener(_authChanged);
    _email.dispose();
    for (final controller in _digits) {
      controller.dispose();
    }
    for (final node in _focus) {
      node.dispose();
    }
    super.dispose();
  }

  Future<void> _send() async {
    if (widget.auth?.busy == true) return;
    if (!_form.currentState!.validate()) {
      return;
    }
    FocusScope.of(context).unfocus();
    final auth = widget.auth;
    if (auth != null) {
      final sent = await auth.sendCode(_email.text.trim());
      if (mounted) {
        authUnavailable(
          context,
          sent
              ? tr(
                  'Đã gửi mã xác thực đến email của bạn.',
                  'A verification code was sent to your email.',
                )
              : auth.error ??
                    tr(
                      'Chưa gửi được mã xác thực.',
                      'Could not send the verification code.',
                    ),
        );
      }
      return;
    }
    authUnavailable(
      context,
      tr(
        'Gửi mã OTP qua email sẽ sớm khả dụng.',
        'Email codes are coming soon.',
      ),
    );
  }

  Future<void> _confirm() async {
    if (widget.auth?.busy == true) return;
    if (!_form.currentState!.validate()) {
      return;
    }
    if (!RegExp(r'^\d{6}$').hasMatch(_digits.map((c) => c.text).join())) {
      setState(
        () => _otpError = tr(
          'Vui lòng nhập đủ 6 số OTP.',
          'Please enter all 6 digits.',
        ),
      );
      return;
    }
    setState(() => _otpError = null);
    FocusScope.of(context).unfocus();
    final auth = widget.auth;
    if (auth != null) {
      final wasMfa = auth.needsMfa;
      final verified = await auth.verifyCode(
        _email.text.trim(),
        _digits.map((c) => c.text).join(),
      );
      if (!mounted) return;
      if (verified) {
        await completeSignIn(context, auth);
      } else if (auth.needsMfa && !wasMfa) {
        for (final digit in _digits) {
          digit.clear();
        }
        setState(
          () => _otpError = tr(
            'Nhập mã 6 số từ ứng dụng xác thực của bạn.',
            'Enter the 6-digit code from your authenticator app.',
          ),
        );
      } else {
        setState(() => _otpError = auth.error);
      }
      return;
    }
    authUnavailable(
      context,
      tr('Xác thực OTP sẽ sớm khả dụng.', 'Code verification is coming soon.'),
    );
  }

  void _changeDigit(int index, String value) {
    setState(() => _otpError = null);
    if (value.isEmpty) {
      if (index > 0) {
        _focus[index - 1].requestFocus();
      }
      return;
    }
    for (
      int offset = 0;
      offset < value.length && index + offset < 6;
      offset++
    ) {
      final controller = _digits[index + offset];
      controller.text = value[offset];
      controller.selection = const TextSelection.collapsed(offset: 1);
    }
    if (index + value.length >= 6) {
      FocusScope.of(context).unfocus();
    } else {
      _focus[index + value.length].requestFocus();
    }
  }

  @override
  Widget build(BuildContext context) => AuthOptionScaffold(
    page: AuthOptionPage.email,
    body: (context, scale) => Form(
      key: _form,
      child: Column(
        children: [
          if (!widget.mfaOnly) ...[
            Padding(
              padding: EdgeInsets.symmetric(horizontal: 10 * scale),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    tr('Đăng nhập bằng Email', 'Sign in with email'),
                    style: authText(24, weight: FontWeight.w700, height: 1.2),
                  ),
                  SizedBox(height: 8 * scale),
                  Text(
                    tr(
                      'Nhập email để nhận mã xác thực',
                      'Enter your email to get a verification code',
                    ),
                    style: authText(
                      14,
                      color: AppColors.tone(
                        const Color(0xFF7B8AA8),
                        const Color(0xFF94A3B8),
                      ),
                    ),
                  ),
                  SizedBox(height: 24 * scale),
                  Text(
                    tr('Email của bạn', 'Your email'),
                    style: authText(14, weight: FontWeight.w500),
                  ),
                  SizedBox(height: 7 * scale),
                  TextFormField(
                    key: const Key('auth-email'),
                    controller: _email,
                    keyboardType: TextInputType.emailAddress,
                    textInputAction: TextInputAction.done,
                    autofillHints: const [AutofillHints.email],
                    autocorrect: false,
                    style: authText(15),
                    onFieldSubmitted: (_) => _send(),
                    validator: (value) =>
                        RegExp(
                          r'^[^\s@]+@[^\s@]+\.[^\s@]+$',
                        ).hasMatch((value ?? '').trim())
                        ? null
                        : tr(
                            'Vui lòng nhập email hợp lệ.',
                            'Please enter a valid email.',
                          ),
                    decoration: InputDecoration(
                      hintStyle: authText(15),
                      filled: true,
                      fillColor: AppColors.surface,
                      prefixIcon: Icon(
                        Icons.mail_outline_rounded,
                        size: 21 * scale,
                        color: AppColors.tone(
                          const Color(0xFF536987),
                          const Color(0xFFCBD5E1),
                        ),
                      ),
                      contentPadding: EdgeInsets.symmetric(
                        horizontal: 14 * scale,
                        vertical: 13 * scale,
                      ),
                      enabledBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(11 * scale),
                        borderSide: BorderSide(
                          color: AppColors.tone(
                            const Color(0xFFDAE3F1),
                            const Color(0xFF1E293B),
                          ),
                        ),
                      ),
                      focusedBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(11 * scale),
                        borderSide: const BorderSide(color: Color(0xFF005BFF)),
                      ),
                      errorBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(11 * scale),
                        borderSide: const BorderSide(color: Colors.red),
                      ),
                    ),
                  ),
                  SizedBox(height: 19 * scale),
                  authAction(scale, tr('Gửi mã OTP', 'Send code'), _send),
                ],
              ),
            ),
            SizedBox(height: 32 * scale),
          ],
          Stack(
            clipBehavior: Clip.none,
            children: [
              Container(
                padding: EdgeInsets.fromLTRB(
                  16 * scale,
                  28 * scale,
                  16 * scale,
                  16 * scale,
                ),
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(21 * scale),
                  border: Border.all(
                    color: AppColors.tone(
                      const Color(0xFFEBF0F7),
                      const Color(0xFF1E293B),
                    ),
                  ),
                  boxShadow: const [
                    BoxShadow(
                      color: Color(0x080C2850),
                      blurRadius: 16,
                      offset: Offset(0, 3),
                    ),
                  ],
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      widget.auth?.needsMfa == true
                          ? tr('Xác thực hai bước', 'Two-step verification')
                          : tr('Nhập mã OTP', 'Enter the code'),
                      style: authText(21, weight: FontWeight.w700, height: 1.2),
                    ),
                    SizedBox(height: 7 * scale),
                    Text(
                      widget.auth?.needsMfa == true
                          ? tr(
                              'Nhập mã 6 số từ ứng dụng xác thực của bạn',
                              'Enter the 6-digit code from your authenticator app',
                            )
                          : tr(
                              'Nhập mã 6 số từ email của bạn',
                              'Enter the 6-digit code from your email',
                            ),
                      style: authText(
                        13,
                        color: AppColors.tone(
                          const Color(0xFF7B8AA8),
                          const Color(0xFF94A3B8),
                        ),
                      ),
                    ),
                    SizedBox(height: 24 * scale),
                    Row(
                      children: [
                        for (int i = 0; i < 6; i++) ...[
                          if (i != 0) SizedBox(width: 10 * scale),
                          Expanded(
                            child: SizedBox(
                              height: math.max(48, 53 * scale),
                              child: TextField(
                                key: Key('auth-otp-$i'),
                                controller: _digits[i],
                                focusNode: _focus[i],
                                keyboardType: TextInputType.number,
                                textAlign: TextAlign.center,
                                textInputAction: i == 5
                                    ? TextInputAction.done
                                    : TextInputAction.next,
                                autofillHints: i == 0
                                    ? const [AutofillHints.oneTimeCode]
                                    : null,
                                inputFormatters: [
                                  FilteringTextInputFormatter.digitsOnly,
                                  LengthLimitingTextInputFormatter(6),
                                ],
                                style: authText(18, weight: FontWeight.w500),
                                onChanged: (value) => _changeDigit(i, value),
                                onSubmitted: (_) => i == 5
                                    ? _confirm()
                                    : _focus[i + 1].requestFocus(),
                                decoration: InputDecoration(
                                  hintStyle: authText(18),
                                  contentPadding: EdgeInsets.zero,
                                  filled: true,
                                  fillColor: AppColors.surface,
                                  enabledBorder: OutlineInputBorder(
                                    borderRadius: BorderRadius.circular(
                                      12 * scale,
                                    ),
                                    borderSide: BorderSide(
                                      color: i == 0
                                          ? const Color(0xFF005BFF)
                                          : AppColors.tone(
                                              const Color(0xFFDEE5F1),
                                              const Color(0xFF1E293B),
                                            ),
                                    ),
                                  ),
                                  focusedBorder: OutlineInputBorder(
                                    borderRadius: BorderRadius.circular(
                                      12 * scale,
                                    ),
                                    borderSide: const BorderSide(
                                      color: Color(0xFF005BFF),
                                      width: 1.5,
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                    if (_otpError != null)
                      Padding(
                        padding: EdgeInsets.only(top: 8 * scale),
                        child: Text(
                          _otpError!,
                          style: authText(12, color: Colors.red),
                        ),
                      ),
                    if (!widget.mfaOnly) ...[
                      SizedBox(height: 8 * scale),
                      Center(
                        child: Wrap(
                          crossAxisAlignment: WrapCrossAlignment.center,
                          alignment: WrapAlignment.center,
                          children: [
                            Text(
                              tr('Không nhận được mã?', 'Didn’t get a code?'),
                              style: authText(
                                12,
                                color: AppColors.tone(
                                  const Color(0xFF7B8AA8),
                                  const Color(0xFF94A3B8),
                                ),
                              ),
                            ),
                            TextButton(
                              onPressed: _send,
                              style: TextButton.styleFrom(
                                minimumSize: Size.zero,
                                padding: EdgeInsets.symmetric(
                                  horizontal: 4 * scale,
                                  vertical: 5 * scale,
                                ),
                                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                              ),
                              child: Text(
                                tr('Gửi lại mã', 'Resend code'),
                                style: authText(
                                  12,
                                  color: const Color(0xFF005BFF),
                                  weight: FontWeight.w600,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                    SizedBox(height: 8 * scale),
                    authAction(scale, tr('Xác nhận', 'Confirm'), _confirm),
                  ],
                ),
              ),
              Positioned(
                top: -14 * scale,
                left: 0,
                right: 0,
                child: Center(
                  child: Container(
                    width: 28 * scale,
                    height: 28 * scale,
                    decoration: BoxDecoration(
                      color: AppColors.tone(
                        const Color(0xFFFAFCFF),
                        const Color(0xFF020617),
                      ),
                      shape: BoxShape.circle,
                    ),
                    child: Icon(
                      Icons.arrow_downward_rounded,
                      color: AppColors.tone(
                        const Color(0xFFBFCCE1),
                        const Color(0xFF334155),
                      ),
                      size: 19 * scale,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    ),
  );
}
