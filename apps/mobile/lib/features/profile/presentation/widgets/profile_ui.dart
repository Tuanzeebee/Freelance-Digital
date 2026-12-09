import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_gradients.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/router/route_names.dart';
import '../../../../shared/widgets/prova_logo.dart';
import '../../../home/presentation/widgets/home_navigation_header.dart';
import '../../../inbox/data/inbox_preview.dart';
import '../../../../core/utils/formatters.dart';
import '../../data/profile_models.dart';
import '../../../../shared/widgets/store_purchase_notice.dart';
import '../../../../core/config/app_prefs.dart';
import '../../data/profile_preview.dart' show profileMedia;

const profileInset = EdgeInsets.symmetric(horizontal: 16);

class ProfileFrame extends StatelessWidget {
  const ProfileFrame({
    super.key,
    required this.inbox,
    required this.child,
    this.editing = false,
    this.footer,
    this.navigationHeader = false,
  });

  final InboxPreview inbox;
  final Widget child;
  final bool editing;
  final Widget? footer;
  final bool navigationHeader;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: navigationHeader
        ? ProvaTabAppBar.plain(inbox: inbox)
        : AppBar(
            title: ProvaWordmark(
              markSize: 27,
              textStyle: AppTypography.headingLG,
            ),
            leading: editing || context.canPop()
                ? IconButton(
                    tooltip: tr('Quay lại', 'Back'),
                    onPressed: () => context.canPop()
                        ? context.pop()
                        : context.go(RouteNames.profile),
                    icon: const Icon(Icons.chevron_left_rounded),
                  )
                : null,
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
  const ProfileAvatar({
    super.key,
    required this.image,
    required this.name,
    required this.size,
    this.outline = false,
  });

  /// URL or sample image name; null shows the initials of [name].
  final String? image;
  final String name;
  final double size;
  final bool outline;

  @override
  Widget build(BuildContext context) => SizedBox.square(
    dimension: size,
    child: DecoratedBox(
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: AppColors.surface,
      ),
      child: Padding(
        padding: EdgeInsets.all(outline ? 2 : 0),
        child: ClipOval(
          child: image == null
              ? ColoredBox(
                  color: AppColors.surfaceSecondary,
                  child: Center(
                    child: Text(
                      initialsOf(name),
                      style: AppTypography.headingLG.copyWith(
                        fontSize: size * .32,
                        color: AppColors.primary,
                      ),
                    ),
                  ),
                )
              : ProfileImage(image!),
        ),
      ),
    ),
  );
}

/// `Trọng Vỹ` → `TV`, as web `initialsOf`.
String initialsOf(String name) {
  final words = name.trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty);
  final letters = [for (final w in words) w[0]];
  final last = letters.length > 2
      ? letters.sublist(letters.length - 2)
      : letters;
  return last.isEmpty ? '?' : last.join().toUpperCase();
}

/// A network image (`https://…`) or a bundled sample image by name.
class ProfileImage extends StatelessWidget {
  const ProfileImage(this.image, {super.key, this.fit = BoxFit.cover});

  final String image;
  final BoxFit fit;

  @override
  Widget build(BuildContext context) => image.startsWith('http')
      ? CachedNetworkImage(
          imageUrl: image,
          fit: fit,
          errorWidget: (_, _, _) =>
              ColoredBox(color: AppColors.surfaceSecondary),
          placeholder: (_, _) => ColoredBox(color: AppColors.surfaceSecondary),
        )
      : Image.asset(
          '$profileMedia$image.png',
          fit: fit,
          excludeFromSemantics: true,
          errorBuilder: (_, _, _) =>
              ColoredBox(color: AppColors.surfaceSecondary),
        );
}

class ProfileIdentity extends StatelessWidget {
  const ProfileIdentity({super.key, required this.profile});

  final Profile profile;

