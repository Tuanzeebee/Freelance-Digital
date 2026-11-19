import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/async_view.dart';
import '../../inbox/data/inbox_preview.dart';
import '../../profile/data/profile_models.dart';
import '../../profile/providers/profile_providers.dart';
import 'widgets/account_settings_ui.dart';

const _levels = [
  ('beginner', 'Cơ bản'),
  ('intermediate', 'Trung bình'),
  ('expert', 'Chuyên gia'),
];

const _maxYears = 50;

// The same categories as web `lib/skillCategories.ts`.
const _categories = [
  ('frontend', 'Frontend'),
  ('backend', 'Backend'),
  ('blockchain', 'Blockchain & Web3'),
  ('design', 'Thiết kế'),
  ('mobile', 'Di động'),
  ('data-ai', 'Dữ liệu & AI'),
  ('content', 'Nội dung'),
  ('other', 'Khác'),
];

/// `Trung bình, 3 năm`.
String skillDetail(ProfileSkill skill) {
  final level = [
    for (final (value, label) in _levels)
      if (value == skill.level) label,
  ].firstOrNull;
  return [?level, if (skill.years != null) '${skill.years} năm'].join(', ');
}

/// The server's duplicate check ignores case, accents and punctuation.
String _skillKey(String name) => name
    .toLowerCase()
    .replaceAll('đ', 'd')
    .replaceAll(RegExp(r'[^\p{L}\p{N}+#]', unicode: true), '');

/// Picks skills from the catalog (`GET /skills`); saving replaces the whole
/// set (`PUT /profiles/me/skills`), with each skill's level and years.
class SkillTagsScreen extends ConsumerWidget {
  const SkillTagsScreen({super.key, required this.inbox});

  final InboxPreview inbox;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(myProfileProvider);
    final catalog = ref.watch(skillCatalogProvider);
    return AsyncView(
      value: profile,
      onRetry: () => ref.read(myProfileProvider.notifier).reload(),
      data: (p) => AsyncView(
        value: catalog,
        onRetry: () => ref.invalidate(skillCatalogProvider),
        data: (all) => _SkillTags(profile: p, catalog: all, inbox: inbox),
      ),
    );
  }
}

class _SkillTags extends ConsumerStatefulWidget {
  const _SkillTags({
    required this.profile,
    required this.catalog,
    required this.inbox,
  });

  final Profile profile;
  final List<CatalogSkill> catalog;
  final InboxPreview inbox;

  @override
  ConsumerState<_SkillTags> createState() => _SkillTagsState();
}

class _SkillTagsState extends ConsumerState<_SkillTags> {
  late final _selected = [...widget.profile.skills];
  String _query = '';
  String _typed = '';
  bool _busy = false;

  void _add(CatalogSkill skill) => setState(
    () => _selected.add(
      ProfileSkill(
        skillId: skill.id,
        name: skill.name,
        category: skill.category,
      ),
    ),
  );

