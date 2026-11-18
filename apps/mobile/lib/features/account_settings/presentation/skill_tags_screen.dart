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

/// Picks skills from the catalog (`GET /skills`); saving replaces the whole
/// set (`PUT /profiles/me/skills`).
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
  late final _selected = [
    for (final s in widget.profile.skills)
      CatalogSkill(id: s.skillId, name: s.name, category: s.category ?? ''),
  ];
  String _query = '';
  bool _busy = false;

  Future<void> _save() async {
    if (_busy) return;
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    try {
      final current = {for (final s in widget.profile.skills) s.skillId: s};
      await ref.read(profileRepositoryProvider).setSkills([
        for (final s in _selected)
          current[s.id] ??
              ProfileSkill(skillId: s.id, name: s.name, category: s.category),
      ]);
      await ref.read(myProfileProvider.notifier).reload();
      if (!mounted) return;
      context.go(RouteNames.profile);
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
          !_selected.any((selected) => selected.id == skill.id) &&
          skill.name.toLowerCase().contains(_query),
    );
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
            onChanged: (query) =>
                setState(() => _query = query.trim().toLowerCase()),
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
          Wrap(
            spacing: 6,
            children: [
              for (final skill in _selected)
                InputChip(
                  label: Text(skill.name),
                  labelStyle: AppTypography.labelMD.copyWith(
                    color: AppColors.textOnDark,
                  ),
                  labelPadding: const EdgeInsets.symmetric(horizontal: 2),
                  padding: const EdgeInsets.symmetric(horizontal: 6),
                  backgroundColor: AppColors.primary,
                  deleteIconColor: AppColors.textOnDark,
                  deleteIcon: const Icon(Icons.close_rounded, size: 15),
                  side: BorderSide.none,
                  shape: const StadiumBorder(),
                  visualDensity: VisualDensity.compact,
                  onDeleted: () => setState(() => _selected.remove(skill)),
                ),
            ],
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
                  onPressed: () => setState(() => _selected.add(skill)),
                ),
            ],
          ),
        ],
      ),
    );
  }
}
