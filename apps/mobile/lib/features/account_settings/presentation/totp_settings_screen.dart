import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/providers/core_providers.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/async_view.dart';
import '../../auth/providers/me_provider.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/totp_repository.dart';
import '../providers/totp_providers.dart';
import 'widgets/account_settings_ui.dart';
import '../../../core/config/app_prefs.dart';

/// T13: set up, confirm, keep recovery codes, regenerate them, turn off.
class TotpSettingsScreen extends ConsumerStatefulWidget {
  const TotpSettingsScreen({super.key, required this.inbox});

  final InboxPreview inbox;

  @override
  ConsumerState<TotpSettingsScreen> createState() => _TotpSettingsScreenState();
}

class _TotpSettingsScreenState extends ConsumerState<TotpSettingsScreen> {
  final _code = TextEditingController();
  List<String>? _recovery;
  String? _error;
  bool _busy = false;

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  void _say(String message) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));

  /// Status, account and statistics all show whether 2FA is on.
  void _refreshAll() {
    ref.invalidate(totpStatusProvider);
    ref.read(currentMeProvider.notifier).reload();
  }

  Future<void> _run(Future<void> Function() action) async {
    setState(() => _busy = true);
    try {
      await action();
    } on Object catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _confirm() async {
    FocusScope.of(context).unfocus();
    if (_code.text.length != 6) {
      setState(() => _error = tr('Nhập đủ 6 chữ số.', 'Enter all 6 digits.'));
      return;
    }
    await _run(() async {
      final codes = await ref.read(totpRepositoryProvider).confirm(_code.text);
      setState(() {
        _recovery = codes;
        _error = null;
        _code.clear();
      });
    });
  }

  void _done() {
    setState(() => _recovery = null);
    ref.invalidate(totpSetupProvider);
    _refreshAll();
  }

  Future<String?> _askCode(String title) => showDialog<String>(
    context: context,
    builder: (dialog) {
      final input = TextEditingController();
      return AlertDialog(
        title: Text(title),
        content: TextField(
          key: const Key('account-totp-dialog-code'),
          controller: input,
          autofocus: true,
          keyboardType: TextInputType.number,
          inputFormatters: [
            FilteringTextInputFormatter.digitsOnly,
            LengthLimitingTextInputFormatter(6),
          ],
          decoration: InputDecoration(
            labelText: tr(
              'Mã 6 số từ ứng dụng xác thực',
              '6-digit code from your authenticator app',
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialog),
            child: Text(tr('Huỷ', 'Cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialog, input.text),
            child: Text(tr('Xác nhận', 'Confirm')),
          ),
        ],
      );
    },
  );

  Future<void> _regenerate() async {
    final code = await _askCode(
      tr('Tạo lại mã khôi phục', 'Regenerate recovery codes'),
    );
    if (code == null || !mounted) return;
    await _run(() async {
      final codes = await ref
          .read(totpRepositoryProvider)
          .regenerateRecoveryCodes(code);
      setState(() => _recovery = codes);
    });
    if (mounted && _error != null) _say(_error!);
  }

  Future<void> _disable() async {
    final code = await _askCode(
      tr('Tắt xác thực hai bước', 'Turn off two-step verification'),
    );
    if (code == null || !mounted) return;
    await _run(() async {
      await ref.read(totpRepositoryProvider).disable(code);
      ref.invalidate(totpSetupProvider);
      _refreshAll();
      _say(
        tr('Đã tắt xác thực hai bước.', 'Two-step verification turned off.'),
      );
    });
    if (mounted && _error != null) _say(_error!);
  }

  Future<void> _copy(String text, String done) async {
    await Clipboard.setData(ClipboardData(text: text));
    if (mounted) _say(done);
  }

  @override
  Widget build(BuildContext context) {
    final status = ref.watch(totpStatusProvider);
    final enabled = status.value?.enabled;
    return AccountSettingsFrame(
      inbox: widget.inbox,
      title: tr(
        'Xác thực 2 lớp (2FA / TOTP)',
        'Two-step verification (2FA / TOTP)',
      ),
      description: tr(
        'Tăng cường bảo mật tài khoản cho tất cả vai trò trên Prova.',
        'Stronger account security for every role on Prova.',
      ),
      footer: _recovery != null
          ? AccountAction(
              tr('Tôi đã lưu mã', 'I saved the codes'),
              onPressed: _done,
            )
          : enabled == false
          ? AccountAction(
              tr('Xác nhận và kích hoạt', 'Confirm and turn on'),
              onPressed: _busy ? null : _confirm,
            )
          : null,
      child: _recovery != null
          ? _RecoveryCodes(
              codes: _recovery!,
              onCopy: () => _copy(
                _recovery!.join('\n'),
                tr('Đã sao chép mã khôi phục.', 'Recovery codes copied.'),
              ),
            )
          : AsyncView(
              value: status,
              onRetry: () => ref.invalidate(totpStatusProvider),
              data: (s) => s.enabled ? _enabledView(s) : _setupView(),
            ),
    );
  }

  Widget _enabledView(TotpStatus s) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const SizedBox(height: 12),
      AccountPanel(
        tint: AppColors.verifiedBg,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              tr('2FA đang bật', '2FA is on'),
              style: AppTypography.headingMD,
            ),
            if (s.enabledAt != null)
              Text(
                tr(
                  'Bật từ ${formatDate(s.enabledAt!.toLocal())}',
                  'On since ${formatDate(s.enabledAt!.toLocal())}',
                ),
                style: AppTypography.bodySM,
              ),
            const SizedBox(height: 4),
            Text(
              tr(
                'Còn ${s.recoveryCodesRemaining} mã khôi phục',
                '${s.recoveryCodesRemaining} recovery codes left',
              ),
              style: AppTypography.labelLG,
            ),
          ],
        ),
      ),
      const SizedBox(height: 12),
      OutlinedButton.icon(
        onPressed: _busy ? null : _regenerate,
        icon: const Icon(Icons.refresh_rounded),
        label: Text(tr('Tạo lại mã khôi phục', 'Regenerate recovery codes')),
      ),
      const SizedBox(height: 8),
      TextButton.icon(
        onPressed: _busy ? null : _disable,
        style: TextButton.styleFrom(foregroundColor: AppColors.error),
        icon: const Icon(Icons.lock_open_rounded),
        label: Text(tr('Tắt 2FA', 'Turn off 2FA')),
      ),
    ],
  );

  Widget _setupView() {
    final demo = !ref.watch(appConfigProvider).apiConfigured;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: 23),
        AccountSteps(
          active: _code.text.length == 6 ? 2 : 1,
          steps: [
            (tr('Bật 2FA', 'Turn on 2FA'), Icons.verified_user_outlined),
            (
              tr('Quét mã QR\nAuthenticator', 'Scan QR\nAuthenticator'),
              Icons.qr_code_scanner_rounded,
            ),
            (tr('Xác nhận code', 'Confirm code'), Icons.dialpad_rounded),
            (tr('Hoàn tất', 'Done'), Icons.check_circle_outline_rounded),
          ],
        ),
        const SizedBox(height: 16),
        AsyncView(
          value: ref.watch(totpSetupProvider),
          onRetry: () => ref.invalidate(totpSetupProvider),
          data: _secretPanel,
        ),
        const SizedBox(height: 12),
        Text(
          tr('Nhập mã xác thực 6 số', 'Enter the 6-digit code'),
          style: AppTypography.headingSM,
        ),
        const SizedBox(height: 6),
        _CodeField(
          controller: _code,
          onChanged: (_) => setState(() => _error = null),
        ),
        const SizedBox(height: 6),
        Text(
          _error ??
              (demo
                  ? tr(
                      'Mã dùng thử ${PreviewTotpRepository.demoCode}',
                      'Demo code ${PreviewTotpRepository.demoCode}',
                    )
                  : tr(
                      'Mã gồm 6 số trong ứng dụng xác thực.',
                      'The 6-digit code in your authenticator app.',
                    )),
          style: AppTypography.bodySM.copyWith(
            color: _error == null ? null : AppColors.error,
          ),
        ),
      ],
    );
  }

  Widget _secretPanel(TotpSetup setup) {
    final secret = totpSecret(setup.otpauthUrl) ?? '';
    return AccountPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            tr(
              'Quét mã QR bằng Google Authenticator',
              'Scan the QR code with Google Authenticator',
            ),
            style: AppTypography.headingSM,
          ),
          const SizedBox(height: 5),
          Text(
            tr(
              'Ứng dụng xác thực ở máy khác thì quét mã QR; ngay trên điện thoại này thì sao chép khóa và dán vào ứng dụng.',
              'If the authenticator is on another device, scan the QR code; on this phone, copy the key and paste it into the app.',
            ),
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
                      border: Border.all(color: AppColors.primary, width: 2),
                      borderRadius: AppRadius.cardSM,
                    ),
                    child: setup.qrPngBase64.isEmpty
                        ? Icon(
                            Icons.qr_code_2_rounded,
                            size: 106,
                            color: AppColors.textPrimary,
                          )
                        : Image.memory(
                            base64Decode(setup.qrPngBase64),
                            width: 140,
                            height: 140,
                            semanticLabel: tr(
                              'Mã QR xác thực hai bước',
                              'Two-step verification QR code',
                            ),
                          ),
                  ),
                ),
                const SizedBox(height: 10),
                Text(
                  tr('Khóa bí mật', 'Secret key'),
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
                      Expanded(
                        child: Text(secret, style: AppTypography.monoSM),
                      ),
                      IconButton(
                        tooltip: tr('Sao chép khóa', 'Copy key'),
                        onPressed: () => _copy(
                          secret,
                          tr('Đã sao chép khóa bí mật.', 'Secret key copied.'),
                        ),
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
    );
  }
}

