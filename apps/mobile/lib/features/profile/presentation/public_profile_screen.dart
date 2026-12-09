import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/async_view.dart';
import '../../inbox/data/inbox_preview.dart';
import '../../inbox/data/safety_repository.dart';
import '../../inbox/presentation/widgets/safety_sheets.dart';
import '../data/profile_models.dart';
import '../providers/profile_providers.dart';
import 'widgets/profile_ui.dart';
import '../../../core/config/app_prefs.dart';

/// Anyone's public profile, by username.
class PublicProfileScreen extends ConsumerStatefulWidget {
  const PublicProfileScreen({
    super.key,
    required this.username,
    required this.inbox,
  });

  final String username;
  final InboxPreview inbox;

  @override
  ConsumerState<PublicProfileScreen> createState() =>
      _PublicProfileScreenState();
}

class _PublicProfileScreenState extends ConsumerState<PublicProfileScreen> {
  int _tab = 0;

  @override
  Widget build(BuildContext context) {
    final username = widget.username;
    return ProfileFrame(
      inbox: widget.inbox,
      footer: ProfileAction(
        tr('Xem portfolio đầy đủ', 'View full portfolio'),
        Icons.folder_open_outlined,
        () => context.push(RouteNames.publicPortfolioOf(username)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: profileInset,
            child: Text(
              tr('Hồ sơ người dùng', 'User profile'),
              style: AppTypography.headingLG,
            ),
          ),
          const SizedBox(height: 10),
          AsyncView(
            value: ref.watch(publicProfileProvider(username)),
            onRetry: () => ref.invalidate(publicProfileProvider(username)),
            data: _body,
          ),
        ],
      ),
    );
  }

  void _report(Profile p) {
    final account = p.id ?? p.username;
    showReportSheet(
      context,
      kind: ReportKind.user,
      targetId: account,
      onBlock: () => blockUser(
        context,
        widget.inbox,
        accountId: account,
        name: p.displayName ?? p.username,
        announce: true,
      ),
    );
  }

  Widget _body(Profile p) {
    final page = ref.watch(portfolioProvider(p.username, null)).value;
    final counts = page?.counts ?? const <PortfolioKind, int>{};
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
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
                      child: Align(
                        alignment: Alignment.centerRight,
                        child: Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          alignment: WrapAlignment.end,
                          children: [
                            ProfileAction(
                              tr('Nhắn tin', 'Message'),
                              Icons.chat_bubble_outline_rounded,
                              () => context.push(
                                RouteNames.chatThreadPath(p.username),
                              ),
                              neutral: true,
                            ),
                            ProfileAction(
                              tr('Thuê ngay', 'Hire now'),
                              Icons.work_outline_rounded,
                              () => context.push(RouteNames.jobCreate),
                            ),
                            if (ref.watch(myProfileProvider).value?.username !=
                                p.username)
                              ReportMenuButton(onReport: () => _report(p)),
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
                    image: p.avatarUrl,
                    name: p.name,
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
              ProfileIdentity(profile: p),
              if (p.bio != null) ...[
                const SizedBox(height: 10),
                Text(
                  p.bio!,
                  style: AppTypography.sized(
                    13,
                  ).copyWith(color: AppColors.textPrimary),
                ),
              ],
              const SizedBox(height: 12),
              ProfileSkills(
                skills: [for (final s in p.skills) s.name],
                compact: true,
              ),
              const SizedBox(height: 16),
              ProfileStats(
                compact: true,
                stats: [
                  stat(
                    Icons.view_in_ar_outlined,
                    counts[PortfolioKind.assetSold] ?? 0,
                    tr('Tài sản đã bán', 'Assets sold'),
                  ),
                  stat(
                    Icons.star_rounded,
                    ratingText(p.ratingAvg, p.ratingCount),
                    tr(
                      'Đánh giá (${p.ratingCount})',
                      'Reviews (${p.ratingCount})',
                    ),
                    warm: true,
                  ),
                  stat(
                    Icons.token_outlined,
                    counts[PortfolioKind.nftOwned] ?? 0,
                    nftsOwnedLabel(context),
                  ),
                  stat(
                    Icons.storefront_outlined,
                    counts[PortfolioKind.assetListed] ?? 0,
                    tr('Đang bán', 'On sale'),
                    warm: true,
                  ),
                ],
              ),
              const SizedBox(height: 8),
              ProfileTabs(
                labels: [
                  tr('Tài sản', 'Assets'),
                  tr('Đánh giá', 'Reviews'),
                  chainTabLabel(context),
                ],
                selected: _tab,
                onSelected: (index) => setState(() => _tab = index),
              ),
              const SizedBox(height: 10),
              switch (_tab) {
                1 => AsyncView(
                  value: ref.watch(profileReviewsProvider(p.username)),
                  data: (reviews) => ProfileReviews(
                    ratingAvg: p.ratingAvg,
                    ratingCount: p.ratingCount,
                    reviews: reviews,
                  ),
                ),
                2 => ProfileChainCard(
                  facts: [
                    (
                      '${counts[PortfolioKind.nftOwned] ?? 0}',
                      nftsOwnedLabel(context),
                    ),
                  ],
                ),
                _ => ProfileAssetStrip(
                  items: [
                    for (final i in page?.items ?? const <PortfolioItem>[])
                      if (i.kind != PortfolioKind.nftOwned) i,
                  ],
                ),
              },
            ],
          ),
        ),
      ],
    );
  }
}
