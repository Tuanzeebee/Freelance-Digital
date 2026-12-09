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
import '../../../core/config/app_prefs.dart';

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
    : tr('Email chưa hợp lệ.', 'The email is not valid.');

String? _country(String v) => v.isEmpty || RegExp(r'^[A-Za-z]{2}$').hasMatch(v)
    ? null
    : tr(
        'Mã quốc gia gồm 2 chữ cái, ví dụ VN.',
        'A country code has 2 letters, e.g. VN.',
      );

String? _link(String v) => v.isEmpty || v.startsWith('https://')
    ? null
    : tr('Link cần bắt đầu bằng https://', 'Links must start with https://');

/// T15: every profile field the backend accepts; no hourly rate (owner
/// decision 13/11/2026) and no AI assist (X19).
List<_Spec> get _identity => [
  ('display_name', tr('Tên hiển thị', 'Display name'), 100, null),
  ('headline', tr('Tiêu đề', 'Title'), 160, null),
  (
    'username',
    tr('Username (đổi được một lần)', 'Username (can change once)'),
    30,
    null,
  ),
];
List<_Spec> get _contact => [
  (
    'country',
    tr('Quốc gia (mã 2 chữ, ví dụ VN)', 'Country (2-letter code, e.g. VN)'),
    2,
    _country,
  ),
  ('location', tr('Vị trí', 'Location'), 100, null),
  (
    'timezone',
    tr('Múi giờ (ví dụ Asia/Ho_Chi_Minh)', 'Time zone (e.g. Asia/Ho_Chi_Minh)'),
    64,
    null,
  ),
  ('contact_email', tr('Email liên hệ', 'Contact email'), 254, _email),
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
  late final _text = {
    for (final (key, _, _, _) in [
      ..._identity,
      ('bio', '', 0, null),
      ..._contact,
    ])
      key: TextEditingController(text: _valueOf(widget.profile, key)),
  };
  bool _showAllSkills = false;
  bool _busy = false;

  @override
  void dispose() {
    for (final c in _text.values) {
      c.dispose();
    }
    super.dispose();
  }

  void _say(String message) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));

  Future<void> _chooseAvatar() async {
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      builder: (sheet) => SafeArea(
        child: Wrap(
          children: [
            ListTile(
              title: Text(
                tr('Ảnh đại diện', 'Avatar'),
                style: AppTypography.headingMD,
              ),
            ),
            ListTile(
              leading: const Icon(Icons.photo_library_outlined),
              title: Text(tr('Chọn từ thư viện', 'Choose from library')),
              onTap: () => Navigator.pop(sheet, ImageSource.gallery),
            ),
            ListTile(
              leading: const Icon(Icons.photo_camera_outlined),
              title: Text(tr('Chụp ảnh', 'Take photo')),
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
      _say(tr('Đã cập nhật ảnh đại diện.', 'Avatar updated.'));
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
    await _guard(() async {
      final repo = ref.read(profileRepositoryProvider);
      if (changes.isNotEmpty) await repo.update(changes);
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
        ..showSnackBar(
          SnackBar(content: Text(tr('Đã lưu hồ sơ.', 'Profile saved.'))),
        );
    });
  }

  InputDecoration _field({String? hint, String? label}) => InputDecoration(
    hintText: hint,
    labelText: label,
    isDense: true,
    contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
    border: OutlineInputBorder(
      borderRadius: AppRadius.input,
      borderSide: BorderSide(color: AppColors.border),
    ),
    enabledBorder: OutlineInputBorder(
      borderRadius: AppRadius.input,
      borderSide: BorderSide(color: AppColors.border),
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
        tr('Lưu cập nhật', 'Save changes'),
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
              Text(
                tr('Chỉnh sửa hồ sơ', 'Edit profile'),
                style: AppTypography.headingLG,
              ),
              const SizedBox(height: 12),
              Text(
                tr('Ảnh đại diện', 'Avatar'),
                style: AppTypography.headingSM,
              ),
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
                          tr('Thay đổi ảnh', 'Change photo'),
                          Icons.photo_camera_outlined,
                          _busy ? () {} : _chooseAvatar,
                          neutral: true,
                        ),
                        Text(
                          tr(
                            'JPG hoặc PNG, tối đa 5 MB',
                            'JPG or PNG, up to 5 MB',
                          ),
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
              Text(
                tr('Giới thiệu bản thân', 'About you'),
                style: AppTypography.headingSM,
              ),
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
              Text(tr('Kỹ năng', 'Skills'), style: AppTypography.headingSM),
              const SizedBox(height: 5),
              // Chosen on the skill tag screen: catalog search and proposals.
              Wrap(
                spacing: 4,
                runSpacing: 4,
                children: [
                  for (final skill
                      in _showAllSkills ? p.skills : p.skills.take(7))
                    Chip(
                      label: Text(skill.name),
                      labelStyle: AppTypography.labelSM,
                      labelPadding: const EdgeInsets.symmetric(horizontal: 2),
                      backgroundColor: AppColors.surfaceSecondary,
                      shape: const StadiumBorder(),
                      side: BorderSide(color: AppColors.borderSoft),
                      visualDensity: VisualDensity.compact,
                    ),
                  if (p.skills.length > 7 && !_showAllSkills)
                    ActionChip(
                      label: Text('+${p.skills.length - 7}'),
                      labelStyle: AppTypography.labelSM,
                      side: BorderSide.none,
                      backgroundColor: AppColors.surfaceSecondary,
                      onPressed: () => setState(() => _showAllSkills = true),
                    ),
                  ActionChip(
                    key: const Key('profile-skill-add'),
                    avatar: const Icon(
                      Icons.add_rounded,
                      size: 18,
                      color: AppColors.primary,
                    ),
                    label: Text(
                      p.skills.isEmpty
                          ? tr('Thêm kỹ năng', 'Add skills')
                          : tr('Thêm / sửa kỹ năng', 'Add / edit skills'),
                    ),
                    labelStyle: AppTypography.labelSM.copyWith(
                      color: AppColors.primary,
                    ),
                    shape: const StadiumBorder(),
                    side: BorderSide(
                      color: AppColors.primary.withValues(alpha: .3),
                    ),
                    backgroundColor: AppColors.surface,
                    visualDensity: VisualDensity.compact,
                    onPressed: () => context.push(RouteNames.profileSkills),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              Text(tr('Liên hệ', 'Contact'), style: AppTypography.headingSM),
              const SizedBox(height: 7),
              for (final spec in _contact) _input(spec),
            ],
          ),
        ),
      ),
    );
  }
}
