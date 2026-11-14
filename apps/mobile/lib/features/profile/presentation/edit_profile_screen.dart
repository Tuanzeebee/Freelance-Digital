import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/profile_preview.dart';
import 'widgets/profile_ui.dart';

class EditProfileScreen extends StatefulWidget {
  const EditProfileScreen({
    super.key,
    required this.profile,
    required this.inbox,
  });

  final ProfilePreview profile;
  final InboxPreview inbox;

  @override
  State<EditProfileScreen> createState() => _EditProfileScreenState();
}

class _EditProfileScreenState extends State<EditProfileScreen> {
  static const _bioSuggestion =
      'Lập trình viên chuyên phát triển sản phẩm số hiện đại với thế mạnh Web3, AI và ứng dụng web hiệu suất cao. Luôn hướng tới giải pháp sáng tạo và giá trị bền vững cho doanh nghiệp.';
  static const _skillSuggestions = ['Python', 'AWS', 'Docker', 'Figma'];
  final _form = GlobalKey<FormState>();
  final _skill = TextEditingController();
  late final _bio = TextEditingController(text: widget.profile.details.bio);
  late final _rate = TextEditingController(
    text: widget.profile.details.hourlyRate.toString(),
  );
  late final _skills = List<String>.of(widget.profile.details.skills);
  late String _avatar = widget.profile.details.avatar;
  bool _showAllSkills = false;

  @override
  void dispose() {
    _bio.dispose();
    _rate.dispose();
    _skill.dispose();
    super.dispose();
  }

  void _addSkill(String raw) {
    final name = raw.trim();
    if (name.isEmpty ||
        _skills.any((skill) => skill.toLowerCase() == name.toLowerCase())) {
      return;
    }
    setState(() {
      _skills.add(name);
      _showAllSkills = true;
    });
    _skill.clear();
  }

  Future<void> _chooseAvatar() async {
    final picked = await showModalBottomSheet<String>(
      context: context,
      builder: (context) => SafeArea(
        child: Wrap(
          children: [
            const ListTile(
              title: Text('Chọn ảnh mẫu', style: AppTypography.headingMD),
            ),
            for (final (image, label) in [
              ('minh', 'Ảnh mặc định'),
              ('assistant', 'Ảnh minh họa'),
            ])
              ListTile(
                leading: ProfileAvatar(image: image, size: 36),
                title: Text(label),
                selected: _avatar == image,
                onTap: () => Navigator.pop(context, image),
              ),
          ],
        ),
      ),
    );
    if (mounted && picked != null) setState(() => _avatar = picked);
  }

