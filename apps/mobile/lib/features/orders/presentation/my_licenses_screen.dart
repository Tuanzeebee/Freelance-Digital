import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../jobs/presentation/widgets/jobs_ui.dart';
import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/app_text.dart';
import '../../../shared/widgets/async_view.dart';
import '../../jobs/presentation/widgets/job_workspace_ui.dart';
import '../../marketplace/data/license_rules.dart';
import '../data/licenses_repository.dart';
import '../../../core/config/app_prefs.dart';

String _tierText(IssuedLicense l) =>
    '${tierName(l.tier)}${l.exclusive ? tr(', Độc quyền', ', exclusive') : ''}';

String _statusText(IssuedLicense l) => l.active
    ? tr('Còn hiệu lực', 'Valid')
    : l.revokedAt == null
    ? tr('Đã thu hồi', 'Revoked')
    : tr(
        'Đã thu hồi ${formatDate(l.revokedAt!)}',
        'Revoked ${formatDate(l.revokedAt!)}',
      );

/// The licenses the signed-in buyer holds (web `LicenseCertificate`).
class MyLicensesScreen extends ConsumerWidget {
  const MyLicensesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => JobWorkspaceFrame(
    title: tr('Giấy phép của tôi', 'My licenses'),
    subtitle: tr('Quyền sử dụng tài sản bạn đã có', 'Usage rights you hold'),
    backFallback: RouteNames.more,
    children: [
      Align(
        alignment: AlignmentDirectional.centerStart,
        child: TextButton.icon(
          onPressed: () => context.push(RouteNames.licenseVerify),
          style: TextButton.styleFrom(minimumSize: const Size(44, 44)),
          icon: const Icon(Icons.search_rounded, size: 18),
          label: Text(tr('Tra mã giấy phép', 'Check a license code')),
        ),
      ),
      AsyncView(
        value: ref.watch(myLicensesProvider),
        onRetry: () => ref.invalidate(myLicensesProvider),
        data: (items) => items.isEmpty
            ? JobPanel(
                child: AppText.body(
                  tr(
                    'Giấy phép sẽ xuất hiện ở đây sau khi đơn được thanh toán.',
                    'Licenses appear here once an order is paid.',
                  ),
                ),
              )
            : Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (final l in items)
                    Padding(
                      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                      child: Material(
                        color: AppColors.surface,
                        shape: RoundedRectangleBorder(
                          borderRadius: AppRadius.cardMD,
                          side: BorderSide(color: AppColors.border),
                        ),
                        child: ListTile(
                          shape: RoundedRectangleBorder(
                            borderRadius: AppRadius.cardMD,
                          ),
                          onTap: () => context.push(
                            RouteNames.licenseDetailPath(l.code),
                          ),
                          title: AppText.label(
                            l.assetTitle,
                            color: AppColors.textPrimary,
                          ),
                          subtitle: AppText.bodySM(
                            tr(
                              '${_tierText(l)}. Cấp ngày ${formatDate(l.issuedAt)}. ${_statusText(l)}.',
                              '${_tierText(l)}. Issued ${formatDate(l.issuedAt)}. ${_statusText(l)}.',
                            ),
                          ),
                          trailing: const Icon(Icons.chevron_right_rounded),
                        ),
                      ),
                    ),
                ],
              ),
      ),
    ],
  );
}

class LicenseDetailScreen extends ConsumerWidget {
  const LicenseDetailScreen({super.key, required this.code});
  final String code;

  @override
  Widget build(BuildContext context, WidgetRef ref) => JobWorkspaceFrame(
    title: tr('Chứng nhận giấy phép', 'License certificate'),
    backFallback: RouteNames.licenses,
    children: [
      AsyncView(
        value: ref.watch(myLicensesProvider),
        onRetry: () => ref.invalidate(myLicensesProvider),
        data: (items) {
          final license = items.where((l) => l.code == code).firstOrNull;
          return license == null
              ? JobPanel(
                  child: AppText.body(
                    tr(
                      'Không tìm thấy giấy phép này.',
                      'This license was not found.',
                    ),
                  ),
                )
              : _Certificate(license);
        },
      ),
    ],
  );
}

class _Certificate extends StatelessWidget {
  const _Certificate(this.license);
  final IssuedLicense license;

  @override
  Widget build(BuildContext context) {
    final l = license;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _CodePanel(l.code),
        const SizedBox(height: AppSpacing.sm),
        _Facts(l),
        if (l.projectName != null) ...[
          const SizedBox(height: AppSpacing.sm),
          AppText.bodySM(
            tr(
              'Tên dự án hiện công khai khi có người tra mã giấy phép này.',
              'The project name is shown publicly when someone checks this license code.',
            ),
          ),
        ],
        const SizedBox(height: AppSpacing.sm),
        JobPanel(
          child: ExpansionTile(
            tilePadding: EdgeInsets.zero,
            childrenPadding: EdgeInsets.zero,
            shape: const Border(),
            collapsedShape: const Border(),
            expandedCrossAxisAlignment: CrossAxisAlignment.start,
            title: AppText.label(
              tr('Điều khoản', 'Terms'),
              color: AppColors.textPrimary,
            ),
            children: [
              for (final term in licenseTerms(l.tier))
                Padding(
                  padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      AppText.label(term.title, color: AppColors.textPrimary),
                      AppText.bodySM(term.body),
                    ],
                  ),
                ),
            ],
          ),
        ),
      ],
    );
  }
}

