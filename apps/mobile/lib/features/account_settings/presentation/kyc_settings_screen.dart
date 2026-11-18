import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/providers/core_providers.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/media/pick_image.dart';
import '../../../shared/widgets/async_view.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/kyc_repository.dart';
import 'kyc_disclosure_screen.dart';
import '../providers/kyc_providers.dart';
import 'widgets/account_settings_ui.dart';

enum _Slot { front, back }

/// `dd/mm/yyyy` → date; null when it is not a real day.
DateTime? _parseDay(String raw) {
  final m = RegExp(r'^(\d{1,2})/(\d{1,2})/(\d{4})$').firstMatch(raw.trim());
  if (m == null) return null;
  final d = DateTime(int.parse(m[3]!), int.parse(m[2]!), int.parse(m[1]!));
  return d.day == int.parse(m[1]!) && d.month == int.parse(m[2]!) ? d : null;
}

/// T12: declared data, document photos, consent, a selfie holding the
/// challenge code, then review status and rejection reasons.
class KycSettingsScreen extends ConsumerWidget {
  const KycSettingsScreen({super.key, required this.inbox});

  final InboxPreview inbox;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final status = ref.watch(kycStatusProvider);
    final current = status.value;
    final locked =
        current != null &&
        (current.status == 'approved' ||
            current.status == 'pending' ||
            current.status.startsWith('ai_') ||
            (current.cooldownUntil?.isAfter(DateTime.now()) ?? false));
    return AsyncView(
      value: status,
      onRetry: () => ref.invalidate(kycStatusProvider),
      data: (submission) =>
          _KycForm(inbox: inbox, submission: submission, locked: locked),
    );
  }
}

class _KycForm extends ConsumerStatefulWidget {
  const _KycForm({
    required this.inbox,
    required this.submission,
    required this.locked,
  });

  final InboxPreview inbox;
  final KycSubmission? submission;
  final bool locked;

  @override
  ConsumerState<_KycForm> createState() => _KycFormState();
}

