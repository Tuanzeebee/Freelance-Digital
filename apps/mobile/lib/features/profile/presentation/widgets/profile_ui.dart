import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_gradients.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/router/route_names.dart';
import '../../../../shared/widgets/prova_logo.dart';
import '../../../inbox/data/inbox_preview.dart';
import '../../data/profile_preview.dart';

const profileInset = EdgeInsets.symmetric(horizontal: 16);

class ProfileFrame extends StatelessWidget {
  const ProfileFrame({
    super.key,
    required this.inbox,
    required this.child,
    this.editing = false,
    this.footer,
  });

  final InboxPreview inbox;
  final Widget child;
  final bool editing;
  final Widget? footer;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title:
              ProvaWordmark(markSize: 27, textStyle: AppTypography.headingLG),
          leading: editing
              ? IconButton(
                  tooltip: 'Quay lại',
                  onPressed: () => context.canPop()
                      ? context.pop()
                      : context.go(RouteNames.profile),
                  icon: const Icon(Icons.chevron_left_rounded),
                )
              : PopupMenuButton<String>(
                  tooltip: 'Menu hồ sơ',
                  icon: const Icon(Icons.menu_rounded),
                  onSelected: (route) => context.go(route),
                  itemBuilder: (_) => const [
                    PopupMenuItem(
                        value: RouteNames.home, child: Text('Trang chủ')),
                    PopupMenuItem(
                        value: RouteNames.profile,
                        child: Text('Hồ sơ cá nhân')),
                    PopupMenuItem(
                        value: RouteNames.portfolio,
                        child: Text('Portfolio on-chain')),
                    PopupMenuItem(
                        value: RouteNames.publicProfile,
                        child: Text('Hồ sơ Linh Đào')),
                    PopupMenuDivider(),
                    PopupMenuItem(
                        value: RouteNames.profileTotp,
                        child: Text('Xác thực 2 lớp')),
                    PopupMenuItem(
                        value: RouteNames.profileSkills,
                        child: Text('Thiết lập skill tags')),
                    PopupMenuItem(
                        value: RouteNames.profileKyc,
                        child: Text('Xác minh danh tính')),
                    PopupMenuItem(
                        value: RouteNames.profileReviews,
                        child: Text('Đánh giá & nhận xét')),
                  ],
                ),
          actions: [
            ListenableBuilder(
              listenable: inbox,
              builder: (_, __) => NotificationBell(
                hasUnread: inbox.unreadNotifications > 0,
                onTap: () => context.push(RouteNames.notifications),
              ),
            ),
            const SizedBox(width: 8),
          ],
        ),
        body: SafeArea(
          top: false,
          child: Align(
            alignment: Alignment.topCenter,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 450),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Expanded(
                    child: SingleChildScrollView(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: child,
                    ),
                  ),
                  if (footer != null)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
                      child: footer!,
                    ),
                ],
              ),
            ),
          ),
        ),
      );
}

class ProfileAvatar extends StatelessWidget {
  const ProfileAvatar(
      {super.key,
      required this.image,
      required this.size,
      this.available = false,
      this.outline = false});

  final String image;
  final double size;
  final bool available, outline;

  @override
  Widget build(BuildContext context) => SizedBox.square(
        dimension: size,
        child: Stack(
          children: [
            Positioned.fill(
              child: DecoratedBox(
                decoration: const BoxDecoration(
                    shape: BoxShape.circle, color: AppColors.surface),
                child: Padding(
                  padding: EdgeInsets.all(outline ? 2 : 0),
                  child: ClipOval(child: ProfileImage(image)),
                ),
              ),
            ),
            if (available)
              Positioned(
                bottom: size / 16,
                right: size / 16,
                child: Container(
                  width: size * .19,
                  height: size * .19,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: AppColors.success,
                    border: Border.all(color: AppColors.surface, width: 3),
                  ),
                ),
              ),
          ],
        ),
      );
}