  @override
  Widget build(BuildContext context) {
    final place = profile.location ?? profile.country;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Flexible(
              child: Text(
                profile.name,
                style: AppTypography.headingLG,
                softWrap: true,
              ),
            ),
            if (profile.kycVerified) ...[
              const SizedBox(width: 5),
              Icon(
                Icons.verified_rounded,
                color: AppColors.primary,
                size: 18,
                semanticLabel: tr('Đã xác minh', 'Verified'),
              ),
            ],
          ],
        ),
        const SizedBox(height: 3),
        Text(
          profile.headline ?? '@${profile.username}',
          style: AppTypography.bodySM,
        ),
        if (place != null) ...[
          const SizedBox(height: 4),
          Row(
            children: [
              Icon(
                Icons.location_on_outlined,
                size: 15,
                color: AppColors.textSecondary,
              ),
              const SizedBox(width: 4),
              Flexible(child: Text(place, style: AppTypography.bodySM)),
            ],
          ),
        ],
      ],
    );
  }
}

class ProfileSkills extends StatelessWidget {
  const ProfileSkills({
    super.key,
    required this.skills,
    this.extra,
    this.compact = false,
  });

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
            horizontal: compact ? 9 : 12,
            vertical: 6,
          ),
          decoration: BoxDecoration(
            color: AppColors.surfaceSecondary,
            borderRadius: AppRadius.chip,
          ),
          child: Text(
            skill,
            style: AppTypography.bodySM.copyWith(
              fontSize: compact ? 11 : null,
              color: AppColors.textPrimary,
            ),
          ),
        ),
      if (extra != null) extra!,
    ],
  );
}

class ProfileAction extends StatelessWidget {
  const ProfileAction(
    this.label,
    this.icon,
    this.onPressed, {
    super.key,
    this.primary = false,
    this.neutral = false,
  });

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
            : AppColors.brandCobaltLight.withValues(alpha: 0.45),
      ),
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
        gradient: AppGradients.cobalt,
        borderRadius: AppRadius.input,
      ),
      child: button,
    );
  }
}

class ProfileTabs extends StatelessWidget {
  const ProfileTabs({
    super.key,
    required this.labels,
    required this.selected,
    required this.onSelected,
  });

  final List<String> labels;
  final int selected;
  final ValueChanged<int> onSelected;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      border: Border(bottom: BorderSide(color: AppColors.divider)),
    ),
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
                    vertical: 8,
                    horizontal: 2,
                  ),
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    border: Border(
                      bottom: BorderSide(
                        width: 2,
                        color: i == selected
                            ? AppColors.primary
                            : Colors.transparent,
                      ),
                    ),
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
                          : AppColors.textSecondary,
                    ),
                  ),
                ),
              ),
            ),
          ),
      ],
    ),
  );
}

typedef ProfileStat = ({IconData icon, String value, String label, bool warm});

ProfileStat stat(
  IconData icon,
  Object value,
  String label, {
  bool warm = false,
}) => (icon: icon, value: '$value', label: label, warm: warm);

/// `4.80` → `4.8`; `—` before the first review.
String ratingText(double avg, int count) =>
    count == 0 ? '—' : avg.toStringAsFixed(1).replaceFirst(RegExp(r'\.0$'), '');

/// VND as `1.500.000đ`; the Fuji demo rail as AVAX with a demo label.
String moneyText(Money m) {
  final amount = BigInt.tryParse(m.amount);
  if (amount == null) return '—';
  if (m.currency == 'AVAX_WEI') {
    final digits = amount.toString().padLeft(19, '0');
    final fraction = digits
        .substring(digits.length - 18)
        .replaceFirst(RegExp(r'0+$'), '');
    final whole = digits.substring(0, digits.length - 18);
    return '$whole${fraction.isEmpty ? '' : ',${fraction.length > 4 ? fraction.substring(0, 4) : fraction}'} AVAX (demo)';
  }
  if (m.currency == 'VND') return formatVnd(amount.toInt());
  return '$amount ${m.currency}';
}

class ProfileStats extends StatelessWidget {
  const ProfileStats({
    super.key,
    required this.stats,
    this.compact = false,
    this.tinted = false,
    this.onSelected,
  });

