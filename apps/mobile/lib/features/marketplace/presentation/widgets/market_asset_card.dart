import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/config/theme/ref_tokens.dart';
import '../../../../core/utils/formatters.dart';
import '../../data/marketplace_preview.dart';
import 'asset_thumb.dart';

/// Home's `ProjectCard` laid out for a grid: same radius, border, image
/// ground, favourite button and text; the last line shows type, licence and
/// the on-chain tick instead of a rating the API does not have.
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
    final radius = BorderRadius.circular(11 * s);
    return Material(
      color: Colors.white,
      borderRadius: radius,
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Container(
          decoration: BoxDecoration(
              border: Border.all(color: RefTokens.cardBorder),
              borderRadius: radius),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              AspectRatio(
                aspectRatio: 130 / 88,
                child: Stack(children: [
                  Positioned.fill(child: AssetThumb(asset.kind, scale: s)),
                  Positioned(
                    top: 6 * s,
                    right: 4 * s,
                    child: SizedBox(
                      width: 32 * s,
                      height: 32 * s,
                      child: IconButton.filled(
                        onPressed: onFavouriteTap,
                        tooltip: favourite ? 'Bỏ yêu thích' : 'Yêu thích',
                        padding: EdgeInsets.zero,
                        style: IconButton.styleFrom(
                            backgroundColor: Colors.white,
                            foregroundColor: RefTokens.blue),
                        icon: Icon(
                            favourite
                                ? Icons.favorite_rounded
                                : Icons.favorite_border_rounded,
                            size: 18 * s),
                      ),
                    ),
                  ),
                ]),
              ),
              Padding(
                padding: EdgeInsets.fromLTRB(6 * s, 8 * s, 4 * s, 10 * s),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(asset.title,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: AppTypography.sized(12.5,
                                base: AppTypography.bodyLG)
                            .copyWith(
                          color: RefTokens.ink,
                          fontWeight: FontWeight.w600,
                          height: 1.35,
                        )),
                    SizedBox(height: 4 * s),
                    Text(formatVnd(asset.priceVnd),
                        style:
                            AppTypography.sized(15, base: AppTypography.price)
                                .copyWith(color: RefTokens.blue, height: 1.4)),
                    SizedBox(height: 5 * s),
                    Row(children: [
                      Icon(asset.kind.icon,
                          size: 16 * s, color: RefTokens.cardMeta),
                      SizedBox(width: 2 * s),
                      Flexible(
                        child: Text(
                            '${asset.kind.shortLabel} • ${asset.license.label}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: AppTypography.sized(12,
                                    base: AppTypography.bodyLG)
                                .copyWith(
                                    color: RefTokens.cardMeta, height: 1.3)),
                      ),
                      if (asset.onchain) ...[
                        SizedBox(width: 4 * s),
                        Icon(Icons.verified_rounded,
                            size: 14 * s,
                            color: RefTokens.blue,
                            semanticLabel: 'Đã đăng ký on-chain'),
                      ],
                    ]),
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
