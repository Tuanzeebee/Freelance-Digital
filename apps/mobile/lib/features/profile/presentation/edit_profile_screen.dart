import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/media/pick_image.dart';
import '../../../shared/widgets/async_view.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/profile_models.dart';
import '../providers/profile_providers.dart';
import 'widgets/profile_ui.dart';

/// One editable text field: API key, label, max length, validator.
typedef _Spec = (
  String key,
  String label,
  int max,
  String? Function(String value)? check,
);

String? _email(String v) =>
    v.isEmpty || RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(v)
    ? null
    : 'Email chưa hợp lệ.';

String? _country(String v) => v.isEmpty || RegExp(r'^[A-Za-z]{2}$').hasMatch(v)
    ? null
    : 'Mã quốc gia gồm 2 chữ cái, ví dụ VN.';

String? _link(String v) => v.isEmpty || v.startsWith('https://')
    ? null
    : 'Link cần bắt đầu bằng https://';

/// T15: every profile field the backend accepts; no hourly rate (owner
/// decision 13/11/2026) and no AI assist (X19).
const _identity = <_Spec>[
  ('display_name', 'Tên hiển thị', 100, null),
  ('headline', 'Tiêu đề', 160, null),
  ('username', 'Username (đổi được một lần)', 30, null),
];
const _contact = <_Spec>[
  ('country', 'Quốc gia (mã 2 chữ, ví dụ VN)', 2, _country),
  ('location', 'Vị trí', 100, null),
  ('timezone', 'Múi giờ (ví dụ Asia/Ho_Chi_Minh)', 64, null),
  ('contact_email', 'Email liên hệ', 254, _email),
  ('github', 'GitHub', 100, null),
  ('twitter', 'Twitter', 100, null),
  ('telegram', 'Telegram', 100, null),
  ('portfolio_url', 'Link portfolio', 300, _link),
];

String _valueOf(Profile p, String key) =>
    switch (key) {
      'display_name' => p.displayName,
      'headline' => p.headline,
      'username' => p.username,
      'bio' => p.bio,
      'country' => p.country,
      'location' => p.location,
      'timezone' => p.timezone,
      'contact_email' => p.contactEmail,
      'github' => p.github,
      'twitter' => p.twitter,
      'telegram' => p.telegram,
      'portfolio_url' => p.portfolioUrl,
      _ => null,
    } ??
    '';

class EditProfileScreen extends ConsumerWidget {
  const EditProfileScreen({super.key, required this.inbox});

  final InboxPreview inbox;

  @override
  Widget build(BuildContext context, WidgetRef ref) => AsyncView(
    value: ref.watch(myProfileProvider),
    onRetry: () => ref.read(myProfileProvider.notifier).reload(),
    data: (p) => _EditForm(profile: p, inbox: inbox),
  );
}

class _EditForm extends ConsumerStatefulWidget {
  const _EditForm({required this.profile, required this.inbox});

  final Profile profile;
  final InboxPreview inbox;

  @override
  ConsumerState<_EditForm> createState() => _EditFormState();
}

class _EditFormState extends ConsumerState<_EditForm> {
  final _form = GlobalKey<FormState>();
  final _skill = TextEditingController();
  late final _text = {
    for (final (key, _, _, _) in [
      ..._identity,
      ('bio', '', 0, null),
      ..._contact,
    ])
      key: TextEditingController(text: _valueOf(widget.profile, key)),
  };
  late final _skills = List<ProfileSkill>.of(widget.profile.skills);
  String? _skillError;
  bool _showAllSkills = false;
  bool _busy = false;

  @override
  void dispose() {
    for (final c in _text.values) {
      c.dispose();
    }
    _skill.dispose();
    super.dispose();
  }