  final List<ProfileStat> stats;
  final bool compact, tinted;
  final ValueChanged<int>? onSelected;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      final columns =
          compact &&
              constraints.maxWidth /
                      MediaQuery.textScalerOf(context).scale(1) >=
                  300
          ? 4
          : 2;
      final width = (constraints.maxWidth - (columns - 1) * 8) / columns;
      final tiles = <Widget>[];
      for (var i = 0; i < stats.length; i++) {
        final s = stats[i];
        final iconWidget = Icon(
          s.icon,
          size: compact ? 22 : 27,
          color: s.warm ? AppColors.warning : AppColors.primary,
        );
        final text = Column(
          crossAxisAlignment: compact
              ? CrossAxisAlignment.center
              : CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            // A long amount shrinks instead of breaking in the middle.
            FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                s.value,
                maxLines: 1,
                textAlign: compact ? TextAlign.center : TextAlign.start,
                style: compact || tinted
                    ? AppTypography.headingMD
                    : AppTypography.headingLG,
              ),
            ),
            const SizedBox(height: 3),
            Text(
              s.label,
              textAlign: compact ? TextAlign.center : TextAlign.start,
              style: compact ? AppTypography.labelSM : AppTypography.bodySM,
            ),
          ],
        );
        tiles.add(
          SizedBox(
            width: width,
            child: Material(
              color: tinted ? AppColors.surfaceSecondary : AppColors.surface,
              shape: RoundedRectangleBorder(
                borderRadius: AppRadius.cardSM,
                side: BorderSide(color: AppColors.borderSoft),
              ),
              child: InkWell(
                borderRadius: AppRadius.cardSM,
                onTap: onSelected == null ? null : () => onSelected!(i),
                child: Container(
                  alignment: Alignment.center,
                  constraints: BoxConstraints(
                    minHeight: compact
                        ? 88
                        : tinted
                        ? 61
                        : 94,
                  ),
                  padding: EdgeInsets.all(compact ? 6 : 10),
                  child: compact
                      ? Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            iconWidget,
                            const SizedBox(height: 5),
                            text,
                          ],
                        )
                      : Row(
                          children: [
                            iconWidget,
                            const SizedBox(width: 8),
                            Expanded(child: text),
                            if (onSelected != null)
                              Icon(
                                Icons.chevron_right_rounded,
                                size: 15,
                                color: AppColors.textSecondary,
                              ),
                          ],
                        ),
                ),
              ),
            ),
          ),
        );
      }
      return Wrap(spacing: 8, runSpacing: 8, children: tiles);
    },
  );
}

/// Play build wording (ADR-055): no NFT or on-chain on profile screens.
String nftsOwnedLabel(BuildContext context) => storeBuildOf(context)
    ? tr('Chứng nhận sở hữu', 'Ownership proofs')
    : tr('NFT sở hữu', 'NFTs owned');
String chainTabLabel(BuildContext context) =>
    storeBuildOf(context) ? tr('Chứng nhận', 'Proofs') : 'On-chain';
String portfolioTitle(BuildContext context) =>
    storeBuildOf(context) ? 'Portfolio' : 'Portfolio on-chain';

/// `Đang bán` / `Đã bán` / `NFT #7` under a portfolio item.
String portfolioCaption(PortfolioItem item, {bool store = false}) =>
    switch (item.kind) {
      PortfolioKind.assetListed => tr('Đang bán', 'On sale'),
      PortfolioKind.assetSold => tr('Đã bán', 'Sold'),
      PortfolioKind.nftOwned =>
        store
            ? tr('Chứng nhận', 'Proof')
            : item.tokenId == null
            ? 'NFT'
            : 'NFT #${item.tokenId}',
    };

class ProfileAssetStrip extends StatelessWidget {
  const ProfileAssetStrip({super.key, required this.items});

  final List<PortfolioItem> items;