class _KycFormState extends ConsumerState<_KycForm> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _dob = TextEditingController();
  final _number = TextEditingController();
  final _expiry = TextEditingController();
  KycDocType _doc = KycDocType.cccd;
  bool _noExpiry = false;
  bool _consent = false;
  bool _disclosed = false;
  final _photos = <_Slot, List<int>>{};
  KycChallenge? _challenge;
  bool _selfie = false;
  String? _error;
  bool _busy = false;

  @override
  void dispose() {
    for (final c in [_name, _dob, _number, _expiry]) {
      c.dispose();
    }
    super.dispose();
  }

  bool get _demo => !ref.read(appConfigProvider).apiConfigured;

  Future<void> _guard(Future<void> Function() action) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } on Object catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Asked once, before the first photo is taken or chosen.
  Future<bool> _disclose() async {
    if (_disclosed) return true;
    final agreed = await confirmKycDisclosure(context);
    if (mounted) _disclosed = agreed;
    return agreed && mounted;
  }

  Future<void> _pickDocument(_Slot slot, String title) async {
    if (!await _disclose() || !mounted) return;
    final source = await showModalBottomSheet<String>(
      context: context,
      builder: (sheet) => SafeArea(
        child: Wrap(
          children: [
            ListTile(title: Text(title, style: AppTypography.headingMD)),
            ListTile(
              leading: const Icon(Icons.photo_camera_outlined),
              title: const Text('Chụp ảnh'),
              onTap: () => Navigator.pop(sheet, 'camera'),
            ),
            ListTile(
              leading: const Icon(Icons.photo_library_outlined),
              title: const Text('Chọn từ thư viện'),
              onTap: () => Navigator.pop(sheet, 'gallery'),
            ),
            if (_demo)
              ListTile(
                leading: const Icon(Icons.image_outlined),
                title: const Text('Dùng ảnh mẫu'),
                onTap: () => Navigator.pop(sheet, 'sample'),
              ),
          ],
        ),
      ),
    );
    if (source == null || !mounted) return;
    final bytes = source == 'sample'
        ? const <int>[0]
        : (await ref.read(pickImageProvider)(
            source == 'camera' ? ImageSource.camera : ImageSource.gallery,
          ))?.bytes;
    if (bytes != null && mounted) setState(() => _photos[slot] = bytes);
  }

  Future<void> _takeSelfie() async {
    if (!_consent) {
      setState(
        () => _error = 'Hãy đồng ý điều khoản trước khi chụp chân dung.',
      );
      return;
    }
    if (!await _disclose() || !mounted) return;
    await _guard(() async {
      final repo = ref.read(kycRepositoryProvider);
      final current = _challenge;
      final challenge =
          current != null && current.expiresAt.isAfter(DateTime.now())
          ? current
          : await repo.startChallenge();
      _challenge = challenge;
      if (!mounted) return;
      final go = await showDialog<bool>(
        context: context,
        builder: (dialog) => AlertDialog(
          title: const Text('Trước khi chụp ảnh'),
          scrollable: true,
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Viết mã này lên một tờ giấy:'),
              const SizedBox(height: 8),
              Center(
                child: Text(
                  challenge.code,
                  style: AppTypography.headingLG.copyWith(letterSpacing: 4),
                ),
              ),
              const SizedBox(height: 10),
              const Text(
                '• Cầm giấy tờ tùy thân thật của bạn, không dùng ảnh chụp hay màn hình.\n'
                '• Cầm tờ giấy có viết mã cạnh khuôn mặt.\n'
                '• Khuôn mặt, giấy tờ và mã đều phải rõ, không bị lóa hay che khuất.',
                style: AppTypography.bodySM,
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialog, false),
              child: const Text('Huỷ'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(dialog, true),
              child: Text(_demo ? 'Dùng ảnh mẫu' : 'Mở camera'),
            ),
          ],
        ),
      );
      if (go != true || !mounted) return;
      final bytes = _demo
          ? const <int>[0]
          : (await ref.read(pickImageProvider)(
              ImageSource.camera,
              camera: CameraDevice.front,
            ))?.bytes;
      if (bytes == null) return;
      await repo.uploadSelfie(challenge.id, bytes);
      if (mounted) setState(() => _selfie = true);
    });
  }

  Future<void> _submit() async {
    final valid = _form.currentState!.validate();
    final photos =
        _photos.containsKey(_Slot.front) &&
        (!_doc.needsBack || _photos.containsKey(_Slot.back)) &&
        _selfie;
    if (!photos) {
      setState(() => _error = 'Vui lòng chụp đủ ảnh giấy tờ và chân dung.');
    }
    if (!valid || !photos || _busy) return;
    await _guard(() async {
      try {
        await ref
            .read(kycRepositoryProvider)
            .submit(
              KycSubmitRequest(
                doc: _doc,
                name: _name.text,
                dob: _parseDay(_dob.text)!,
                number: _number.text,
                expiry: _noExpiry ? null : _parseDay(_expiry.text),
                challengeId: _challenge!.id,
                front: _photos[_Slot.front]!,
                back: _doc.needsBack ? _photos[_Slot.back] : null,
              ),
            );
      } on Object catch (e) {
        if (e is ApiException && e.code == 'KYC_CHALLENGE_INVALID') {
          _challenge = null;
          _selfie = false;
        }
        rethrow;
      }
      ref.invalidate(kycStatusProvider);
    });
  }

  InputDecoration _field(String label, {String? hint}) =>
      accountField(hint: hint).copyWith(labelText: label);

  @override
  Widget build(BuildContext context) {
    final sub = widget.submission;
    final approved = sub?.status == 'approved';
    final waiting = sub != null && !approved && sub.status != 'rejected';
    final frontLabel = _doc.needsBack ? 'Mặt trước' : 'Trang thông tin';
    return AccountSettingsFrame(
      inbox: widget.inbox,
      title: 'Xác minh danh tính (KYC)',
      description:
          'Hoàn tất xác minh danh tính để tăng độ tin cậy và mở khóa các tính năng trên Prova.',
      footer: widget.locked
          ? null
          : AccountAction('Gửi xác minh', onPressed: _busy ? null : _submit),
      child: Form(
        key: _form,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AccountSteps(
              active: approved
                  ? 3
                  : waiting
                  ? 2
                  : 0,
              steps: const [
                ('Tải lên\ngiấy tờ', Icons.upload_rounded),
                ('OCR hỗ trợ\nkiểm tra', Icons.document_scanner_outlined),
                ('Admin\nduyệt', Icons.person_outline_rounded),
                ('Hoàn tất\nVerified', Icons.verified_user_outlined),
              ],
            ),
            const SizedBox(height: 20),
            if (sub != null) ...[_StatusPanel(sub), const SizedBox(height: 14)],
            if (!widget.locked) ..._formFields(frontLabel),
            const SizedBox(height: 12),
            const _AfterApproval(),
          ],
        ),
      ),
    );
  }

  List<Widget> _formFields(String frontLabel) => [
    const Text('Loại giấy tờ tùy thân', style: AppTypography.headingSM),
    Wrap(
      spacing: 12,
      children: [
        for (final type in KycDocType.values)
          Semantics(
            selected: type == _doc,
            child: InkWell(
              onTap: () => setState(() {
                if (_doc != type) {
                  _doc = type;
                  _photos.clear();
                }
              }),
              borderRadius: AppRadius.input,
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 44),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      type == _doc
                          ? Icons.radio_button_checked
                          : Icons.radio_button_off,
                      color: type == _doc
                          ? AppColors.primary
                          : AppColors.textHint,
                      size: 19,
                    ),
                    const SizedBox(width: 5),
                    Flexible(
                      child: Text(type.label, style: AppTypography.bodySM),
                    ),
                  ],
                ),
              ),
            ),
          ),
      ],
    ),
    const SizedBox(height: 7),
    const Text('Thông tin trên giấy tờ', style: AppTypography.headingSM),
    const SizedBox(height: 8),
    TextFormField(
      key: const Key('kyc-name'),
      controller: _name,
      textCapitalization: TextCapitalization.characters,
      decoration: _field('Họ và tên'),
      validator: (v) =>
          (v ?? '').trim().length < 2 ? 'Nhập họ tên như trên giấy tờ.' : null,
    ),
    const SizedBox(height: 8),
    TextFormField(
      key: const Key('kyc-dob'),
      controller: _dob,
      keyboardType: TextInputType.datetime,
      decoration: _field('Ngày sinh', hint: 'dd/mm/yyyy'),
      validator: (v) {
        final d = _parseDay(v ?? '');
        return d == null || d.isAfter(DateTime.now())
            ? 'Nhập ngày sinh dạng dd/mm/yyyy.'
            : null;
      },
    ),
    const SizedBox(height: 8),
    TextFormField(
      key: const Key('kyc-number'),
      controller: _number,
      decoration: _field('Số giấy tờ'),
      validator: (v) => _doc.validNumber(v ?? '') ? null : _doc.numberHint,
    ),
    const SizedBox(height: 8),
    if (!_noExpiry)
      TextFormField(
        key: const Key('kyc-expiry'),
        controller: _expiry,
        keyboardType: TextInputType.datetime,
        decoration: _field('Ngày hết hạn', hint: 'dd/mm/yyyy'),
        validator: (v) {
          final d = _parseDay(v ?? '');
          return d == null || d.isBefore(DateTime.now())
              ? 'Nhập ngày hết hạn còn hiệu lực (dd/mm/yyyy).'
              : null;
        },
      ),
    CheckboxListTile(
      value: _noExpiry,
      onChanged: (v) => setState(() => _noExpiry = v ?? false),
      contentPadding: EdgeInsets.zero,
      dense: true,
      controlAffinity: ListTileControlAffinity.leading,
      title: const Text('Không thời hạn', style: AppTypography.bodySM),
    ),
    const Text('Tải lên hình ảnh giấy tờ', style: AppTypography.headingSM),
    const SizedBox(height: 8),
    Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: _UploadTile(
            art: 'id-front',
            title: frontLabel,
            detail: _doc.label,
            picked: _photos.containsKey(_Slot.front),
            onTap: () => _pickDocument(_Slot.front, frontLabel),
          ),
        ),
        if (_doc.needsBack) ...[
          const SizedBox(width: 8),
          Expanded(
            child: _UploadTile(
              art: 'id-back',
              title: 'Mặt sau',
              detail: _doc.label,
              picked: _photos.containsKey(_Slot.back),
              onTap: () => _pickDocument(_Slot.back, 'Mặt sau'),
            ),
          ),
        ],
      ],
    ),
    const SizedBox(height: 14),
    const AccountPanel(
      tint: AppColors.surfaceSecondary,
      child: Text(
        'Cách Prova xử lý giấy tờ của bạn:\n'
        '• Mục đích: xác minh danh tính để phòng chống gian lận và cho phép rút tiền.\n'
        '• Ảnh được mã hóa và chỉ người duyệt được cấp quyền mới xem được. Mỗi lần xem đều được ghi lại.\n'
        '• Ảnh bị xóa ngay sau khi có kết quả duyệt, hoặc sau 30 ngày nếu chưa được duyệt.\n'
        '• Sau khi duyệt, Prova chỉ giữ họ tên, ngày hết hạn giấy tờ, mã băm của số giấy tờ và của ảnh.',
        style: AppTypography.bodySM,
      ),
    ),
    CheckboxListTile(
      key: const Key('kyc-consent'),
      value: _consent,
      onChanged: (v) => setState(() => _consent = v ?? false),
      contentPadding: EdgeInsets.zero,
      controlAffinity: ListTileControlAffinity.leading,
      title: const Text(
        'Tôi đồng ý cho Prova xử lý giấy tờ và ảnh chân dung của tôi cho mục đích trên, và xác nhận đây là giấy tờ của chính tôi.',
        style: AppTypography.bodySM,
      ),
    ),
    const Text('Ảnh chân dung xác thực', style: AppTypography.headingSM),
    const SizedBox(height: 8),
    _UploadTile(
      art: 'selfie',
      title: 'Chụp chân dung',
      detail: 'Cầm giấy tờ và tờ giấy có mã cạnh khuôn mặt',
      picked: _selfie,
      onTap: _busy ? () {} : _takeSelfie,
    ),
    if (_error != null) ...[
      const SizedBox(height: 6),
      Text(
        _error!,
        style: AppTypography.bodySM.copyWith(color: AppColors.error),
      ),
    ],
  ];
}