  void _say(String message) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));

  Future<void> _addSkill(String raw) async {
    final name = raw.trim().toLowerCase();
    if (name.isEmpty) return;
    final catalog = await ref.read(skillCatalogProvider.future);
    final match = catalog
        .where((s) => s.name.toLowerCase() == name)
        .firstOrNull;
    setState(() {
      if (match == null) {
        _skillError = 'Kỹ năng không có trong danh mục.';
        return;
      }
      _skillError = null;
      if (!_skills.any((s) => s.skillId == match.id)) {
        _skills.add(
          ProfileSkill(
            skillId: match.id,
            name: match.name,
            category: match.category,
          ),
        );
        _showAllSkills = true;
      }
      _skill.clear();
    });
  }

  Future<void> _chooseAvatar() async {
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      builder: (sheet) => SafeArea(
        child: Wrap(
          children: [
            const ListTile(
              title: Text('Ảnh đại diện', style: AppTypography.headingMD),
            ),
            ListTile(
              leading: const Icon(Icons.photo_library_outlined),
              title: const Text('Chọn từ thư viện'),
              onTap: () => Navigator.pop(sheet, ImageSource.gallery),
            ),
            ListTile(
              leading: const Icon(Icons.photo_camera_outlined),
              title: const Text('Chụp ảnh'),
              onTap: () => Navigator.pop(sheet, ImageSource.camera),
            ),
          ],
        ),
      ),
    );
    if (source == null || !mounted) return;
    final picked = await ref.read(pickImageProvider)(source);
    if (picked == null || !mounted) return;
    await _guard(() async {
      await ref
          .read(profileRepositoryProvider)
          .uploadAvatar(picked.bytes, picked.name);
      await ref.read(myProfileProvider.notifier).reload();
      _say('Đã cập nhật ảnh đại diện.');
    });
  }

  Future<void> _guard(Future<void> Function() action) async {
    setState(() => _busy = true);
    try {
      await action();
    } on Object catch (e) {
      if (mounted) _say(errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _save() async {
    if (_busy || !_form.currentState!.validate()) return;
    final changes = {
      for (final MapEntry(:key, value: c) in _text.entries)
        if (c.text.trim() != _valueOf(widget.profile, key))
          key: key == 'country' ? c.text.trim().toUpperCase() : c.text.trim(),
    };
    final ids = [for (final s in _skills) s.skillId];
    final skillsChanged =
        ids.join(',') !=
        [for (final s in widget.profile.skills) s.skillId].join(',');
    await _guard(() async {
      final repo = ref.read(profileRepositoryProvider);
      if (changes.isNotEmpty) await repo.update(changes);
      if (skillsChanged) await repo.setSkills(_skills);
      await ref.read(myProfileProvider.notifier).reload();
      if (!mounted) return;
      final messenger = ScaffoldMessenger.of(context);
      if (context.canPop()) {
        context.pop();
      } else {
        context.go(RouteNames.profile);
      }
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(const SnackBar(content: Text('Đã lưu hồ sơ.')));
    });
  }

  InputDecoration _field({String? hint, String? label}) => InputDecoration(
    hintText: hint,
    labelText: label,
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

  Widget _input(_Spec spec) {
    final (key, label, max, check) = spec;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: TextFormField(
        key: Key('profile-$key'),
        controller: _text[key],
        maxLength: max,
        style: AppTypography.sized(13).copyWith(color: AppColors.textPrimary),
        decoration: _field(label: label).copyWith(counterText: ''),
        validator: check == null ? null : (v) => check((v ?? '').trim()),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = widget.profile;
    return ProfileFrame(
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
              const Text('Chỉnh sửa hồ sơ', style: AppTypography.headingLG),
              const SizedBox(height: 12),
              const Text('Ảnh đại diện', style: AppTypography.headingSM),
              const SizedBox(height: 7),
              Row(
                children: [
                  ProfileAvatar(image: p.avatarUrl, name: p.name, size: 76),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        ProfileAction(
                          'Thay đổi ảnh',
                          Icons.photo_camera_outlined,
                          _busy ? () {} : _chooseAvatar,
                          neutral: true,
                        ),
                        const Text(
                          'JPG hoặc PNG, tối đa 5 MB',
                          style: AppTypography.bodySM,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              for (final spec in _identity) _input(spec),
              const SizedBox(height: 4),
              const Text('Giới thiệu bản thân', style: AppTypography.headingSM),
              const SizedBox(height: 5),
              TextFormField(
                key: const Key('profile-bio'),
                controller: _text['bio'],
                minLines: 3,
                maxLines: 5,
                maxLength: 1000,
                style: AppTypography.sized(
                  13,
                ).copyWith(color: AppColors.textPrimary),
                decoration: _field(),
              ),
              const SizedBox(height: 14),
              const Text('Kỹ năng', style: AppTypography.headingSM),
              Wrap(
                spacing: 4,
                children: [
                  for (final skill
                      in _showAllSkills ? _skills : _skills.take(7))
                    InputChip(
                      label: Text(skill.name),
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
                key: const Key('profile-skill'),
                controller: _skill,
                maxLength: 40,
                onSubmitted: _addSkill,
                decoration: _field(hint: 'Thêm kỹ năng (ví dụ: Python)')
                    .copyWith(
                      counterText: '',
                      errorText: _skillError,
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
              const SizedBox(height: 14),
              const Text('Liên hệ', style: AppTypography.headingSM),
              const SizedBox(height: 7),
              for (final spec in _contact) _input(spec),
            ],
          ),
        ),
      ),
    );
  }
}