class ProfileImage extends StatelessWidget {
  const ProfileImage(this.image, {super.key, this.fit = BoxFit.cover});

  final String image;
  final BoxFit fit;

  @override
  Widget build(BuildContext context) => Image.asset('$profileMedia$image.png',
      fit: fit, excludeFromSemantics: true);
}

class ProfileIdentity extends StatelessWidget {
  const ProfileIdentity({super.key, required this.profile});

  final ProfileSample profile;

  @override
  Widget build(BuildContext context) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Flexible(
                  child: Text(profile.username,
                      style: AppTypography.headingLG, softWrap: true)),
              const SizedBox(width: 5),
              const Icon(Icons.verified_rounded,
                  color: AppColors.primary,
                  size: 18,
                  semanticLabel: 'Đã xác minh'),
            ],
          ),
          const SizedBox(height: 3),
          Text(profile.role, style: AppTypography.bodySM),
          const SizedBox(height: 4),
          Row(
            children: [
              const Icon(Icons.location_on_outlined,
                  size: 15, color: AppColors.textSecondary),
              const SizedBox(width: 4),
              Flexible(
                  child: Text(profile.location, style: AppTypography.bodySM)),
            ],
          ),
        ],
      );
}

class ProfileSkills extends StatelessWidget {
  const ProfileSkills(
      {super.key, required this.skills, this.extra, this.compact = false});

  final List<String> skills;
  final Widget? extra;
  final bool compact;

  @override
  Widget build(BuildContext context) => Wrap(
        spacing: 6,
        runSpacing: 6,
        children: [
          for (final skill in skills)
            Container(
              padding: EdgeInsets.symmetric(
                  horizontal: compact ? 9 : 12, vertical: 6),
              decoration: BoxDecoration(
                  color: AppColors.surfaceSecondary,
                  borderRadius: AppRadius.chip),
              child: Text(skill,
                  style: AppTypography.bodySM.copyWith(
                    fontSize: compact ? 11 : null,
                    color: AppColors.textPrimary,
                  )),
            ),
          if (extra != null) extra!,
        ],
      );
}

class ProfileAction extends StatelessWidget {
  const ProfileAction(this.label, this.icon, this.onPressed,
      {super.key, this.primary = false, this.neutral = false});

  final String label;
  final IconData icon;
  final VoidCallback onPressed;
  final bool primary, neutral;

  @override
  Widget build(BuildContext context) {
    final style = OutlinedButton.styleFrom(
      minimumSize: const Size(44, 44),
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 7),
      foregroundColor: primary
          ? AppColors.textOnDark
          : neutral
              ? AppColors.textPrimary
              : AppColors.primary,
      side: BorderSide(
          color: primary
              ? Colors.transparent
              : neutral
                  ? AppColors.border
                  : AppColors.brandCobaltLight.withValues(alpha: 0.45)),
      shape: RoundedRectangleBorder(borderRadius: AppRadius.input),
      textStyle: AppTypography.labelMD,
    );
    final button = OutlinedButton.icon(
      onPressed: onPressed,
      style: style,
      icon: Icon(icon, size: 17),
      label: Text(label, textAlign: TextAlign.center),
    );
    if (!primary) return button;
    return DecoratedBox(
      decoration: BoxDecoration(
          gradient: AppGradients.cobalt, borderRadius: AppRadius.input),
      child: button,
    );
  }
}

class ProfileTabs extends StatelessWidget {
  const ProfileTabs(
      {super.key,
      required this.labels,
      required this.selected,
      required this.onSelected});

  final List<String> labels;
  final int selected;
  final ValueChanged<int> onSelected;

