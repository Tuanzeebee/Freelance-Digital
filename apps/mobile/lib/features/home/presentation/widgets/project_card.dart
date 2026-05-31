import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_shadows.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/utils/design_scale.dart';

/// Project card used in the horizontal "Dự án nổi bật" row.
///
/// Layout:
///   - thumbnail (gradient placeholder + decorative icon)
///   - title (2 lines, headingSM)
///   - price (primary, bold)
///   - AI helper count ("AI gợi ý X freelancer")
class ProjectCard extends StatelessWidget {
  const ProjectCard({
    super.key,
    required this.title,
    required this.priceLabel,
    required this.aiCount,
    required this.thumbnailIcon,
    required this.thumbnailColors,
    this.bookmarked = false,
  });

  final String title;
  final String priceLabel;
  final int aiCount;
  final IconData thumbnailIcon;
  final List<Color> thumbnailColors;
  final bool bookmarked;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: context.sx(112),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(AppRadius.md),
        boxShadow: AppShadows.card,
        border: Border.all(color: AppColors.border.withValues(alpha: 0.6)),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          _Thumbnail(
            icon: thumbnailIcon,
            colors: thumbnailColors,
            bookmarked: bookmarked,
          ),
          Expanded(
            child: Padding(
              padding: EdgeInsets.fromLTRB(
                context.sx(10),
                context.sy(8),
                context.sx(8),
                context.sy(8),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Flexible(
                    child: Text(
                      title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: AppTypography.headingSM.copyWith(
                        fontSize: context.ss(12),
                        height: 1.22,
                      ),
                    ),
                  ),
                  SizedBox(height: context.sy(5)),
                  Text(priceLabel,
                      style: AppTypography.priceSmall
                          .copyWith(fontSize: context.ss(12))),
                  SizedBox(height: context.sy(3)),
                  Text(
                    'AI gợi ý $aiCount freelancer',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppTypography.bodySM.copyWith(
                      color: AppColors.textHint,
                      fontSize: context.ss(10),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _Thumbnail extends StatelessWidget {
  const _Thumbnail({
    required this.icon,
    required this.colors,
    required this.bookmarked,
  });

  final IconData icon;
  final List<Color> colors;
  final bool bookmarked;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: context.sy(82),
      child: Stack(
        children: <Widget>[
          Positioned.fill(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  colors: colors,
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
              ),
              child: Center(
                child: Icon(
                  icon,
                  size: context.ss(35),
                  color: Colors.white.withValues(alpha: 0.85),
                ),
              ),
            ),
          ),
          Positioned(
            top: 8,
            right: 8,
            child: Container(
              width: 28,
              height: 28,
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.85),
                shape: BoxShape.circle,
              ),
              alignment: Alignment.center,
              child: Icon(
                bookmarked
                    ? Icons.bookmark_rounded
                    : Icons.bookmark_border_rounded,
                size: 16,
                color: AppColors.primary,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
