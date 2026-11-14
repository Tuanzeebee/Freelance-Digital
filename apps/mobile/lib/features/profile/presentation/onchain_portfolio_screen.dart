import 'package:flutter/material.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/profile_preview.dart';
import 'widgets/profile_ui.dart';

class OnchainPortfolioScreen extends StatefulWidget {
  const OnchainPortfolioScreen({
    super.key,
    required this.owner,
    required this.inbox,
  });

  final ProfileSample owner;
  final InboxPreview inbox;

  @override
  State<OnchainPortfolioScreen> createState() => _OnchainPortfolioScreenState();
}

class _OnchainPortfolioScreenState extends State<OnchainPortfolioScreen> {
  int _tab = 0;

  void _select(int index) => setState(() => _tab = index);

  @override
  Widget build(BuildContext context) {
    final owner = widget.owner;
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
            ProfileStats(
              profile: owner,
              mintedFirst: true,
              onSelected: _select,
            ),
            const SizedBox(height: 6),
            ProfileTabs(
              labels: const [
                'NFT đã mint',
                'Tài sản đã bán',
                'Đánh giá',
                'On-chain',
              ],
              selected: _tab,
              onSelected: _select,
            ),
            const SizedBox(height: 14),
            if (_tab == 0) ...[
              _NftStrip(nfts: owner.nfts),
              const SizedBox(height: 12),
              Row(
                children: [
                  const Expanded(
                    child: Text(
                      'Tài sản nổi bật',
                      style: AppTypography.headingSM,
                    ),
                  ),
                  TextButton(
                    onPressed: () => _select(1),
                    child: const Text('Xem tất cả'),
                  ),
                ],
              ),
            ],
            if (_tab <= 1) ...[
              for (final asset in owner.assets)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: _FeaturedAsset(asset),
                ),
            ],
            if (_tab == 2) ProfileReview(owner),
            if (_tab == 0 || _tab == 3) ProfileChainCard(owner),
          ],
        ),
      ),
    );
  }
}

class _NftStrip extends StatelessWidget {
  const _NftStrip({required this.nfts});

  final List<ProfileNft> nfts;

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
                        ProfileImage(nft.image),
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
                Text(nft.token, style: AppTypography.bodySM),
                const Text('Fuji · Demo', style: AppTypography.labelSM),
              ],
            ),
          ),
      ],
    ),
  );
}

class _FeaturedAsset extends StatelessWidget {
  const _FeaturedAsset(this.asset);

  final ProfileAsset asset;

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
            child: ProfileImage(asset.image),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(asset.title, style: AppTypography.headingSM),
              Text(asset.caption, style: AppTypography.bodySM),
              const SizedBox(height: 2),
              Wrap(
                spacing: 8,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Text(asset.price, style: AppTypography.priceSmall),
                  DecoratedBox(
                    decoration: BoxDecoration(
                      color: AppColors.verifiedBg,
                      borderRadius: AppRadius.chip,
                    ),
                    child: const Padding(
                      padding: EdgeInsets.symmetric(horizontal: 6, vertical: 3),
                      child: Text(
                        'Smart Contract',
                        style: AppTypography.labelSM,
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ],
    ),
  );
}