class _StatusPanel extends StatelessWidget {
  const _StatusPanel(this.sub);

  final KycSubmission sub;

  @override
  Widget build(BuildContext context) {
    final (title, lines, tint) = switch (sub.status) {
      'approved' => (
        'Đã xác minh danh tính',
        [?sub.verifiedName],
        AppColors.verifiedBg,
      ),
      'rejected' => (
        'Hồ sơ bị từ chối',
        [
          ?kycRejections[sub.rejectCode],
          ?sub.rejectReason,
          if (sub.cooldownUntil?.isAfter(DateTime.now()) ?? false)
            'Bạn có thể gửi lại từ ${formatDateTime(sub.cooldownUntil!.toLocal())}.',
        ],
        AppColors.surfaceSecondary,
      ),
      _ => (
        'Hồ sơ đang chờ duyệt',
        const [
          'Người duyệt kiểm tra giấy tờ và chân dung trước khi cấp huy hiệu.',
        ],
        AppColors.surfaceSecondary,
      ),
    };
    return AccountPanel(
      tint: tint,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: AppTypography.headingMD),
          for (final line in lines) ...[
            const SizedBox(height: 6),
            Text(line, style: AppTypography.bodySM),
          ],
        ],
      ),
    );
  }
}

class _AfterApproval extends StatelessWidget {
  const _AfterApproval();

