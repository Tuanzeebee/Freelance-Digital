import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/account_settings_preview.dart';
import 'widgets/account_settings_ui.dart';

class TotpSettingsScreen extends StatefulWidget {
  const TotpSettingsScreen({
    super.key,
    required this.preview,
    required this.inbox,
  });

  final AccountSettingsPreview preview;
  final InboxPreview inbox;

  @override
  State<TotpSettingsScreen> createState() => _TotpSettingsScreenState();
}

class _TotpSettingsScreenState extends State<TotpSettingsScreen> {
  static const _demoKey = 'PROVA · DEMO · TOTP';
  static const _demoCode = '123456';
  final _code = TextEditingController();
  String? _error;

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  void _confirm() {
    FocusScope.of(context).unfocus();
    setState(() {
      if (_code.text == _demoCode) {
        widget.preview.totpCompleted = true;
        _error = null;
      } else {
        _error = _code.text.length == 6
            ? 'Mã dùng thử không đúng.'
            : 'Nhập đủ 6 chữ số.';
      }
    });
  }

  Future<void> _copy() async {
    await Clipboard.setData(const ClipboardData(text: _demoKey));
    if (!mounted) return;
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(const SnackBar(content: Text('Đã sao chép khóa minh họa.')));
  }

  @override
  Widget build(BuildContext context) {
    final complete = widget.preview.totpCompleted;
    return AccountSettingsFrame(
      inbox: widget.inbox,
      title: 'Xác thực 2 lớp (2FA / TOTP)',
      description:
          'Tăng cường bảo mật tài khoản cho tất cả vai trò trên Prova.',
      footer: AccountAction(
        complete ? 'Hoàn tất bản xem trước' : 'Xác nhận và kích hoạt',
        onPressed: complete ? null : _confirm,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            spacing: 6,
            runSpacing: 5,
            children: [
              for (final role in [
                'Freelancer',
                'Client',
                'Moderator',
                'Admin',
                'Super Admin',
              ])
                DecoratedBox(
                  decoration: BoxDecoration(
                    color: AppColors.primary.withValues(alpha: .08),
                    borderRadius: AppRadius.chip,
                  ),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 6,
                      vertical: 4,
                    ),
                    child: Text(
                      role,
                      style: AppTypography.sized(
                        10,
                        base: AppTypography.labelSM,
                      ).copyWith(color: AppColors.primary),
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 23),
          AccountSteps(
            active: complete
                ? 3
                : _code.text.length == 6
                ? 2
                : 1,
            steps: const [
              ('Bật 2FA', Icons.verified_user_outlined),
              ('Quét mã QR\nAuthenticator', Icons.qr_code_scanner_rounded),
              ('Xác nhận code', Icons.dialpad_rounded),
              ('Hoàn tất', Icons.check_circle_outline_rounded),
            ],
          ),
          const SizedBox(height: 16),
          if (complete)
            const AccountPanel(
              tint: AppColors.verifiedBg,
              child: Text(
                'Đã hoàn tất 2FA mẫu',
                style: AppTypography.headingMD,
              ),
            )
          else ...[
            AccountPanel(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'Quét mã QR bằng Google Authenticator',
                    style: AppTypography.headingSM,
                  ),
                  const SizedBox(height: 5),
                  const Text(
                    'Trong luồng thật, quét mã QR hoặc nhập khóa thủ công trong ứng dụng xác thực.',
                    style: AppTypography.bodySM,
                  ),
                  const SizedBox(height: 8),
                  AccountPanel(
                    tint: AppColors.surfaceSecondary,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Center(
                          child: Container(
                            padding: const EdgeInsets.all(5),
                            decoration: BoxDecoration(
                              color: AppColors.surface,
                              border: Border.all(
                                color: AppColors.primary,
                                width: 2,
                              ),
                              borderRadius: AppRadius.cardSM,
                            ),
                            child: Column(
                              children: [
                                const Icon(
                                  Icons.qr_code_2_rounded,
                                  size: 106,
                                  color: AppColors.textPrimary,
                                ),
                                Text(
                                  'QR MINH HỌA',
                                  style: AppTypography.labelSM.copyWith(
                                    color: AppColors.primary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(height: 10),
                        const Text(
                          'Khóa bí mật (mẫu)',
                          style: AppTypography.labelMD,
                        ),
                        const SizedBox(height: 4),
                        DecoratedBox(
                          decoration: BoxDecoration(
                            border: Border.all(color: AppColors.border),
                            borderRadius: AppRadius.input,
                          ),
                          child: Row(
                            children: [
                              const SizedBox(width: 10),
                              const Expanded(
                                child: Text(
                                  _demoKey,
                                  style: AppTypography.monoSM,
                                ),
                              ),
                              IconButton(
                                tooltip: 'Sao chép khóa mẫu',
                                onPressed: _copy,
                                icon: const Icon(
                                  Icons.copy_rounded,
                                  color: AppColors.primary,
                                  size: 17,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            const Text('Nhập mã xác thực 6 số', style: AppTypography.headingSM),
            const SizedBox(height: 6),
            _CodeField(
              controller: _code,
              onChanged: (_) => setState(() => _error = null),
            ),
            const SizedBox(height: 6),
            Text(
              _error ?? 'Mã dùng thử 123456',
              style: AppTypography.bodySM.copyWith(
                color: _error == null ? null : AppColors.error,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _CodeField extends StatelessWidget {
  const _CodeField({required this.controller, required this.onChanged});

  final TextEditingController controller;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) => SizedBox(
    height: 48,
    child: Stack(
      fit: StackFit.expand,
      children: [
        ExcludeSemantics(
          child: ValueListenableBuilder<TextEditingValue>(
            valueListenable: controller,
            builder: (context, value, _) => Row(
              children: [
                for (var i = 0; i < 6; i++)
                  Expanded(
                    child: Padding(
                      padding: EdgeInsets.only(left: i == 0 ? 0 : 6),
                      child: Container(
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          border: Border.all(
                            color: i < value.text.length
                                ? AppColors.primary
                                : AppColors.border,
                          ),
                          borderRadius: AppRadius.input,
                        ),
                        child: Text(
                          i < value.text.length ? value.text[i] : '',
                          style: AppTypography.headingMD,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
        Semantics(
          label: 'Nhập mã xác thực 6 số',
          child: TextField(
            key: const Key('account-totp-code'),
            controller: controller,
            keyboardType: TextInputType.number,
            textInputAction: TextInputAction.done,
            inputFormatters: [
              FilteringTextInputFormatter.digitsOnly,
              LengthLimitingTextInputFormatter(6),
            ],
            style: const TextStyle(color: Colors.transparent),
            showCursor: false,
            decoration: const InputDecoration(
              border: InputBorder.none,
              filled: false,
            ),
            onChanged: onChanged,
          ),
        ),
      ],
    ),
  );
}