/// Shown once after enabling or regenerating; the server never shows them
/// again.
class _RecoveryCodes extends StatelessWidget {
  const _RecoveryCodes({required this.codes, required this.onCopy});

  final List<String> codes;
  final VoidCallback onCopy;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const SizedBox(height: 12),
      AccountPanel(
        tint: AppColors.verifiedBg,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              tr('Mã khôi phục', 'Recovery codes'),
              style: AppTypography.headingMD,
            ),
            const SizedBox(height: 4),
            Text(
              tr(
                'Lưu các mã này ở nơi an toàn. Mỗi mã dùng được một lần khi bạn mất ứng dụng xác thực. Prova sẽ không hiện lại.',
                'Keep these codes somewhere safe. Each works once if you lose your authenticator app. Prova will not show them again.',
              ),
              style: AppTypography.bodySM,
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 10,
              runSpacing: 6,
              children: [
                for (final c in codes) Text(c, style: AppTypography.monoSM),
              ],
            ),
            const SizedBox(height: 6),
            TextButton.icon(
              onPressed: onCopy,
              icon: const Icon(Icons.copy_rounded, size: 17),
              label: Text(tr('Sao chép mã khôi phục', 'Copy recovery codes')),
            ),
          ],
        ),
      ),
    ],
  );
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
          label: tr('Nhập mã xác thực 6 số', 'Enter the 6-digit code'),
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
