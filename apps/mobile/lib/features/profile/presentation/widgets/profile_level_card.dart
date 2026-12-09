import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/router/route_names.dart';
import '../../../../shared/widgets/app_text.dart';
import '../../data/profile_level.dart';
import '../../data/profile_models.dart';
import '../../../../core/config/app_prefs.dart';

/// Where the profile stands and what is still missing.
class ProfileLevelCard extends StatelessWidget {
  const ProfileLevelCard({super.key, required this.profile});

  final Profile profile;

  @override
  Widget build(BuildContext context) {
    final lv = profileLevel(profile);
    final title = 'Level ${lv.level}: ${profileLevelNames[lv.level - 1]}';
    if (lv.l2Done && lv.kyc) {
      return AppText.label(
        tr('$title. Hồ sơ đã đầy đủ.', '$title. Your profile is complete.'),
      );
    }
    final actions = <(String, String)>[
      for (final item in lv.l2Missing)
        switch (item) {
          L2Item.headline => (
            tr('Thêm tiêu đề', 'Add a title'),
            RouteNames.profileEdit,
          ),
          L2Item.bio => (
            tr('Thêm giới thiệu', 'Add an intro'),
            RouteNames.profileEdit,
          ),
          L2Item.skills => (
            tr('Thêm kỹ năng', 'Add skills'),
            RouteNames.profileSkills,
          ),
        },
      if (!lv.kyc)
        (
          tr('Xác minh danh tính', 'Identity verification'),
          RouteNames.profileKyc,
        ),
      for (final item in lv.suggestions)
        switch (item) {
          ProfileSuggestion.avatar => (
            tr('Ảnh đại diện', 'Avatar'),
            RouteNames.profileEdit,
          ),
          ProfileSuggestion.portfolio => (
            'Link portfolio',
            RouteNames.profileEdit,
          ),
          ProfileSuggestion.social => (
            tr('Mạng xã hội', 'Social links'),
            RouteNames.profileEdit,
          ),
        },
    ];
    return DecoratedBox(
      decoration: BoxDecoration(
        color: AppColors.surface,
        border: Border.all(color: AppColors.border),
        borderRadius: AppRadius.cardMD,
      ),
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.md),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            AppText.label(title),
            const SizedBox(height: AppSpacing.sm),
            Semantics(
              label: tr('Cấp ${lv.level} trên 3', 'Level ${lv.level} of 3'),
              child: Row(
                children: [
                  for (var i = 1; i <= 3; i++) ...[
                    if (i > 1) const SizedBox(width: AppSpacing.xs),
                    Expanded(
                      child: Container(
                        height: 4,
                        decoration: BoxDecoration(
                          color: i <= lv.level
                              ? AppColors.primary
                              : AppColors.borderSoft,
                          borderRadius: BorderRadius.circular(2),
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: AppSpacing.xs),
            Wrap(
              spacing: AppSpacing.xs,
              children: [
                for (final (label, route) in actions)
                  TextButton(
                    style: TextButton.styleFrom(
                      minimumSize: const Size(44, 44),
                      padding: const EdgeInsets.symmetric(
                        horizontal: AppSpacing.sm,
                      ),
                    ),
                    onPressed: () => context.push(route),
                    child: Text(label),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
