import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../shared/widgets/async_view.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/profile_models.dart';
import '../providers/profile_providers.dart';
import 'widgets/profile_ui.dart';
import '../../../shared/widgets/store_purchase_notice.dart';

/// NFTs, sold assets and reviews of [username]; null is the signed-in user.
class OnchainPortfolioScreen extends ConsumerStatefulWidget {
  const OnchainPortfolioScreen({super.key, this.username, required this.inbox});

  final String? username;
  final InboxPreview inbox;

  @override
  ConsumerState<OnchainPortfolioScreen> createState() =>
      _OnchainPortfolioScreenState();
}

class _OnchainPortfolioScreenState
    extends ConsumerState<OnchainPortfolioScreen> {
  int _tab = 0;

  void _select(int index) => setState(() => _tab = index);

  @override
  Widget build(BuildContext context) {
    final owner = widget.username == null
        ? ref.watch(myProfileProvider)
        : ref.watch(publicProfileProvider(widget.username!));
    return ProfileFrame(
      inbox: widget.inbox,
      child: Padding(
        padding: profileInset,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text('Portfolio on-chain', style: AppTypography.headingLG),
            const SizedBox(height: 3),
            const Text(
              'Tài sản, NFT và hoạt động blockchain minh bạch',
              style: AppTypography.bodySM,
            ),
            const SizedBox(height: 12),
            AsyncView(value: owner, data: _body),
          ],
        ),
      ),
    );
  }

  Widget _body(Profile p) => AsyncView(
    value: ref.watch(portfolioProvider(p.username, null)),
    onRetry: () => ref.invalidate(portfolioProvider(p.username, null)),
    data: (page) {
      List<PortfolioItem> of(PortfolioKind k) => [
        for (final i in page.items)
          if (i.kind == k) i,
      ];
      final nfts = of(PortfolioKind.nftOwned);
      final sold = of(PortfolioKind.assetSold);
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ProfileStats(
            tinted: true,
            onSelected: _select,
            stats: [
              stat(
                Icons.token_outlined,
                page.counts[PortfolioKind.nftOwned] ?? nfts.length,
                'NFT sở hữu',
              ),
              stat(
                Icons.view_in_ar_outlined,
                page.counts[PortfolioKind.assetSold] ?? sold.length,
                'Tài sản đã bán',
              ),
              stat(
                Icons.star_rounded,
                ratingText(p.ratingAvg, p.ratingCount),
                'Đánh giá (${p.ratingCount})',
                warm: true,
              ),
              stat(
                Icons.storefront_outlined,
                page.counts[PortfolioKind.assetListed] ?? 0,
                'Đang bán',
              ),
            ],
          ),
          const SizedBox(height: 6),
          ProfileTabs(
            labels: const [
              'NFT sở hữu',
              'Tài sản đã bán',
              'Đánh giá',
              'On-chain',
            ],
            selected: _tab,
            onSelected: _select,
          ),
          const SizedBox(height: 14),
          if (_tab == 0) ...[
            nfts.isEmpty
                ? const ProfileEmpty('Chưa có NFT nào.')
                : _NftStrip(nfts: nfts),
            const SizedBox(height: 12),
            Row(
              children: [
                const Expanded(
                  child: Text('Tài sản đã bán', style: AppTypography.headingSM),
                ),
                TextButton(
                  onPressed: () => _select(1),
                  child: const Text('Xem tất cả'),
                ),
              ],
            ),
          ],
          if (_tab <= 1) ...[
            if (sold.isEmpty && _tab == 1)
              const ProfileEmpty('Chưa bán tài sản nào.'),
            for (final item in _tab == 0 ? sold.take(3) : sold)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: _SoldAsset(item),
              ),
          ],
          if (_tab == 2)
            AsyncView(
              value: ref.watch(profileReviewsProvider(p.username)),
              data: (reviews) => ProfileReviews(
                ratingAvg: p.ratingAvg,
                ratingCount: p.ratingCount,
                reviews: reviews,
              ),
            ),
          if (_tab == 0 || _tab == 3)
            ProfileChainCard(
              facts: [('${nfts.length}', 'NFT sở hữu')],
              proofs: [
                for (final i in page.items)
                  if (i.txHash != null)
                    ProfileActivity(
                      id: i.id,
                      kind: i.kind.api,
                      title: i.title,
                      at: i.occurredAt ?? DateTime(2026),
                      txHash: i.txHash,
                    ),
              ],
            ),
        ],
      );
    },
  );
}

class _NftStrip extends StatelessWidget {
  const _NftStrip({required this.nfts});

  final List<PortfolioItem> nfts;

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
    scrollDirection: Axis.horizontal,
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final (index, nft) in nfts.indexed)
          Container(
            width: 122,
            margin: EdgeInsets.only(left: index == 0 ? 0 : 10),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                AspectRatio(
                  aspectRatio: 1.09,
                  child: ClipRRect(
                    borderRadius: AppRadius.cardSM,
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        nft.thumbnailUrl == null
                            ? const ColoredBox(
                                color: AppColors.surfaceSecondary,
                                child: Icon(
                                  Icons.token_outlined,
                                  color: AppColors.primary,
                                ),
                              )
                            : ProfileImage(nft.thumbnailUrl!),
                        Positioned(
                          left: 6,
                          right: 6,
                          bottom: 5,
                          child: Align(
                            alignment: Alignment.centerLeft,
                            child: DecoratedBox(
                              decoration: BoxDecoration(
                                color: AppColors.success,
                                borderRadius: AppRadius.chip,
                              ),
                              child: Padding(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 7,
                                  vertical: 3,
                                ),
                                child: Text(
                                  'Đã mint',
                                  style: AppTypography.labelSM.copyWith(
                                    color: AppColors.textOnDark,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 5),
                Text(
                  nft.title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTypography.labelSM.copyWith(
                    color: AppColors.textPrimary,
                  ),
                ),
                Text(portfolioCaption(nft), style: AppTypography.bodySM),
                if (!storeBuildOf(context))
                  const Text('Fuji · Demo', style: AppTypography.labelSM),
              ],
            ),
          ),
      ],
    ),
  );
}

class _SoldAsset extends StatelessWidget {
  const _SoldAsset(this.item);

  final PortfolioItem item;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(6),
    decoration: BoxDecoration(
      border: Border.all(color: AppColors.borderSoft),
      borderRadius: AppRadius.cardSM,
    ),
    child: Row(
      children: [
        SizedBox(
          width: 78,
          height: 64,
          child: ClipRRect(
            borderRadius: AppRadius.input,
            child: item.thumbnailUrl == null
                ? const ColoredBox(color: AppColors.surfaceSecondary)
                : ProfileImage(item.thumbnailUrl!),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(item.title, style: AppTypography.headingSM),
              Text(portfolioCaption(item), style: AppTypography.bodySM),
            ],
          ),
        ),
      ],
    ),
  );
}
