import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../../../core/config/theme/app_typography.dart';
import 'home_artwork.dart';

class HeroCard extends StatelessWidget {
  const HeroCard({super.key, this.onExplorePressed, this.scale = 1});
  final VoidCallback? onExplorePressed;
  final double scale;

  @override
  Widget build(BuildContext context) => ClipRRect(
        borderRadius: BorderRadius.circular(13 * scale),
        child: Container(
          height: 190 *
              scale *
              MediaQuery.textScalerOf(context).scale(1).clamp(1, 3),
          decoration: const BoxDecoration(
              gradient: RadialGradient(
            center: Alignment(0.6, 0.2),
            radius: 1.1,
            colors: <Color>[Color(0xFF032C82), Color(0xFF051738)],
          )),
          child: Stack(children: <Widget>[
            Positioned(
                right: 0,
                top: 0,
                child: ShaderMask(
                  blendMode: BlendMode.dstIn,
                  shaderCallback: (Rect bounds) => const LinearGradient(
                    colors: <Color>[
                      Colors.transparent,
                      Colors.white,
                      Colors.white
                    ],
                    stops: <double>[0, 0.08, 1],
                  ).createShader(bounds),
                  child: HomeArtwork(
                      region: const Rect.fromLTWH(210, 287, 144, 190),
                      scale: scale),
                )),
            Padding(
              padding: EdgeInsets.only(left: 18 * scale, top: 18 * scale),
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      'AI Matching\nSmart Escrow\nNFT Ownership',
                      maxLines: 3,
                      style: GoogleFonts.inter(
                        textStyle: AppTypography.bodyLG,
                        color: Colors.white,
                        fontSize: 20 * scale,
                        height: 1.22,
                        letterSpacing: 0,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    SizedBox(height: 7 * scale),
                    Text(
                      'An toàn hơn. Công bằng hơn.\nGiá trị thật cho tài sản số.',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: AppTypography.bodyLG.copyWith(
                        color: const Color(0xFFE3EAF8),
                        fontSize: 12 * scale,
                        height: 1.5,
                        letterSpacing: -0.2 * scale,
                      ),
                    ),
                    SizedBox(height: 8 * scale),
                    SizedBox(
                      width: 32 * scale,
                      height: 32 * scale,
                      child: IconButton.filled(
                        onPressed: onExplorePressed,
                        tooltip: 'Khám phá ngay',
                        padding: EdgeInsets.zero,
                        style: IconButton.styleFrom(
                            backgroundColor: Colors.white,
                            foregroundColor: const Color(0xFF071330)),
                        icon:
                            Icon(Icons.arrow_forward_rounded, size: 20 * scale),
                      ),
                    ),
                  ]),
            ),
          ]),
        ),
      );
}
