import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/profile_preview.dart';
import '../../../shared/widgets/app_text.dart';
import 'widgets/profile_ui.dart';

class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key, required this.profile, required this.inbox});

  final ProfilePreview profile;
  final InboxPreview inbox;

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  int _tab = 0;
  bool _showAllSkills = false;

  @override
  Widget build(BuildContext context) => ProfileFrame(
        inbox: widget.inbox,
        child: ListenableBuilder(
          listenable: widget.profile,
          builder: (context, _) {
            const sample = ProfileSample.minh;
            final details = widget.profile.details;
            final rate = details.hourlyRate.toString().replaceAllMapped(
                  RegExp(r'\B(?=(\d{3})+(?!\d))'),
                  (_) => '.',
                );
            return Padding(
              padding: profileInset,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text('Hồ sơ cá nhân', style: AppTypography.headingLG),
                  const SizedBox(height: 12),
                  LayoutBuilder(
                      builder: (context, constraints) => Row(
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              ProfileAvatar(
                                  image: details.avatar == 'minh'
                                      ? 'minh-profile'
                                      : details.avatar,
                                  size: (constraints.maxWidth * .37)
                                      .clamp(86.0, 128.0),
                                  available: true),
                              const SizedBox(width: 12),
                              Expanded(
                                  child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Align(
                                    alignment: Alignment.centerRight,
                                    child: ProfileAction(
                                        'Chỉnh sửa',
                                        Icons.edit_outlined,
                                        () => context
                                            .push(RouteNames.profileEdit),
                                        neutral: true),
                                  ),
                                  const SizedBox(height: 12),
                                  const ProfileIdentity(profile: sample),
                                  const SizedBox(height: 7),
                                ],
                              )),
                            ],
                          )),
                  const SizedBox(height: 12),
                  Text(details.bio,
                      style: AppTypography.bodyMD
                          .copyWith(color: AppColors.textPrimary)),
                  const SizedBox(height: 12),
                  ProfileSkills(
                    skills: _showAllSkills
                        ? details.skills
                        : details.skills.take(7).toList(),
                    extra: details.skills.length > 7
                        ? ActionChip(
                            label: Text(_showAllSkills
                                ? 'Thu gọn'
                                : '+${details.skills.length - 7}'),
                            onPressed: () => setState(
                                () => _showAllSkills = !_showAllSkills),
                            visualDensity: VisualDensity.compact,
                            shape: const StadiumBorder(),
                            side: BorderSide.none,
                            backgroundColor: AppColors.surfaceSecondary,
                          )
                        : null,
                  ),
                  const SizedBox(height: 16),
                  Container(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 12, vertical: 13),
                    decoration: BoxDecoration(
                        color: AppColors.surfaceSecondary,
                        borderRadius: AppRadius.cardSM),
                    child: Row(children: [
                      const Icon(Icons.monetization_on_rounded,
                          color: AppColors.primary, size: 30),
                      const SizedBox(width: 9),
                      Expanded(
                          child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('$rate ₫/giờ', style: AppTypography.price),
                          const Text('Mức giá dịch vụ',
                              style: AppTypography.bodySM),
                        ],
                      )),
                      const SizedBox(width: 8),
                      Expanded(
                          child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('● Đang nhận việc',
                              style: AppTypography.labelMD
                                  .copyWith(color: AppColors.verified)),
                          const Text('Sẵn sàng hợp tác',
                              style: AppTypography.bodySM),
                        ],
                      )),
                    ]),
                  ),
                  const SizedBox(height: 12),
                  ProfileTabs(
                    labels: const [
                      'Tổng quan',
                      'Tài sản',
                      'Đánh giá',
                      'On-chain'
                    ],
                    selected: _tab,
                    onSelected: (index) => setState(() => _tab = index),
                  ),
                  const SizedBox(height: 16),
                  switch (_tab) {
                    1 => ProfileAssetStrip(assets: sample.assets),
                    2 => const ProfileReview(sample),
                    3 => Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const ProfileChainCard(sample),
                          const SizedBox(height: 12),
                          ProfileAction(
                              'Xem portfolio đầy đủ',
                              Icons.folder_open_outlined,
                              () => context.push(RouteNames.portfolio)),
                        ],
                      ),
                    _ => const ProfileStats(profile: sample),
                  },
                  const SizedBox(height: 20),
                  const AppText.headingSM('Hoạt động của tôi'),
                  const SizedBox(height: 8),
                  const _SettingsList(_SettingsList.activity),
                  const SizedBox(height: 20),
                  const AppText.headingSM('Cài đặt tài khoản'),
                  const SizedBox(height: 8),
                  const _SettingsList(_SettingsList.settings),
                ],
              ),
            );
          },
        ),
      );
}

class _SettingsList extends StatelessWidget {
  const _SettingsList(this.items);
  final List<(IconData, String, String)> items;

  static const activity = <(IconData, String, String)>[
    (Icons.receipt_long_outlined, 'Đơn hàng', RouteNames.orders),
  ];

  static const settings = <(IconData, String, String)>[
    (Icons.folder_open_outlined, 'Portfolio on-chain', RouteNames.portfolio),
    (Icons.shield_outlined, 'Xác thực 2 lớp', RouteNames.profileTotp),
    (Icons.sell_outlined, 'Thiết lập skill tags', RouteNames.profileSkills),
    (Icons.badge_outlined, 'Xác minh danh tính', RouteNames.profileKyc),
    (
      Icons.star_outline_rounded,
      'Đánh giá & nhận xét',
      RouteNames.profileReviews
    ),
    (
      Icons.person_search_outlined,
      'Hồ sơ công khai mẫu (Linh Đào)',
      RouteNames.publicProfile
    ),
  ];

  @override
  Widget build(BuildContext context) => DecoratedBox(
        decoration: BoxDecoration(
            color: AppColors.surfaceSecondary, borderRadius: AppRadius.cardSM),
        child: Column(children: [
          for (final (icon, label, route) in items)
            ListTile(
              leading: Icon(icon, color: AppColors.primary),
              title: AppText.body(label, color: AppColors.textPrimary),
              trailing: const Icon(Icons.chevron_right_rounded),
              onTap: () => context.push(route),
            ),
        ]),
      );
}
