import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/providers/core_providers.dart';
import '../../../shared/media/open_url.dart';
import '../../../shared/widgets/async_view.dart';
import '../data/auth_controller.dart';
import '../data/me.dart';
import '../providers/me_provider.dart';
import '../../../core/config/app_prefs.dart';

List<(String, String)> get _points => [
  (
    tr('Nội dung bị cấm', 'Prohibited content'),
    tr(
      'Không đăng nội dung bất hợp pháp, lừa đảo, quấy rối, khiêu dâm, xâm hại trẻ em hoặc xâm phạm quyền của người khác.',
      'Do not post illegal, fraudulent, harassing or sexual content, content that harms children, or content that infringes others’ rights.',
    ),
  ),
  (
    tr('Báo cáo và xử lý', 'Reports and action'),
    tr(
      'Bạn có thể báo cáo hoặc chặn người dùng. Prova xem xét báo cáo và có thể gỡ nội dung hoặc khoá tài khoản vi phạm.',
      'You can report or block users. Prova reviews reports and may remove content or suspend accounts that break the rules.',
    ),
  ),
  (
    tr('Dữ liệu của bạn', 'Your data'),
    tr(
      'Prova xử lý dữ liệu tài khoản, giao dịch và tin nhắn để vận hành dịch vụ, theo Chính sách bảo mật.',
      'Prova processes account, transaction and message data to run the service, as set out in the Privacy Policy.',
    ),
  ),
];

/// Keeps the router's terms gate in step with the signed-in account. An
/// account that could not load stays locked: accepting again is harmless.
void syncTermsGate(AuthController auth, AsyncValue<Me?> me) {
  switch (me) {
    case AsyncData(value: final account):
      auth.termsRequired =
          account != null &&
          account.termsSupported &&
          account.termsAcceptedVersion != platformTermsVersion;
    case AsyncError():
      auth.termsRequired = true;
    default:
      break;
  }
}

/// Watches the account for the whole app.
class TermsGate extends ConsumerStatefulWidget {
  const TermsGate({super.key, required this.child});

  final Widget child;

  @override
  ConsumerState<TermsGate> createState() => _TermsGateState();
}

class _TermsGateState extends ConsumerState<TermsGate> {
  @override
  void initState() {
    super.initState();
    ref.listenManual(
      currentMeProvider,
      (_, me) => syncTermsGate(ref.read(authControllerProvider), me),
    );
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

/// Shown before anything else until the current terms are accepted.
class AcceptTermsScreen extends ConsumerStatefulWidget {
  const AcceptTermsScreen({super.key});

  @override
  ConsumerState<AcceptTermsScreen> createState() => _AcceptTermsScreenState();
}

class _AcceptTermsScreenState extends ConsumerState<AcceptTermsScreen> {
  bool _agreed = false;
  bool _busy = false;
  String? _error;

  Future<void> _accept() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(meRepositoryProvider).acceptTerms(platformTermsVersion);
      ref.read(currentMeProvider.notifier).termsAccepted(platformTermsVersion);
      // The router leaves this screen when the gate opens.
      ref.read(authControllerProvider).termsRequired = false;
    } on Object catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: false,
    child: Scaffold(
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(AppSpacing.xl),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                tr('Điều khoản dùng Prova', 'Prova terms of use'),
                style: AppTypography.headingXL,
              ),
              const SizedBox(height: AppSpacing.sm),
              Text(
                tr(
                  'Hãy đọc những điểm chính trước khi tiếp tục.',
                  'Please read the key points before you continue.',
                ),
                style: AppTypography.bodyMD.copyWith(
                  color: AppColors.textSecondary,
                ),
              ),
              const SizedBox(height: AppSpacing.xxl),
              for (final (title, body) in _points) ...[
                Text(title, style: AppTypography.headingSM),
                const SizedBox(height: AppSpacing.xs),
                Text(body, style: AppTypography.bodyMD),
                const SizedBox(height: AppSpacing.xl),
              ],
              Wrap(
                spacing: AppSpacing.sm,
                children: [
                  for (final (title, page) in [
                    (tr('Điều khoản sử dụng', 'Terms of use'), LegalPage.terms),
                    (
                      tr('Chính sách bảo mật', 'Privacy Policy'),
                      LegalPage.privacy,
                    ),
                  ])
                    TextButton(
                      style: TextButton.styleFrom(
                        minimumSize: const Size(44, 44),
                      ),
                      onPressed: () => openLegalPage(context, page),
                      child: Text(title),
                    ),
                ],
              ),
              CheckboxListTile(
                value: _agreed,
                onChanged: (value) => setState(() => _agreed = value ?? false),
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                title: Text(
                  tr(
                    'Tôi đã đọc và đồng ý với các nội dung trên.',
                    'I have read and agree to the above.',
                  ),
                ),
              ),
              if (_error case final error?) ...[
                const SizedBox(height: AppSpacing.xs),
                Text(
                  error,
                  style: AppTypography.bodySM.copyWith(color: AppColors.error),
                ),
              ],
              const SizedBox(height: AppSpacing.md),
              FilledButton(
                onPressed: _agreed && !_busy ? _accept : null,
                child: Text(tr('Đồng ý và tiếp tục', 'Agree and continue')),
              ),
              const SizedBox(height: AppSpacing.sm),
              TextButton(
                onPressed: _busy
                    ? null
                    : () => ref.read(authControllerProvider).signOut(),
                child: Text(tr('Đăng xuất', 'Sign out')),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}
