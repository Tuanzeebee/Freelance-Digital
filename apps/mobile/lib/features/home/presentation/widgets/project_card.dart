import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../../../core/config/theme/app_typography.dart';
import 'home_artwork.dart';

class ProjectCard extends StatelessWidget {
  const ProjectCard({
    super.key,
    required this.title,
    required this.priceLabel,
    required this.ratingLabel,
    required this.thumbnailRegion,
    required this.onTap,
    required this.onFavouriteTap,
    this.favourite = false,
    this.scale = 1,
  });
  final String title;
  final String priceLabel;
  final String ratingLabel;
  final Rect thumbnailRegion;
  final VoidCallback onTap;
  final VoidCallback onFavouriteTap;
  final bool favourite;
  final double scale;

  @override
  Widget build(BuildContext context) => SizedBox(
        width: 130 * scale,
        child: Material(
          color: Colors.white,
          borderRadius: BorderRadius.circular(11 * scale),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onTap,
            child: Container(
              decoration: BoxDecoration(
                  border: Border.all(color: const Color(0xFFEDF0F7)),
                  borderRadius: BorderRadius.circular(11 * scale)),
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    SizedBox(
                        height: 88 * scale,
                        child: Stack(children: <Widget>[
                          Positioned.fill(
                              child: ColoredBox(
                            color: const Color(0xFFEDF1FA),
                            child: Align(
                                alignment: Alignment.topLeft,
                                child: HomeArtwork(
                                    region: thumbnailRegion, scale: scale)),
                          )),
                          Positioned(
                            top: 6 * scale,
                            right: 4 * scale,
                            child: SizedBox(
                              width: 32 * scale,
                              height: 32 * scale,
                              child: IconButton.filled(
                                onPressed: onFavouriteTap,
                                tooltip:
                                    favourite ? 'Bỏ yêu thích' : 'Yêu thích',
                                padding: EdgeInsets.zero,
                                style: IconButton.styleFrom(
                                    backgroundColor: Colors.white,
                                    foregroundColor: const Color(0xFF0067FF)),
                                icon: Icon(
                                    favourite
                                        ? Icons.favorite_rounded
                                        : Icons.favorite_border_rounded,
                                    size: 18 * scale),
                              ),
                            ),
                          ),
                        ])),
                    Padding(
                      padding: EdgeInsets.fromLTRB(
                          6 * scale, 8 * scale, 4 * scale, 10 * scale),
                      child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: <Widget>[
                            Text(title,
                                style: GoogleFonts.inter(
                                  textStyle: AppTypography.bodyLG,
                                  color: const Color(0xFF071330),
                                  fontSize: 12.5 * scale,
                                  fontWeight: FontWeight.w600,
                                  letterSpacing: -0.3 * scale,
                                  height: 1.35,
                                )),
                            SizedBox(height: 4 * scale),
                            Text(priceLabel,
                                style: AppTypography.price.copyWith(
                                    color: const Color(0xFF0067FF),
                                    fontSize: 15 * scale,
                                    height: 1.4,
                                    letterSpacing: -0.3 * scale)),
                            SizedBox(height: 5 * scale),
                            Row(children: <Widget>[
                              Icon(Icons.star_rounded,
                                  color: const Color(0xFFFFB20A),
                                  size: 16 * scale),
                              SizedBox(width: 2 * scale),
                              Flexible(
                                  child: Text(ratingLabel,
                                      style: AppTypography.bodyLG.copyWith(
                                        color: const Color(0xFF657596),
                                        fontSize: 12 * scale,
                                        height: 1.3,
                                        letterSpacing: -0.3 * scale,
                                      ))),
                            ]),
                          ]),
                    ),
                  ]),
            ),
          ),
        ),
      );
}