  void _save() {
    if (!_form.currentState!.validate()) return;
    widget.profile.save(
      ProfileDetails(
        avatar: _avatar,
        bio: _bio.text.trim(),
        skills: List.unmodifiable(_skills),
        hourlyRate: int.parse(_rate.text),
      ),
    );
    final messenger = ScaffoldMessenger.of(context);
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(RouteNames.profile);
    }
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(
        const SnackBar(content: Text('Đã lưu hồ sơ trong phiên xem trước.')),
      );
  }

  InputDecoration _field({String? hint, String? suffix}) => InputDecoration(
    hintText: hint,
    suffixText: suffix,
    isDense: true,
    contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
    border: OutlineInputBorder(
      borderRadius: AppRadius.input,
      borderSide: const BorderSide(color: AppColors.border),
    ),
    enabledBorder: OutlineInputBorder(
      borderRadius: AppRadius.input,
      borderSide: const BorderSide(color: AppColors.border),
    ),
  );

  @override
  Widget build(BuildContext context) => ProfileFrame(
    inbox: widget.inbox,
    editing: true,
    footer: ProfileAction(
      'Lưu cập nhật',
      Icons.save_outlined,
      _save,
      primary: true,
    ),
    child: Padding(
      padding: profileInset,
      child: Form(
        key: _form,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'AI cập nhật thông tin',
                        style: AppTypography.headingLG,
                      ),
                      const SizedBox(height: 3),
                      Text(
                        'Trợ lý AI giúp bạn tối ưu hồ sơ chuyên nghiệp hơn',
                        style: AppTypography.sized(
                          11,
                          base: AppTypography.bodySM,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                const SizedBox(
                  width: 62,
                  height: 62,
                  child: ProfileImage('assistant'),
                ),
              ],
            ),
            const Text('Ảnh đại diện', style: AppTypography.headingSM),
            const SizedBox(height: 7),
            Row(
              children: [
                ProfileAvatar(image: _avatar, size: 76),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      ProfileAction(
                        'Thay đổi ảnh',
                        Icons.photo_camera_outlined,
                        _chooseAvatar,
                        neutral: true,
                      ),
                      const Text(
                        'Ảnh có sẵn trong bản xem trước',
                        style: AppTypography.bodySM,
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            const Text('Giới thiệu bản thân', style: AppTypography.headingSM),
            const SizedBox(height: 5),
            TextFormField(
              key: const Key('profile-bio'),
              controller: _bio,
              minLines: 3,
              maxLines: 5,
              maxLength: 500,
              style: AppTypography.sized(
                13,
              ).copyWith(color: AppColors.textPrimary),
              decoration: _field(),
            ),
            Container(
              padding: const EdgeInsets.fromLTRB(11, 5, 11, 10),
              decoration: BoxDecoration(
                color: AppColors.aiSurface,
                borderRadius: AppRadius.cardSM,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Icon(
                        Icons.auto_awesome_rounded,
                        color: AppColors.aiAccent,
                        size: 18,
                      ),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(
                          'Gợi ý từ AI',
                          style: AppTypography.labelLG.copyWith(
                            color: AppColors.aiAccent,
                          ),
                        ),
                      ),
                      TextButton(
                        onPressed: () => _bio.text = _bioSuggestion,
                        style: TextButton.styleFrom(
                          padding: const EdgeInsets.symmetric(horizontal: 8),
                          textStyle: AppTypography.labelSM,
                        ),
                        child: const Text('Sử dụng'),
                      ),
                    ],
                  ),
                  Text(
                    _bioSuggestion,
                    style: AppTypography.bodySM.copyWith(
                      color: AppColors.textPrimary,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),
            const Text('Kỹ năng', style: AppTypography.headingSM),
            Wrap(
              spacing: 4,
              children: [
                for (final skill in _showAllSkills ? _skills : _skills.take(7))
                  InputChip(
                    label: Text(skill),
                    labelStyle: AppTypography.labelSM,
                    labelPadding: const EdgeInsets.symmetric(horizontal: 2),
                    backgroundColor: AppColors.surfaceSecondary,
                    shape: const StadiumBorder(),
                    side: const BorderSide(color: AppColors.borderSoft),
                    visualDensity: VisualDensity.compact,
                    onDeleted: () => setState(() => _skills.remove(skill)),
                  ),
                if (_skills.length > 7 && !_showAllSkills)
                  ActionChip(
                    label: Text('+${_skills.length - 7}'),
                    labelStyle: AppTypography.labelSM,
                    side: BorderSide.none,
                    backgroundColor: AppColors.surfaceSecondary,
                    onPressed: () => setState(() => _showAllSkills = true),
                  ),
              ],
            ),
            TextField(
              controller: _skill,
              maxLength: 24,
              onSubmitted: _addSkill,
              decoration: _field(hint: 'Thêm kỹ năng (ví dụ: Python)').copyWith(
                counterText: '',
                suffixIcon: IconButton(
                  tooltip: 'Thêm kỹ năng',
                  onPressed: () => _addSkill(_skill.text),
                  icon: const Icon(
                    Icons.add_circle_outline_rounded,
                    color: AppColors.primary,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 7),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              decoration: BoxDecoration(
                color: AppColors.primary.withValues(alpha: .07),
                borderRadius: AppRadius.cardSM,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Icon(
                        Icons.auto_awesome_rounded,
                        color: AppColors.primary,
                        size: 17,
                      ),
                      const SizedBox(width: 5),
                      Flexible(
                        child: Text(
                          'Đề xuất kỹ năng từ AI',
                          style: AppTypography.labelLG.copyWith(
                            color: AppColors.primary,
                          ),
                        ),
                      ),
                    ],
                  ),
                  Wrap(
                    spacing: 5,
                    children: [
                      for (final skill in _skillSuggestions)
                        if (!_skills.any(
                          (added) => added.toLowerCase() == skill.toLowerCase(),
                        ))
                          ActionChip(
                            label: Text('$skill +'),
                            labelStyle: AppTypography.labelSM,
                            labelPadding: const EdgeInsets.symmetric(
                              horizontal: 2,
                            ),
                            backgroundColor: AppColors.surface,
                            shape: const StadiumBorder(),
                            side: BorderSide.none,
                            onPressed: () => _addSkill(skill),
                            visualDensity: VisualDensity.compact,
                          ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                const Flexible(
                  child: Text('Mức giá dịch vụ', style: AppTypography.labelLG),
                ),
                const SizedBox(width: 12),
                Expanded(
                  flex: 2,
                  child: TextFormField(
                    controller: _rate,
                    keyboardType: TextInputType.number,
                    inputFormatters: [
                      FilteringTextInputFormatter.digitsOnly,
                      LengthLimitingTextInputFormatter(10),
                    ],
                    decoration: _field(suffix: '₫/giờ'),
                    validator: (raw) => (int.tryParse(raw ?? '') ?? -1) < 0
                        ? 'Nhập mức giá'
                        : null,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    ),
  );
}