  @override
  Widget build(BuildContext context) => DecoratedBox(
        decoration: const BoxDecoration(
            border: Border(bottom: BorderSide(color: AppColors.divider))),
        child: Row(
          children: [
            for (var i = 0; i < labels.length; i++)
              Expanded(
                child: Semantics(
                  selected: i == selected,
                  child: InkWell(
                    onTap: () => onSelected(i),
                    child: Container(
                      constraints: const BoxConstraints(minHeight: 46),
                      padding: const EdgeInsets.symmetric(
                          vertical: 8, horizontal: 2),
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        border: Border(
                            bottom: BorderSide(
                                width: 2,
                                color: i == selected
                                    ? AppColors.primary
                                    : Colors.transparent)),
                      ),
                      child: Text(
                        labels[i],
                        textAlign: TextAlign.center,
                        style: AppTypography.labelSM.copyWith(
                            fontWeight: i == selected
                                ? FontWeight.w700
                                : FontWeight.w500,
                            color: i == selected
                                ? AppColors.primary
                                : AppColors.textSecondary),
                      ),
                    ),
                  ),
                ),
              ),
          ],
        ),
      );
}

class ProfileStats extends StatelessWidget {
  const ProfileStats(
      {super.key,
      required this.profile,
      this.compact = false,
      this.mintedFirst = false,
      this.onSelected});

  final ProfileSample profile;
  final bool compact, mintedFirst;
  final ValueChanged<int>? onSelected;

  @override
  Widget build(BuildContext context) {
    final sold = (Icons.view_in_ar_outlined, profile.sold, 'Tài sản đã bán');
    final minted = (
      Icons.token_outlined,
      profile.minted,
      mintedFirst ? 'NFT đã sở hữu' : 'NFT đã mint'
    );
    final rating =
        (Icons.star_rounded, profile.rating, 'Đánh giá (${profile.reviews})');
    final revenue = (Icons.storage_rounded, profile.revenue, 'Tổng doanh thu');
    final stats = mintedFirst
        ? [minted, sold, rating, revenue]
        : [sold, rating, minted, revenue];
    return LayoutBuilder(builder: (context, constraints) {
      final columns = compact &&
              constraints.maxWidth /
                      MediaQuery.textScalerOf(context).scale(1) >=
                  300
          ? 4
          : 2;
      final width = (constraints.maxWidth - (columns - 1) * 8) / columns;
      final tiles = <Widget>[];
      for (var i = 0; i < stats.length; i++) {
        final (icon, value, label) = stats[i];
        final tint = icon == Icons.star_rounded ||
                (compact && icon == Icons.storage_rounded)
            ? AppColors.warning
            : AppColors.primary;
        final iconWidget = Icon(icon, size: compact ? 22 : 27, color: tint);
        final text = Column(
          crossAxisAlignment:
              compact ? CrossAxisAlignment.center : CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(value,
                textAlign: compact ? TextAlign.center : TextAlign.start,
                style: compact || mintedFirst
                    ? AppTypography.headingMD
                    : AppTypography.headingLG),
            const SizedBox(height: 3),
            Text(label,
                textAlign: compact ? TextAlign.center : TextAlign.start,
                style: compact ? AppTypography.labelSM : AppTypography.bodySM),
          ],
        );
        tiles.add(SizedBox(
          width: width,
          child: Material(
            color: mintedFirst ? AppColors.surfaceSecondary : AppColors.surface,
            shape: RoundedRectangleBorder(
                borderRadius: AppRadius.cardSM,
                side: const BorderSide(color: AppColors.borderSoft)),
            child: InkWell(
              borderRadius: AppRadius.cardSM,
              onTap: onSelected == null ? null : () => onSelected!(i),
              child: Container(
                alignment: Alignment.center,
                constraints: BoxConstraints(
                    minHeight: compact
                        ? 88
                        : mintedFirst
                            ? 61
                            : 94),
                padding: EdgeInsets.all(compact ? 6 : 10),
                child: compact
                    ? Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [iconWidget, const SizedBox(height: 5), text])
                    : Row(children: [
                        iconWidget,
                        const SizedBox(width: 8),
                        Expanded(child: text),
                        if (onSelected != null)
                          const Icon(Icons.chevron_right_rounded,
                              size: 15, color: AppColors.textSecondary),
                      ]),
              ),
            ),
          ),
        ));
      }
      return Wrap(spacing: 8, runSpacing: 8, children: tiles);
    });
  }
}

