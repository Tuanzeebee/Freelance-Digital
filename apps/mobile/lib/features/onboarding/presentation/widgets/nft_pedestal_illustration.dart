import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_gradients.dart';

/// Decorative 3D-ish illustration used on the onboarding screen:
/// an NFT card glowing on a violet pedestal, flanked by a shield, a `</>`
/// code badge and a cube — all rendered with pure Flutter primitives so the
/// mockup builds without external assets.
class NftPedestalIllustration extends StatelessWidget {
  const NftPedestalIllustration({super.key, this.size = 260});

  final double size;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: Stack(
        alignment: Alignment.center,
        children: <Widget>[
          // Floor glow.
          Positioned(
            bottom: size * 0.04,
            child: Container(
              width: size * 0.78,
              height: size * 0.10,
              decoration: BoxDecoration(
                shape: BoxShape.rectangle,
                borderRadius: BorderRadius.circular(size * 0.05),
                gradient: RadialGradient(
                  colors: <Color>[
                    AppColors.secondary.withValues(alpha: 0.45),
                    Colors.transparent,
                  ],
                ),
              ),
            ),
          ),

          // Pedestal (perspective ellipse).
          Positioned(
            bottom: size * 0.06,
            child: _Pedestal(size: size * 0.62),
          ),

          // Shield satellite (left).
          Positioned(
            left: 0,
            top: size * 0.42,
            child: _SatelliteIcon(
              icon: Icons.shield_outlined,
              size: size * 0.18,
            ),
          ),

          // Code satellite (right).
          Positioned(
            right: 0,
            top: size * 0.36,
            child: _SatelliteIcon(
              icon: Icons.code_rounded,
              size: size * 0.18,
            ),
          ),

          // Cube satellite (bottom-right).
          Positioned(
            right: size * 0.04,
            bottom: size * 0.18,
            child: _CubeIcon(size: size * 0.16),
          ),

          // Central NFT card.
          Positioned(
            top: size * 0.18,
            child: _NftCard(width: size * 0.46, height: size * 0.5),
          ),
        ],
      ),
    );
  }
}

class _NftCard extends StatelessWidget {
  const _NftCard({required this.width, required this.height});

  final double width;
  final double height;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: width,
      height: height,
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: <Color>[Color(0xFF3D2E8C), Color(0xFF1F1A55)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: AppColors.secondary.withValues(alpha: 0.55),
          width: 1.2,
        ),
        boxShadow: <BoxShadow>[
          BoxShadow(
            color: AppColors.secondary.withValues(alpha: 0.45),
            blurRadius: 28,
            spreadRadius: 4,
          ),
        ],
      ),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            const Align(
              alignment: Alignment.centerLeft,
              child: Text(
                'NFT',
                style: TextStyle(
                  fontFamily: 'Inter',
                  fontSize: 11,
                  fontWeight: FontWeight.w700,
                  color: Colors.white,
                  letterSpacing: 1,
                ),
              ),
            ),
            const SizedBox(height: 8),
            Expanded(
              child: Container(
                decoration: BoxDecoration(
                  gradient: AppGradients.primary,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Center(
                  child: Icon(
                    Icons.image_outlined,
                    color: Colors.white.withValues(alpha: 0.85),
                    size: width * 0.32,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 10),
            Align(
              alignment: Alignment.bottomRight,
              child: Container(
                width: 22,
                height: 22,
                decoration: const BoxDecoration(
                  color: AppColors.success,
                  shape: BoxShape.circle,
                ),
                child: const Icon(Icons.check, color: Colors.white, size: 14),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Pedestal extends StatelessWidget {
  const _Pedestal({required this.size});

  final double size;

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Container(
          width: size,
          height: size * 0.22,
          decoration: BoxDecoration(
            gradient: const LinearGradient(
              colors: <Color>[Color(0xFF5A3FC0), Color(0xFF2D1B69)],
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
            ),
            borderRadius: BorderRadius.all(Radius.elliptical(size, size * 0.22)),
          ),
        ),
        Transform.translate(
          offset: Offset(0, -size * 0.04),
          child: Container(
            width: size * 0.84,
            height: size * 0.10,
            decoration: BoxDecoration(
              gradient: AppGradients.primary,
              borderRadius:
                  BorderRadius.all(Radius.elliptical(size, size * 0.05)),
              boxShadow: <BoxShadow>[
                BoxShadow(
                  color: AppColors.primary.withValues(alpha: 0.5),
                  blurRadius: 24,
                  spreadRadius: 1,
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _SatelliteIcon extends StatelessWidget {
  const _SatelliteIcon({required this.icon, required this.size});

  final IconData icon;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.06),
        borderRadius: BorderRadius.circular(size * 0.28),
        border: Border.all(
          color: AppColors.secondary.withValues(alpha: 0.45),
          width: 1,
        ),
        boxShadow: <BoxShadow>[
          BoxShadow(
            color: AppColors.primary.withValues(alpha: 0.35),
            blurRadius: 18,
          ),
        ],
      ),
      alignment: Alignment.center,
      child: Icon(
        icon,
        size: size * 0.55,
        color: Colors.white.withValues(alpha: 0.92),
      ),
    );
  }
}

class _CubeIcon extends StatelessWidget {
  const _CubeIcon({required this.size});

  final double size;

  @override
  Widget build(BuildContext context) {
    return Transform.rotate(
      angle: 0.18,
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          gradient: const LinearGradient(
            colors: <Color>[Color(0xFF6E4DFF), Color(0xFF3B5BFF)],
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
          ),
          borderRadius: BorderRadius.circular(size * 0.18),
          boxShadow: <BoxShadow>[
            BoxShadow(
              color: AppColors.secondary.withValues(alpha: 0.55),
              blurRadius: 20,
              spreadRadius: 1,
            ),
          ],
        ),
        child: Icon(
          Icons.view_in_ar_outlined,
          size: size * 0.55,
          color: Colors.white.withValues(alpha: 0.85),
        ),
      ),
    );
  }
}
