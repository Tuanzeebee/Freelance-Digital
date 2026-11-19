import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/providers/core_providers.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/app_text.dart';
import '../../../shared/widgets/async_view.dart';
import '../../auth/providers/me_provider.dart';
import '../../jobs/presentation/widgets/job_workspace_ui.dart';

// The same lists as the public /delete-account page.
const _deleted = [
  'Email, tên hiển thị, ảnh đại diện và hồ sơ công khai',
  'Ví đã liên kết, liên kết đăng nhập Google hoặc Privy, xác thực hai bước',
  'Kỹ năng và portfolio',
  'Ảnh giấy tờ và ảnh chân dung dùng để xác minh danh tính',
  'Mã thiết bị nhận thông báo',
  'Nội dung tin nhắn bạn đã gửi và tệp đính kèm trong chat',
];

const _kept = [
  'Đơn hàng, hoá đơn, tranh chấp và báo cáo vi phạm có liên quan, gắn với mã tài khoản đã ẩn danh',
  'Nhật ký kiểm toán và đánh giá đã ẩn danh',
  'Số giấy tờ ở dạng đã băm, chỉ để chống gian lận',
  'Dữ liệu đã ghi lên blockchain, vì không thể sửa hoặc xoá',
];

class DeleteAccountScreen extends ConsumerStatefulWidget {
  const DeleteAccountScreen({super.key});

  @override
  ConsumerState<DeleteAccountScreen> createState() =>
      _DeleteAccountScreenState();
}

class _DeleteAccountScreenState extends ConsumerState<DeleteAccountScreen> {
  final _confirm = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _confirm.dispose();
    super.dispose();
  }

  Future<void> _delete() async {
    final messenger = ScaffoldMessenger.of(context);
    final auth = ref.read(authControllerProvider);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final purgeAt = await ref
          .read(meRepositoryProvider)
          .requestDeletion(_confirm.text.trim());
      // Ending the session clears the biometric token; the router goes to login.
      await auth.signOut();
      messenger.showSnackBar(
        SnackBar(
          duration: const Duration(seconds: 8),
          content: Text(
            'Đã nhận yêu cầu. Dữ liệu dự kiến được xoá vào '
            '${formatDate(purgeAt.toLocal())}.',
          ),
        ),
      );
    } on Object catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _list(String title, List<String> items) => Padding(
    padding: const EdgeInsets.only(bottom: AppSpacing.xl),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title, style: AppTypography.headingSM),
        const SizedBox(height: AppSpacing.xs),
        for (final item in items)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.xs),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const AppText.body('•  '),
                Expanded(child: AppText.body(item)),
              ],
            ),
          ),
      ],
    ),
  );

  @override
  Widget build(BuildContext context) {
    final me = ref.watch(currentMeProvider).value;
    final expected = me == null
        ? ''
        : me.email.isNotEmpty
        ? me.email
        : me.username ?? '';
    return JobWorkspaceFrame(
      title: 'Xoá tài khoản',
      backFallback: RouteNames.settings,
      children: [
        _list('Dữ liệu sẽ bị xoá', _deleted),
        _list('Dữ liệu được giữ lại', _kept),
        const AppText.body(
          'Bạn sẽ bị đăng xuất và không đăng nhập lại được. '
          'Dữ liệu cá nhân được xoá sau 30 ngày.',
        ),
        const SizedBox(height: AppSpacing.md),
        const AppText.body(
          'Đơn hàng, hợp đồng hoặc tranh chấp đang chạy vẫn tiếp tục và có '
          'thể bị ảnh hưởng. Hãy hoàn tất chúng trước.',
          color: AppColors.warning,
        ),
        const SizedBox(height: AppSpacing.xl),
        if (expected.isEmpty)
          const AppText.body('Hãy đăng nhập để xoá tài khoản.')
        else ...[
          TextField(
            controller: _confirm,
            autocorrect: false,
            enableSuggestions: false,
            keyboardType: TextInputType.emailAddress,
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(labelText: 'Nhập $expected'),
          ),
          if (_error case final error?) ...[
            const SizedBox(height: AppSpacing.sm),
            AppText.bodySM(error, color: AppColors.error),
          ],
          const SizedBox(height: AppSpacing.lg),
          SizedBox(
            width: double.infinity,
            child: FilledButton(
              style: FilledButton.styleFrom(
                backgroundColor: AppColors.error,
                foregroundColor: Colors.white,
              ),
              onPressed:
                  !_busy &&
                      _confirm.text.trim().toLowerCase() ==
                          expected.toLowerCase()
                  ? _delete
                  : null,
              child: const Text('Xoá tài khoản'),
            ),
          ),
        ],
      ],
    );
  }
}