class ProfileAssetStrip extends StatelessWidget {
  const ProfileAssetStrip({super.key, required this.assets});

  final List<ProfileAsset> assets;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
        builder: (context, constraints) {
          final width = ((constraints.maxWidth - 20) / 3).clamp(104.0, 145.0);
          return SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                for (final (index, asset) in assets.indexed)
                  Padding(
                    padding: EdgeInsets.only(left: index == 0 ? 0 : 10),
                    child: Container(
                      width: width,
                      decoration: BoxDecoration(
                        borderRadius: AppRadius.cardSM,
                        border: Border.all(color: AppColors.borderSoft),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          AspectRatio(
                              aspectRatio: 1.45,
                              child: ProfileImage(asset.image)),
                          Padding(
                            padding: const EdgeInsets.all(5),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(asset.title,
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: AppTypography.bodySM.copyWith(
                                        color: AppColors.textPrimary)),
                                const SizedBox(height: 4),
                                Text(asset.price,
                                    style: AppTypography.priceSmall),
                                if (asset.caption.startsWith('♡'))
                                  Text(asset.caption,
                                      style: AppTypography.labelSM),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          );
        },
      );
}

class ProfileReview extends StatelessWidget {
  const ProfileReview(this.profile, {super.key});

  final ProfileSample profile;

  @override
  Widget build(BuildContext context) => ListTile(
        contentPadding: EdgeInsets.zero,
        leading: const Icon(Icons.star_rounded, color: AppColors.warning),
        title: Text('${profile.rating} / 5', style: AppTypography.headingMD),
        subtitle: Text('${profile.reviews} đánh giá trong dữ liệu mẫu'),
      );
}

class ProfileChainCard extends StatelessWidget {
  const ProfileChainCard(this.profile, {super.key});

  final ProfileSample profile;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: AppColors.surfaceSecondary,
          border: Border.all(color: AppColors.borderSoft),
          borderRadius: AppRadius.cardSM,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(Icons.link_rounded,
                    color: AppColors.primary, size: 22),
                const SizedBox(width: 6),
                Expanded(
                    flex: 3,
                    child: Text('Bằng chứng on-chain',
                        style: AppTypography.headingSM)),
                Flexible(
                  flex: 2,
                  child: Align(
                    alignment: Alignment.centerRight,
                    child: TextButton(
                      style: TextButton.styleFrom(
                        padding: const EdgeInsets.symmetric(horizontal: 4),
                        textStyle: AppTypography.labelSM,
                      ),
                      onPressed: () => showDialog<void>(
                        context: context,
                        builder: (context) => AlertDialog(
                          title: const Text('Bằng chứng on-chain'),
                          content: Text(
                              'Dữ liệu mẫu trên Avalanche Fuji.\nVí ${profile.wallet} • ${profile.transactions} giao dịch.'),
                          actions: [
                            TextButton(
                                onPressed: () => Navigator.pop(context),
                                child: const Text('Đóng'))
                          ],
                        ),
                      ),
                      child: const Text('Xem bằng chứng',
                          textAlign: TextAlign.center),
                    ),
                  ),
                ),
              ],
            ),
            Wrap(
              spacing: 10,
              runSpacing: 8,
              children: [
                for (final (value, label) in [
                  (profile.wallet, 'Địa chỉ ví'),
                  (profile.transactions, 'Giao dịch'),
                  (profile.joined, 'Tham gia'),
                  ('Avalanche Fuji', 'Mạng demo'),
                ])
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(value,
                          style: AppTypography.labelMD
                              .copyWith(color: AppColors.textPrimary)),
                      Text(label, style: AppTypography.labelSM),
                    ],
                  ),
              ],
            ),
          ],
        ),
      );
}