  Future<void> _edit(ProfileSkill skill) async {
    var level = skill.level;
    var years = skill.years ?? 0;
    final action = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, setSheet) => SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(skill.name, style: AppTypography.headingLG),
              const SizedBox(height: 8),
              RadioGroup<String>(
                groupValue: level,
                onChanged: (value) => setSheet(() => level = value),
                child: Column(
                  children: [
                    for (final (value, label) in _levels)
                      RadioListTile<String>(
                        value: value,
                        title: Text(label),
                        contentPadding: EdgeInsets.zero,
                      ),
                  ],
                ),
              ),
              Row(
                children: [
                  const Expanded(
                    child: Text('Số năm', style: AppTypography.headingSM),
                  ),
                  IconButton(
                    tooltip: 'Giảm một năm',
                    onPressed: years > 0 ? () => setSheet(() => years--) : null,
                    icon: const Icon(Icons.remove_rounded),
                  ),
                  Text('$years', style: AppTypography.headingSM),
                  IconButton(
                    tooltip: 'Thêm một năm',
                    onPressed: years < _maxYears
                        ? () => setSheet(() => years++)
                        : null,
                    icon: const Icon(Icons.add_rounded),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              FilledButton(
                onPressed: () => Navigator.pop(sheet, 'save'),
                child: const Text('Xong'),
              ),
              TextButton(
                onPressed: () => Navigator.pop(sheet, 'remove'),
                style: TextButton.styleFrom(foregroundColor: AppColors.error),
                child: const Text('Xoá kỹ năng'),
              ),
            ],
          ),
        ),
      ),
    );
    if (!mounted || action == null) return;
    final index = _selected.indexOf(skill);
    if (index < 0) return;
    setState(() {
      if (action == 'remove') {
        _selected.removeAt(index);
      } else {
        _selected[index] = skill.copyWith(level: level, years: years);
      }
    });
  }

  Future<void> _propose() async {
    final name = _typed;
    final category = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (sheet) => SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              title: Text('Nhóm của "$name"', style: AppTypography.headingMD),
            ),
            for (final (value, label) in _categories)
              ListTile(
                title: Text(label),
                onTap: () => Navigator.pop(sheet, value),
              ),
          ],
        ),
      ),
    );
    if (category == null || !mounted) return;
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    try {
      final skill = await ref
          .read(profileRepositoryProvider)
          .proposeSkill(name, category);
      if (!mounted) return;
      setState(() {
        if (!_selected.any((s) => s.skillId == skill.skillId)) {
          _selected.add(skill);
        }
      });
    } on Object catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorText(e))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _save() async {
    if (_busy) return;
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    try {
      await ref.read(profileRepositoryProvider).setSkills(_selected);
      await ref.read(myProfileProvider.notifier).reload();
      if (!mounted) return;
      // Back to where it was opened from (the profile editor keeps its edits).
      context.canPop() ? context.pop() : context.go(RouteNames.profile);
      messenger.showSnackBar(const SnackBar(content: Text('Đã lưu kỹ năng.')));
    } on Object catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorText(e))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final suggestions = widget.catalog.where(
      (skill) =>
          !_selected.any((selected) => selected.skillId == skill.id) &&
          skill.name.toLowerCase().contains(_query),
    );
    final typedKey = _skillKey(_typed);
    final canPropose =
        typedKey.length >= 2 &&
        _typed.length <= 40 &&
        !widget.catalog.any((s) => _skillKey(s.name) == typedKey) &&
        !_selected.any((s) => _skillKey(s.name) == typedKey);
    return AccountSettingsFrame(
      inbox: widget.inbox,
      avatar: 'avatar-freelancer',
      title: 'Thiết lập skill tags',
      description:
          'Chọn các kỹ năng phù hợp để AI có thể đề xuất công việc chính xác hơn cho bạn.',
      footer: AccountAction('Lưu kỹ năng', onPressed: _busy ? null : _save),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AccountPanel(
            tint: AppColors.primary.withValues(alpha: .045),
            child: Row(
              children: [
                const Icon(
                  Icons.psychology_outlined,
                  size: 36,
                  color: AppColors.primary,
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'AI Matching sử dụng kỹ năng này',
                        style: AppTypography.labelLG.copyWith(
                          color: AppColors.primary,
                        ),
                      ),
                      const SizedBox(height: 3),
                      const Text(
                        'Kỹ năng giúp AI gợi ý dự án phù hợp với năng lực và kinh nghiệm của Freelancer.',
                        style: AppTypography.bodySM,
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          TextField(
            key: const Key('account-skill-search'),
            decoration: accountField(
              hint: 'Tìm kỹ năng (React, UI/UX, Solidity…)',
              prefixIcon: const Icon(
                Icons.search_rounded,
                color: AppColors.textSecondary,
              ),
            ),
            onChanged: (query) => setState(() {
              _typed = query.trim();
              _query = _typed.toLowerCase();
            }),
          ),
          Row(
            children: [
              Expanded(
                child: Text(
                  'Kỹ năng đã chọn (${_selected.length})',
                  style: AppTypography.headingSM,
                ),
              ),
              TextButton(
                onPressed: _selected.isEmpty
                    ? null
                    : () => setState(_selected.clear),
                style: TextButton.styleFrom(textStyle: AppTypography.labelSM),
                child: const Text('Xóa tất cả'),
              ),
            ],
          ),
          if (_selected.isEmpty)
            const Text('Chưa chọn kỹ năng.', style: AppTypography.bodySM),
          for (final skill in _selected)
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(skill.name, style: AppTypography.labelLG),
              subtitle: skillDetail(skill).isEmpty
                  ? const Text(
                      'Chạm để chọn trình độ',
                      style: AppTypography.bodySM,
                    )
                  : Text(skillDetail(skill), style: AppTypography.bodySM),
              trailing: skill.pending
                  ? Text(
                      'Chờ duyệt',
                      style: AppTypography.labelSM.copyWith(
                        color: AppColors.warning,
                      ),
                    )
                  : const Icon(Icons.chevron_right_rounded),
              onTap: () => _edit(skill),
            ),
          const SizedBox(height: 10),
          const Divider(color: AppColors.borderSoft),
          const SizedBox(height: 5),
          Text(
            _query.isEmpty ? 'Kỹ năng gợi ý phổ biến' : 'Kết quả tìm kiếm',
            style: AppTypography.headingSM,
          ),
          const SizedBox(height: 4),
          const Text(
            'Chọn từ danh sách kỹ năng chuẩn hóa của Prova.',
            style: AppTypography.bodySM,
          ),
          const SizedBox(height: 5),
          if (suggestions.isEmpty)
            const Text(
              'Không tìm thấy kỹ năng để thêm.',
              style: AppTypography.bodySM,
            ),
          if (canPropose)
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: TextButton(
                onPressed: _busy ? null : _propose,
                child: Text('Đề xuất "$_typed"'),
              ),
            ),
          Wrap(
            spacing: 6,
            children: [
              for (final skill in suggestions.take(
                _query.isEmpty ? 12 : widget.catalog.length,
              ))
                ActionChip(
                  label: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Flexible(child: Text(skill.name)),
                      const SizedBox(width: 6),
                      const Icon(
                        Icons.add_rounded,
                        color: AppColors.primary,
                        size: 16,
                      ),
                    ],
                  ),
                  labelStyle: AppTypography.labelMD,
                  labelPadding: const EdgeInsets.symmetric(horizontal: 2),
                  padding: const EdgeInsets.symmetric(horizontal: 7),
                  shape: const StadiumBorder(),
                  side: const BorderSide(color: AppColors.border),
                  visualDensity: VisualDensity.compact,
                  onPressed: () => _add(skill),
                ),
            ],
          ),
        ],
      ),
    );
  }
}
