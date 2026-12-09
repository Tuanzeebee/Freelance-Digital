import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../shared/widgets/store_purchase_notice.dart';
import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/providers/core_providers.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/app_text.dart';
import '../../../shared/widgets/async_view.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/profile_models.dart';
import '../providers/profile_providers.dart';
import 'widgets/profile_level_card.dart';
import 'widgets/profile_ui.dart';
import '../../../core/config/app_prefs.dart';

class ProfileScreen extends ConsumerStatefulWidget {
  const ProfileScreen({super.key, required this.inbox});

  final InboxPreview inbox;

  @override
  ConsumerState<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends ConsumerState<ProfileScreen> {
  int _tab = 0;
  bool _showAllSkills = false;

  @override
  Widget build(BuildContext context) {
    final profile = ref.watch(myProfileProvider);
    final demo = !ref.watch(appConfigProvider).apiConfigured;
    return ProfileFrame(
      inbox: widget.inbox,
      navigationHeader: true,
      child: Padding(
        padding: profileInset,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              tr('Hồ sơ cá nhân', 'Profile'),
              style: AppTypography.headingLG,
            ),
            const SizedBox(height: 12),
            AsyncView(
              value: profile,
              onRetry: () => ref.read(myProfileProvider.notifier).reload(),
              data: _body,
            ),
            const SizedBox(height: 20),
            AppText.headingSM(tr('Hoạt động của tôi', 'My activity')),
            const SizedBox(height: 8),
            _SettingsList(_SettingsList.activity),
            const SizedBox(height: 20),
            AppText.headingSM(tr('Cài đặt tài khoản', 'Account settings')),
            const SizedBox(height: 8),
            _SettingsList([
              ..._SettingsList.settings(context),
              // Sample profile only in the demo (owner decision 13/11/2026).
              if (demo) _SettingsList.demoPublic,
            ]),
          ],
        ),
      ),
    );
  }

  Widget _body(Profile p) {
    final skills = [for (final s in p.skills) s.name];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        LayoutBuilder(
          builder: (context, constraints) => Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              ProfileAvatar(
                image: p.avatarUrl,
                name: p.name,
                size: (constraints.maxWidth * .37).clamp(86.0, 128.0),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Align(
                      alignment: Alignment.centerRight,
                      child: ProfileAction(
                        tr('Chỉnh sửa', 'Edit'),
                        Icons.edit_outlined,
                        () => context.push(RouteNames.profileEdit),
                        neutral: true,
                      ),
                    ),
                    const SizedBox(height: 12),
                    ProfileIdentity(profile: p),
                    const SizedBox(height: 7),
                  ],
                ),
              ),
            ],
          ),
        ),
        if (p.bio != null) ...[
          const SizedBox(height: 12),
          Text(
            p.bio!,
            style: AppTypography.bodyMD.copyWith(color: AppColors.textPrimary),
          ),
        ],
        const SizedBox(height: 12),
        ProfileSkills(
          skills: _showAllSkills ? skills : skills.take(7).toList(),
          extra: skills.length > 7
              ? ActionChip(
                  label: Text(
                    _showAllSkills
                        ? tr('Thu gọn', 'Show less')
                        : '+${skills.length - 7}',
                  ),
                  onPressed: () =>
                      setState(() => _showAllSkills = !_showAllSkills),
                  visualDensity: VisualDensity.compact,
                  shape: const StadiumBorder(),
                  side: BorderSide.none,
                  backgroundColor: AppColors.surfaceSecondary,
                )
              : null,
        ),
        const SizedBox(height: 12),
        ProfileLevelCard(profile: p),
        const SizedBox(height: 16),
        ProfileTabs(
          labels: [
            tr('Tổng quan', 'Overview'),
            tr('Tài sản', 'Assets'),
            tr('Đánh giá', 'Reviews'),
            chainTabLabel(context),
            tr('Hoạt động', 'Activity'),
          ],
          selected: _tab,
          onSelected: (index) => setState(() => _tab = index),
        ),
        const SizedBox(height: 16),
        switch (_tab) {
          1 => _Assets(username: p.username),
          2 => _Reviews(profile: p),
          3 => const _OnChain(),
          4 => const _Activity(),
          _ => const _Overview(),
        },
      ],
    );
  }
}

class _Overview extends ConsumerWidget {
  const _Overview();

  @override
  Widget build(BuildContext context, WidgetRef ref) => AsyncView(
    value: ref.watch(myOverviewProvider),
    onRetry: () => ref.invalidate(myOverviewProvider),
    data: (o) => ProfileStats(
      stats: [
        stat(
          Icons.star_rounded,
          ratingText(o.ratingAverage, o.reviewCount),
          tr('Đánh giá (${o.reviewCount})', 'Reviews (${o.reviewCount})'),
          warm: true,
        ),
        stat(
          Icons.task_alt_rounded,
          o.completedProjects,
          tr('Dự án hoàn thành', 'Projects completed'),
        ),
        stat(Icons.token_outlined, o.nftsOwned, nftsOwnedLabel(context)),
        if (!storeBuildOf(context))
          stat(
            Icons.account_balance_wallet_outlined,
            o.linkedWallets,
            tr('Ví đã liên kết', 'Linked wallets'),
          ),
        for (final m in o.earnings)
          if (!storeBuildOf(context) || m.currency != 'AVAX_WEI')
            stat(Icons.storage_rounded, moneyText(m), tr('Thu nhập', 'Income')),
        if (o.reputationScore != null)
          stat(
            Icons.shield_outlined,
            o.reputationScore!,
            tr('Điểm uy tín', 'Reputation'),
          ),
      ],
    ),
  );
}

