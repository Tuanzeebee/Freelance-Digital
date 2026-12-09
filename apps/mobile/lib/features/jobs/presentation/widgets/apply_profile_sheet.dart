import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../shared/widgets/async_view.dart';
import '../../../profile/data/profile_level.dart';
import '../../../profile/data/profile_models.dart';
import '../../../profile/providers/profile_providers.dart';
import '../../../../core/config/app_prefs.dart';

/// Collects only what applying still needs; the application form stays as it
/// was underneath.
Future<void> showApplyProfileSheet(
  BuildContext context,
  Profile profile,
  List<ApplyItem> missing,
) => showModalBottomSheet<void>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  showDragHandle: true,
  builder: (_) => _ApplyProfileSheet(profile: profile, missing: missing),
);

class _ApplyProfileSheet extends ConsumerStatefulWidget {
  const _ApplyProfileSheet({required this.profile, required this.missing});

  final Profile profile;
  final List<ApplyItem> missing;

  @override
  ConsumerState<_ApplyProfileSheet> createState() => _ApplyProfileSheetState();
}

class _ApplyProfileSheetState extends ConsumerState<_ApplyProfileSheet> {
  final _headline = TextEditingController();
  final _picked = <CatalogSkill>[];
  bool _busy = false;
  String? _error;

  bool get _needsHeadline => widget.missing.contains(ApplyItem.headline);
  bool get _needsSkill => widget.missing.contains(ApplyItem.skills);
  bool get _ready =>
      (!_needsHeadline || _headline.text.trim().isNotEmpty) &&
      (!_needsSkill || _picked.isNotEmpty);

  @override
  void dispose() {
    _headline.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    final repo = ref.read(profileRepositoryProvider);
    try {
      if (_needsHeadline) {
        await repo.update({'headline': _headline.text.trim()});
      }
      if (_needsSkill) {
        await repo.setSkills([
          ...widget.profile.skills,
          for (final s in _picked)
            ProfileSkill(skillId: s.id, name: s.name, category: s.category),
        ]);
      }
      await ref.read(myProfileProvider.notifier).reload();
      if (mounted) Navigator.pop(context);
    } on Object catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
    padding: EdgeInsets.fromLTRB(
      AppSpacing.xl,
      0,
      AppSpacing.xl,
      AppSpacing.xl + MediaQuery.viewInsetsOf(context).bottom,
    ),
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          tr('Bổ sung hồ sơ', 'Complete profile'),
          style: AppTypography.headingLG,
        ),
        const SizedBox(height: AppSpacing.xs),
        Text(
          tr(
            'Khách hàng đọc phần này đầu tiên khi xem ứng tuyển.',
            'Clients read this first when they look at your application.',
          ),
          style: AppTypography.bodySM,
        ),
        const SizedBox(height: AppSpacing.lg),
        if (_needsHeadline) ...[
          TextField(
            key: const Key('apply-headline'),
            controller: _headline,
            maxLength: 160,
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(
              labelText: tr('Tiêu đề hồ sơ', 'Profile title'),
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
        ],
        if (_needsSkill) ...[
          Text(tr('Kỹ năng', 'Skills'), style: AppTypography.headingSM),
          const SizedBox(height: AppSpacing.xs),
          AsyncView(
            value: ref.watch(skillCatalogProvider),
            onRetry: () => ref.invalidate(skillCatalogProvider),
            data: (catalog) => Wrap(
              spacing: AppSpacing.xs,
              children: [
                for (final skill in catalog.take(24))
                  FilterChip(
                    label: Text(skill.name),
                    selected: _picked.contains(skill),
                    onSelected: (on) => setState(
                      () => on ? _picked.add(skill) : _picked.remove(skill),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.md),
        ],
        if (_error case final error?) ...[
          Text(
            error,
            style: AppTypography.bodySM.copyWith(color: AppColors.error),
          ),
          const SizedBox(height: AppSpacing.sm),
        ],
        FilledButton(
          onPressed: _ready && !_busy ? _save : null,
          child: Text(tr('Lưu hồ sơ', 'Save profile')),
        ),
      ],
    ),
  );
}