class _CodePanel extends StatelessWidget {
  const _CodePanel(this.code);
  final String code;

  @override
  Widget build(BuildContext context) => JobPanel(
    child: Row(
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              AppText.bodySM(tr('Mã giấy phép', 'License code')),
              AppText.mono(code, color: AppColors.textPrimary),
            ],
          ),
        ),
        IconButton(
          tooltip: tr('Sao chép mã', 'Copy code'),
          constraints: const BoxConstraints.tightFor(width: 44, height: 44),
          onPressed: () async {
            await Clipboard.setData(ClipboardData(text: code));
            if (context.mounted) {
              ScaffoldMessenger.of(context)
                ..hideCurrentSnackBar()
                ..showSnackBar(
                  SnackBar(
                    content: Text(
                      tr('Đã sao chép mã giấy phép.', 'License code copied.'),
                    ),
                  ),
                );
            }
          },
          icon: const Icon(Icons.copy_rounded, size: 18),
        ),
      ],
    ),
  );
}

class _Facts extends StatelessWidget {
  const _Facts(this.license);
  final IssuedLicense license;

  @override
  Widget build(BuildContext context) {
    final l = license;
    return JobPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final (label, value) in [
            (
              tr('Tài sản', 'Asset'),
              tr(
                '${l.assetTitle}, phiên bản ${l.assetVersion}',
                '${l.assetTitle}, version ${l.assetVersion}',
              ),
            ),
            (tr('Loại giấy phép', 'License type'), _tierText(l)),
            (tr('Dự án', 'Project'), l.projectName ?? tr('Không có', 'None')),
            (tr('Ngày cấp', 'Issued on'), formatDate(l.issuedAt)),
            (tr('Trạng thái', 'Status'), _statusText(l)),
            (
              tr('Ghi nguồn', 'Attribution'),
              l.attributionRequired
                  ? tr('Bắt buộc', 'Required')
                  : tr('Không bắt buộc', 'Not required'),
            ),
            if (l.termsVersion case final version?)
              (tr('Phiên bản điều khoản', 'Terms version'), version),
          ])
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  AppText.bodySM(label),
                  AppText.body(value, color: AppColors.textPrimary),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

/// Anyone holding a code can check it; no buyer data is shown.
class LicenseVerifyScreen extends ConsumerStatefulWidget {
  const LicenseVerifyScreen({super.key});

  @override
  ConsumerState<LicenseVerifyScreen> createState() =>
      _LicenseVerifyScreenState();
}

class _LicenseVerifyScreenState extends ConsumerState<LicenseVerifyScreen> {
  final _code = TextEditingController();
  IssuedLicense? _result;
  String? _error;
  bool _busy = false;

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  Future<void> _check() async {
    final code = _code.text.trim();
    if (code.isEmpty || _busy) return;
    setState(() {
      _busy = true;
      _error = null;
      _result = null;
    });
    try {
      final found = await ref.read(licensesRepositoryProvider).verify(code);
      if (mounted) setState(() => _result = found);
    } on ApiException catch (e) {
      if (mounted) {
        setState(
          () => _error = e.status == 404
              ? tr(
                  'Không tìm thấy giấy phép với mã này.',
                  'No license found with this code.',
                )
              : e.message,
        );
      }
    } on Object catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => JobWorkspaceFrame(
    title: tr('Tra mã giấy phép', 'Check a license code'),
    backFallback: RouteNames.licenses,
    children: [
      TextField(
        key: const Key('license-code'),
        controller: _code,
        textInputAction: TextInputAction.search,
        onSubmitted: (_) => _check(),
        decoration: InputDecoration(
          hintText: tr('Nhập mã giấy phép', 'Enter a license code'),
          suffixIcon: IconButton(
            tooltip: tr('Tra cứu', 'Check'),
            onPressed: _busy ? null : _check,
            icon: const Icon(Icons.search_rounded),
          ),
        ),
      ),
      const SizedBox(height: AppSpacing.md),
      if (_busy) const Center(child: CircularProgressIndicator()),
      if (_error case final error?) AppText.body(error, color: AppColors.error),
      if (_result case final found?) ...[
        AppText.label(
          found.active
              ? tr('Giấy phép hợp lệ', 'Valid license')
              : tr('Giấy phép không còn hiệu lực', 'License no longer valid'),
          color: AppColors.textPrimary,
        ),
        const SizedBox(height: AppSpacing.sm),
        _Facts(found),
        const SizedBox(height: AppSpacing.sm),
        AppText.bodySM(
          tr(
            'Thông tin người mua được bảo mật. Trang này chỉ xác minh quyền sử dụng đã được cấp.',
            'Buyer details are kept private. This page only verifies that usage rights were granted.',
          ),
        ),
      ],
    ],
  );
}
