import 'package:flutter/material.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/account_settings_preview.dart';
import 'widgets/account_settings_ui.dart';

/// The `doc_type` values user-service accepts: `cccd`, `cmnd`, `passport`.
enum _DocumentType {
  cccd('CCCD'),
  cmnd('CMND'),
  passport('Hộ chiếu');

  const _DocumentType(this.label);
  final String label;
}

enum _ImageSlot { front, back, selfie }

class KycSettingsScreen extends StatefulWidget {
  const KycSettingsScreen({
    super.key,
    required this.preview,
    required this.inbox,
  });

  final AccountSettingsPreview preview;
  final InboxPreview inbox;

  @override
  State<KycSettingsScreen> createState() => _KycSettingsScreenState();
}

class _KycSettingsScreenState extends State<KycSettingsScreen> {
  _DocumentType _document = _DocumentType.cccd;
  final _picked = <_ImageSlot>{};
  bool _showError = false;

  Future<void> _pick(_ImageSlot slot, String title, String art) async {
    final accepted = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (context) => SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(title, style: AppTypography.headingMD),
              const SizedBox(height: 12),
              Image.asset(
                '$accountMedia$art.png',
                height: 76,
                excludeFromSemantics: true,
              ),
              const SizedBox(height: 10),
              const Text('Dùng ảnh minh họa để thử giao diện.'),
              const SizedBox(height: 10),
              AccountAction(
                'Dùng ảnh mẫu',
                onPressed: () => Navigator.pop(context, true),
              ),
            ],
          ),
        ),
      ),
    );
    if (!mounted || accepted != true) return;
    setState(() {
      _picked.add(slot);
      _showError = false;
    });
  }

  Future<void> _submit() async {
    if (!_picked.containsAll([_ImageSlot.front, _ImageSlot.selfie]) ||
        (_document != _DocumentType.passport &&
            !_picked.contains(_ImageSlot.back))) {
      setState(() => _showError = true);
      return;
    }
    final accepted = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Gửi xác minh mẫu'),
        content: const Text(
          'Bạn đang thử luồng xác minh với ảnh minh họa. Hồ sơ mẫu sẽ chuyển sang trạng thái chờ duyệt.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Hủy'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Đồng ý gửi mẫu'),
          ),
        ],
      ),
    );
    if (!mounted || accepted != true) return;
    setState(() => widget.preview.kycSubmitted = true);
  }

  @override
  Widget build(BuildContext context) {
    final submitted = widget.preview.kycSubmitted;
    final needsBack = _document != _DocumentType.passport;
    final frontLabel = needsBack ? 'Mặt trước' : 'Trang thông tin';
    return AccountSettingsFrame(
      inbox: widget.inbox,
      title: 'Xác minh danh tính (KYC)',
      description:
          'Hoàn tất xác minh danh tính để tăng độ tin cậy và mở khóa các tính năng trên Prova.',
      footer: AccountAction(
        submitted ? 'Đang chờ duyệt mẫu' : 'Gửi xác minh',
        onPressed: submitted ? null : _submit,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AccountSteps(
            active: submitted ? 2 : 0,
            steps: const [
              ('Tải lên\ngiấy tờ', Icons.upload_rounded),
              ('OCR hỗ trợ\nkiểm tra', Icons.document_scanner_outlined),
              ('Admin\nduyệt', Icons.person_outline_rounded),
              ('Hoàn tất\nVerified', Icons.verified_user_outlined),
            ],
          ),
          const SizedBox(height: 20),
          if (submitted)
            const AccountPanel(
              tint: AppColors.surfaceSecondary,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Hồ sơ mẫu đang chờ duyệt',
                    style: AppTypography.headingMD,
                  ),
                  SizedBox(height: 6),
                  Text(
                    'Người duyệt kiểm tra giấy tờ và selfie trước khi cấp huy hiệu.',
                    style: AppTypography.bodySM,
                  ),
                ],
              ),
            )
          else ...[
            const Text('Loại giấy tờ tùy thân', style: AppTypography.headingSM),
            Wrap(
              spacing: 12,
              children: [
                for (final type in _DocumentType.values)
                  Semantics(
                    selected: type == _document,
                    child: InkWell(
                      onTap: () => setState(() {
                        if (_document != type) {
                          _document = type;
                          _picked.clear();
                          _showError = false;
                        }
                      }),
                      borderRadius: AppRadius.input,
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(minHeight: 44),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              type == _document
                                  ? Icons.radio_button_checked
                                  : Icons.radio_button_off,
                              color: type == _document
                                  ? AppColors.primary
                                  : AppColors.textHint,
                              size: 19,
                            ),
                            const SizedBox(width: 5),
                            Flexible(
                              child: Text(
                                type.label,
                                style: AppTypography.bodySM,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 7),
            const Text(
              'Tải lên hình ảnh giấy tờ',
              style: AppTypography.headingSM,
            ),
            const SizedBox(height: 8),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: _UploadTile(
                    art: 'id-front',
                    title: frontLabel,
                    detail: _document.label,
                    picked: _picked.contains(_ImageSlot.front),
                    onTap: () =>
                        _pick(_ImageSlot.front, frontLabel, 'id-front'),
                  ),
                ),
                if (needsBack) ...[
                  const SizedBox(width: 8),
                  Expanded(
                    child: _UploadTile(
                      art: 'id-back',
                      title: 'Mặt sau',
                      detail: _document.label,
                      picked: _picked.contains(_ImageSlot.back),
                      onTap: () => _pick(_ImageSlot.back, 'Mặt sau', 'id-back'),
                    ),
                  ),
                ],
              ],
            ),
            const SizedBox(height: 14),
            const Text('Ảnh selfie xác thực', style: AppTypography.headingSM),
            const SizedBox(height: 8),
            _UploadTile(
              art: 'selfie',
              title: 'Chụp ảnh selfie',
              detail: 'Giữ khuôn mặt rõ ràng, đủ sáng',
              picked: _picked.contains(_ImageSlot.selfie),
              onTap: () =>
                  _pick(_ImageSlot.selfie, 'Chụp ảnh selfie', 'selfie'),
            ),
            if (_showError) ...[
              const SizedBox(height: 6),
              Text(
                'Vui lòng chọn đủ ảnh mẫu.',
                style: AppTypography.bodySM.copyWith(color: AppColors.error),
              ),
            ],
          ],
          const SizedBox(height: 12),
          AccountPanel(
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
                      padding: const EdgeInsets.symmetric(
                        horizontal: 6,
                        vertical: 4,
                      ),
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
          ),
        ],
      ),
    );
  }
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
                      picked ? 'Đã chọn ảnh mẫu' : 'Nhấn để chọn ảnh mẫu',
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