  @override
  Widget build(BuildContext context) => items.isEmpty
      ? ProfileEmpty(tr('Chưa có tài sản nào.', 'No assets yet.'))
      : LayoutBuilder(
          builder: (context, constraints) {
            final width = ((constraints.maxWidth - 20) / 3).clamp(104.0, 145.0);
            return SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  for (final (index, item) in items.indexed)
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
                              child: item.thumbnailUrl == null
                                  ? ColoredBox(
                                      color: AppColors.surfaceSecondary,
                                      child: const Icon(
                                        Icons.view_in_ar_outlined,
                                        color: AppColors.primary,
                                      ),
                                    )
                                  : ProfileImage(item.thumbnailUrl!),
                            ),
                            Padding(
                              padding: const EdgeInsets.all(5),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    item.title,
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: AppTypography.bodySM.copyWith(
                                      color: AppColors.textPrimary,
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    portfolioCaption(
                                      item,
                                      store: storeBuildOf(context),
                                    ),
                                    style: AppTypography.labelSM,
                                  ),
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

class ProfileEmpty extends StatelessWidget {
  const ProfileEmpty(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 12),
    child: Text(text, style: AppTypography.bodySM),
  );
}

/// The average, then each review the person received.
class ProfileReviews extends StatelessWidget {
  const ProfileReviews({
    super.key,
    required this.ratingAvg,
    required this.ratingCount,
    required this.reviews,
  });

  final double ratingAvg;
  final int ratingCount;
  final List<ProfileReview> reviews;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      ListTile(
        contentPadding: EdgeInsets.zero,
        leading: const Icon(Icons.star_rounded, color: AppColors.warning),
        title: Text(
          '${ratingText(ratingAvg, ratingCount)} / 5',
          style: AppTypography.headingMD,
        ),
        subtitle: Text(tr('$ratingCount đánh giá', '$ratingCount reviews')),
      ),
      if (reviews.isEmpty)
        ProfileEmpty(tr('Chưa có đánh giá nào.', 'No reviews yet.')),
      for (final r in reviews)
        Container(
          margin: const EdgeInsets.only(bottom: 8),
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            border: Border.all(color: AppColors.borderSoft),
            borderRadius: AppRadius.cardSM,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      r.reviewerName,
                      style: AppTypography.labelMD.copyWith(
                        color: AppColors.textPrimary,
                      ),
                    ),
                  ),
                  Text(
                    '★' * r.rating,
                    semanticsLabel: '${r.rating} sao',
                    style: AppTypography.labelMD.copyWith(
                      color: AppColors.warning,
                    ),
                  ),
                ],
              ),
              if (r.comment != null) ...[
                const SizedBox(height: 4),
                Text(r.comment!, style: AppTypography.bodySM),
              ],
              const SizedBox(height: 4),
              Text(
                formatDate(r.createdAt.toLocal()),
                style: AppTypography.labelSM,
              ),
            ],
          ),
        ),
    ],
  );
}

/// Linked wallets and NFTs; "Xem bằng chứng" lists transactions on Fuji.
class ProfileChainCard extends StatelessWidget {
  const ProfileChainCard({
    super.key,
    required this.facts,
    this.proofs = const [],
  });

  final List<(String value, String label)> facts;
  final List<ProfileActivity> proofs;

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
            const Icon(Icons.link_rounded, color: AppColors.primary, size: 22),
            const SizedBox(width: 6),
            Expanded(
              flex: 3,
              child: Text(
                storeBuildOf(context)
                    ? tr('Bằng chứng ghi nhận', 'Recorded proof')
                    : tr('Bằng chứng on-chain', 'On-chain proof'),
                style: AppTypography.headingSM,
              ),
            ),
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
                      title: Text(
                        storeBuildOf(context)
                            ? tr('Bằng chứng ghi nhận', 'Recorded proof')
                            : tr('Bằng chứng on-chain', 'On-chain proof'),
                      ),
                      content: Text(
                        proofs.isEmpty
                            ? storeBuildOf(context)
                                  ? tr(
                                      'Chưa có bản ghi nào.',
                                      'No records yet.',
                                    )
                                  : tr(
                                      'Chưa có giao dịch on-chain nào.',
                                      'No on-chain transactions yet.',
                                    )
                            : [
                                for (final p in proofs)
                                  '${p.title}\n${shortHash(p.txHash!)}',
                              ].join('\n\n'),
                      ),
                      actions: [
                        TextButton(
                          onPressed: () => Navigator.pop(context),
                          child: Text(tr('Đóng', 'Close')),
                        ),
                      ],
                    ),
                  ),
                  child: Text(
                    tr('Xem bằng chứng', 'View proof'),
                    textAlign: TextAlign.center,
                  ),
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
              ...facts,
              if (!storeBuildOf(context))
                ('Avalanche Fuji', tr('Mạng demo', 'Demo network')),
            ])
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    value,
                    style: AppTypography.labelMD.copyWith(
                      color: AppColors.textPrimary,
                    ),
                  ),
                  Text(label, style: AppTypography.labelSM),
                ],
              ),
          ],
        ),
      ],
    ),
  );
}