  @override
  Widget build(BuildContext context) => AccountPanel(
    tint: AppColors.verifiedBg,
    child: Row(
      children: [
        const Icon(
          Icons.verified_user_rounded,
          color: AppColors.verified,
          size: 25,
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Sau khi được duyệt',
                style: AppTypography.labelMD.copyWith(
                  color: AppColors.textPrimary,
                ),
              ),
              const Text(
                'Hồ sơ sẽ hiển thị huy hiệu Verified.',
                style: AppTypography.bodySM,
              ),
            ],
          ),
        ),
        const SizedBox(width: 6),
        Semantics(
          label: 'Huy hiệu được cấp sau khi duyệt',
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: AppColors.surface,
              borderRadius: AppRadius.chip,
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(
                    Icons.check_circle_rounded,
                    size: 14,
                    color: AppColors.verified,
                  ),
                  const SizedBox(width: 3),
                  Text(
                    'Verified',
                    style: AppTypography.labelSM.copyWith(
                      color: AppColors.textPrimary,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    ),
  );
}

class _UploadTile extends StatelessWidget {
  const _UploadTile({
    required this.art,
    required this.title,
    required this.detail,
    required this.picked,
    required this.onTap,
  });

  final String art, title, detail;
  final bool picked;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => CustomPaint(
    foregroundPainter: _DashedOutline(
      picked ? AppColors.primary : AppColors.border,
    ),
    child: Material(
      color: AppColors.surfaceSecondary.withValues(alpha: .55),
      borderRadius: AppRadius.cardSM,
      child: InkWell(
        onTap: onTap,
        borderRadius: AppRadius.cardSM,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 102),
          child: Padding(
            padding: const EdgeInsets.all(10),
            child: LayoutBuilder(
              builder: (context, constraints) {
                final photo = Image.asset(
                  '$accountMedia$art.png',
                  width: art == 'selfie' ? 88 : 48,
                  height: art == 'selfie' ? 82 : 38,
                  fit: BoxFit.contain,
                  excludeFromSemantics: true,
                );
                final copy = Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(title, style: AppTypography.labelLG),
                    Text(detail, style: AppTypography.bodySM),
                    const SizedBox(height: 4),
                    Text(
                      picked ? 'Đã có ảnh' : 'Nhấn để chụp hoặc chọn ảnh',
                      style: AppTypography.labelSM.copyWith(
                        color: AppColors.primary,
                      ),
                    ),
                  ],
                );
                if (constraints.maxWidth /
                        MediaQuery.textScalerOf(context).scale(1) <
                    127) {
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [photo, const SizedBox(height: 4), copy],
                  );
                }
                return Row(
                  children: [
                    photo,
                    const SizedBox(width: 8),
                    Expanded(child: copy),
                  ],
                );
              },
            ),
          ),
        ),
      ),
    ),
  );
}

class _DashedOutline extends CustomPainter {
  const _DashedOutline(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final border = AppRadius.cardSM.toRRect(Offset.zero & size).deflate(.5);
    final path = Path()..addRRect(border);
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke;
    for (final metric in path.computeMetrics()) {
      for (double at = 0; at < metric.length; at += 7) {
        canvas.drawPath(metric.extractPath(at, at + 4), paint);
      }
    }
  }

  @override
  bool shouldRepaint(_DashedOutline oldDelegate) => oldDelegate.color != color;
}
