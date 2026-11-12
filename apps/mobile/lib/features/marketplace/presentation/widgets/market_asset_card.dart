import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_shadows.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/config/theme/ref_tokens.dart';
import '../../../../core/utils/formatters.dart';
import '../../../../shared/widgets/app_text.dart';
import '../../data/marketplace_preview.dart';
import 'asset_thumb.dart';

class MarketAssetCard extends StatelessWidget {
  const MarketAssetCard(
    this.asset, {
    super.key,
    required this.scale,
    required this.onTap,
    required this.favourite,
    required this.onFavouriteTap,
  });

  final MarketAsset asset;
  final double scale;
  final VoidCallback onTap;
  final bool favourite;
  final VoidCallback onFavouriteTap;

  @override
  Widget build(BuildContext context) {
    final s = scale;
    final titleHeight = MediaQuery.textScalerOf(context).scale(14) * 2.5;
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: AppRadius.cardMD,
        boxShadow: AppShadows.card,
      ),
      child: Material(
        color: Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: AppRadius.cardMD,
          side: const BorderSide(color: RefTokens.cardBorder),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              AspectRatio(
                aspectRatio: 2.14,
                child: Stack(
                  children: [
                    Positioned.fill(
                      child: AssetThumb(
                        asset.kind,
                        scale: s,
                        coverAsset: asset.coverAsset,
                      ),
                    ),
                    Positioned(
                      top: 0,
                      right: 1 * s,
                      child: IconButton(
                        onPressed: onFavouriteTap,
                        tooltip: favourite ? 'Bỏ yêu thích' : 'Yêu thích',
                        constraints: const BoxConstraints.tightFor(
                          width: 44,
                          height: 44,
                        ),
                        padding: EdgeInsets.zero,
                        icon: CircleAvatar(
                          radius: 16,
                          backgroundColor: Colors.white,
                          foregroundColor: favourite
                              ? RefTokens.blue
                              : RefTokens.ink,
                          child: Icon(
                            favourite
                                ? Icons.favorite_rounded
                                : Icons.favorite_border_rounded,
                            size: 18,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              Padding(
                padding: EdgeInsets.fromLTRB(11 * s, 8 * s, 11 * s, 8 * s),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    ConstrainedBox(
                      constraints: BoxConstraints(minHeight: titleHeight),
                      child: Row(
                        children: [
                          Expanded(
                            child: AppText(
                              asset.title,
                              maxLines: 2,
                              style: AppTypography.labelLG.copyWith(
                                height: 1.25,
                              ),
                              weight: FontWeight.w700,
                              color: RefTokens.ink,
                            ),
                          ),
                          if (asset.onchain) ...[
                            const SizedBox(width: 4),
                            const Icon(
                              Icons.verified_rounded,
                              size: 15,
                              color: RefTokens.blue,
                            ),
                          ],
                        ],
                      ),
                    ),
                    SizedBox(height: 3 * s),
                    AppText.price(
                      formatVnd(asset.priceVnd),
                      color: RefTokens.blue,
                    ),
                    SizedBox(height: 4 * s),
                    Wrap(
                      spacing: 10 * s,
                      runSpacing: 2,
                      children: [
                        _AssetMeta(asset.kind.icon, asset.kind.shortLabel),
                        _AssetMeta(
                          Icons.description_outlined,
                          asset.license.label,
                        ),
                      ],
                    ),
                    if (asset.onchain) ...[
                      SizedBox(height: 6 * s),
                      DecoratedBox(
                        decoration: BoxDecoration(
                          color: RefTokens.successBg,
                          borderRadius: AppRadius.badge,
                        ),
                        child: Padding(
                          padding: EdgeInsets.symmetric(
                            horizontal: 8 * s,
                            vertical: 4 * s,
                          ),
                          child: const Row(
                            children: [
                              Icon(
                                Icons.link_rounded,
                                size: 14,
                                color: RefTokens.successInk,
                              ),
                              SizedBox(width: 5),
                              Flexible(
                                child: AppText.labelSM(
                                  'Đã đăng ký on-chain',
                                  color: RefTokens.successInk,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _AssetMeta extends StatelessWidget {
  const _AssetMeta(this.icon, this.label);

  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      Icon(icon, size: 13, color: RefTokens.cardMeta),
      const SizedBox(width: 4),
      Flexible(
        child: AppText(
          label,
          style: AppTypography.labelSM,
          weight: FontWeight.w400,
          color: RefTokens.cardMeta,
        ),
      ),
    ],
  );
}
