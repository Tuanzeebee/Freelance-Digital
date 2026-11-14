import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/profile_preview.dart';
import 'widgets/profile_ui.dart';

class PublicProfileScreen extends StatefulWidget {
  const PublicProfileScreen({
    super.key,
    required this.profile,
    required this.inbox,
  });

  final ProfilePreview profile;
  final InboxPreview inbox;

  @override
  State<PublicProfileScreen> createState() => _PublicProfileScreenState();
}

class _PublicProfileScreenState extends State<PublicProfileScreen> {
  int _tab = 0;

  @override
  Widget build(BuildContext context) {
    const sample = ProfileSample.linh;
    return ProfileFrame(
      inbox: widget.inbox,
      footer: ProfileAction(
        'Xem portfolio đầy đủ',
        Icons.folder_open_outlined,
        () => context.push(RouteNames.publicPortfolio),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Padding(
            padding: profileInset,
            child: Text('Hồ sơ người dùng', style: AppTypography.headingLG),
          ),
          const SizedBox(height: 10),
          LayoutBuilder(
            builder: (context, constraints) {
              final width = constraints.maxWidth;
              final avatarSize = width * .34;
              final avatarLeft = width * .04;
              final coverHeight = width * .30;
              return Stack(
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      SizedBox(
                        height: coverHeight,
                        child: const ClipRRect(
                          borderRadius: BorderRadius.vertical(
                            top: Radius.circular(16),
                          ),
                          child: ProfileImage('cover', fit: BoxFit.fill),
                        ),
                      ),
                      Padding(
                        padding: EdgeInsets.fromLTRB(
                          avatarLeft + avatarSize + 6,
                          10,
                          14,
                          0,
                        ),
                        child: ListenableBuilder(
                          listenable: widget.profile,
                          builder: (context, _) => Column(
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              ProfileAction(
                                widget.profile.followingLinh
                                    ? 'Đang theo dõi'
                                    : 'Theo dõi',
                                widget.profile.followingLinh
                                    ? Icons.check_rounded
                                    : Icons.person_add_alt_1_outlined,
                                widget.profile.toggleFollowingLinh,
                                primary: true,
                              ),
                              const SizedBox(height: 5),
                              Wrap(
                                spacing: 6,
                                runSpacing: 6,
                                alignment: WrapAlignment.end,
                                children: [
                                  ProfileAction(
                                    'Nhắn tin',
                                    Icons.chat_bubble_outline_rounded,
                                    () => context.push(
                                      RouteNames.chatThreadPath(
                                        sample.username,
                                      ),
                                    ),
                                    neutral: true,
                                  ),
                                  ProfileAction(
                                    'Thuê ngay',
                                    Icons.work_outline_rounded,
                                    () => context.push(RouteNames.jobCreate),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                  Positioned(
                    left: avatarLeft,
                    top: width * .157,
                    child: ProfileAvatar(
                      image: sample.details.avatar,
                      size: avatarSize,
                      outline: true,
                    ),
                  ),
                ],
              );
            },
          ),
          Padding(
            padding: profileInset,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const ProfileIdentity(profile: sample),
                const SizedBox(height: 10),
                Text(
                  sample.details.bio,
                  style: AppTypography.sized(
                    13,
                  ).copyWith(color: AppColors.textPrimary),
                ),
                const SizedBox(height: 12),
                ProfileSkills(skills: sample.details.skills, compact: true),
                const SizedBox(height: 16),
                const ProfileStats(profile: sample, compact: true),
                const SizedBox(height: 8),
                ProfileTabs(
                  labels: const ['Tài sản', 'Đánh giá', 'On-chain'],
                  selected: _tab,
                  onSelected: (index) => setState(() => _tab = index),
                ),
                const SizedBox(height: 10),
                switch (_tab) {
                  1 => const ProfileReview(sample),
                  2 => const ProfileChainCard(sample),
                  _ => ProfileAssetStrip(assets: sample.assets),
                },
              ],
            ),
          ),
        ],
      ),
    );
  }
}