class _Assets extends ConsumerWidget {
  const _Assets({required this.username});

  final String username;

  @override
  Widget build(BuildContext context, WidgetRef ref) => AsyncView(
    value: ref.watch(portfolioProvider(username, null)),
    onRetry: () => ref.invalidate(portfolioProvider(username, null)),
    data: (page) => ProfileAssetStrip(
      items: [
        for (final i in page.items)
          if (i.kind != PortfolioKind.nftOwned) i,
      ],
    ),
  );
}

class _Reviews extends ConsumerWidget {
  const _Reviews({required this.profile});

  final Profile profile;

  @override
  Widget build(BuildContext context, WidgetRef ref) => AsyncView(
    value: ref.watch(profileReviewsProvider(profile.username)),
    onRetry: () => ref.invalidate(profileReviewsProvider(profile.username)),
    data: (reviews) => ProfileReviews(
      ratingAvg: profile.ratingAvg,
      ratingCount: profile.ratingCount,
      reviews: reviews,
    ),
  );
}

class _OnChain extends ConsumerWidget {
  const _OnChain();

  @override
  Widget build(BuildContext context, WidgetRef ref) => AsyncView(
    value: ref.watch(myOverviewProvider),
    onRetry: () => ref.invalidate(myOverviewProvider),
    data: (o) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ProfileChainCard(
          facts: [
            if (!storeBuildOf(context))
              ('${o.linkedWallets}', tr('Ví đã liên kết', 'Linked wallets')),
            ('${o.nftsOwned}', nftsOwnedLabel(context)),
          ],
          proofs: [
            for (final a in o.activities)
              if (a.txHash != null) a,
          ],
        ),
        const SizedBox(height: 12),
        ProfileAction(
          tr('Xem portfolio đầy đủ', 'View full portfolio'),
          Icons.folder_open_outlined,
          () => context.push(RouteNames.portfolio),
        ),
      ],
    ),
  );
}

class _Activity extends ConsumerWidget {
  const _Activity();

  @override
  Widget build(BuildContext context, WidgetRef ref) => AsyncView(
    value: ref.watch(myOverviewProvider),
    onRetry: () => ref.invalidate(myOverviewProvider),
    data: (o) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (o.activities.isEmpty)
          ProfileEmpty(tr('Chưa có hoạt động nào.', 'No activity yet.')),
        for (final a in o.activities)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(
              a.txHash == null ? Icons.history_rounded : Icons.link_rounded,
              color: AppColors.primary,
            ),
            title: Text(a.title),
            subtitle: Text(formatDateTime(a.at.toLocal())),
          ),
        if (o.nextCursor != null)
          TextButton(
            onPressed: () => ref.read(myOverviewProvider.notifier).loadMore(),
            child: Text(tr('Xem thêm', 'See more')),
          ),
      ],
    ),
  );
}

class _SettingsList extends StatelessWidget {
  const _SettingsList(this.items);
  final List<(IconData, String, String)> items;

  static List<(IconData, String, String)> get activity => [
    (Icons.receipt_long_outlined, tr('Đơn hàng', 'Orders'), RouteNames.orders),
  ];

  static List<(IconData, String, String)> settings(BuildContext context) => [
    (Icons.folder_open_outlined, portfolioTitle(context), RouteNames.portfolio),
    (
      Icons.shield_outlined,
      tr('Xác thực 2 lớp', 'Two-step verification'),
      RouteNames.profileTotp,
    ),
    (
      Icons.sell_outlined,
      tr('Thiết lập skill tags', 'Set up skill tags'),
      RouteNames.profileSkills,
    ),
    (
      Icons.badge_outlined,
      tr('Xác minh danh tính', 'Identity verification'),
      RouteNames.profileKyc,
    ),
    (
      Icons.account_balance_outlined,
      tr('Tài khoản nhận tiền', 'Payout account'),
      RouteNames.profilePayout,
    ),
    (
      Icons.star_outline_rounded,
      tr('Đánh giá & nhận xét', 'Ratings & reviews'),
      RouteNames.profileReviews,
    ),
  ];

  static (IconData, String, String) get demoPublic => (
    Icons.person_search_outlined,
    tr('Hồ sơ công khai mẫu (Linh Đào)', 'Sample public profile (Linh Đào)'),
    RouteNames.demoPublicProfile,
  );

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: AppColors.surfaceSecondary,
      borderRadius: AppRadius.cardSM,
    ),
    child: Column(
      children: [
        for (final (icon, label, route) in items)
          ListTile(
            leading: Icon(icon, color: AppColors.primary),
            title: AppText.body(label, color: AppColors.textPrimary),
            trailing: const Icon(Icons.chevron_right_rounded),
            onTap: () => context.push(route),
          ),
      ],
    ),
  );
}
