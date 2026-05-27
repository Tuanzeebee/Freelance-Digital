import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_gradients.dart';
import '../../../../core/config/theme/app_radius.dart';
import 'nft_hexagon.dart';

/// Full-width dark gradient banner used at the top of the NFT Ownership
/// screen. Hosts the glowing hexagon and a few decorative cube satellites.
class NftBanner extends StatelessWidget {
  const NftBanner({super.key, this.height = 200});

  final double height;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: height,
      decoration: BoxDecoration(
        gradient: AppGradients.nftBanner,
        borderRadius: BorderRadius.circular(AppRadius.lg),
      ),
      child: const Stack(
        children: <Widget>[
          // Decorative cubes.
          Positioned(
            left: 16,
            top: 24,
            child: _Cube(size: 26),
          ),
          Positioned(
            right: 24,
            top: 30,
            child: _Cube(size: 22),
          ),
          Positioned(
            left: 32,
            bottom: 24,
            child: _Cube(size: 18),
          ),
          Positioned(
            right: 28,
            bottom: 26,
            child: _Cube(size: 24),
          ),
          // Central glowing hexagon.
          Center(child: NftHexagon(size: 130)),
        ],
      ),
    );
  }
}

class _Cube extends StatelessWidget {
  const _Cube({required this.size});

  final double size;

  @override
  Widget build(BuildContext context) {
    return Transform.rotate(
      angle: 0.2,
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: 0.08),
          borderRadius: BorderRadius.circular(size * 0.22),
          border: Border.all(
            color: AppColors.secondary.withValues(alpha: 0.45),
          ),
        ),
        child: Icon(
          Icons.view_in_ar_outlined,
          size: size * 0.55,
          color: Colors.white.withValues(alpha: 0.75),
        ),
      ),
    );
  }
}
