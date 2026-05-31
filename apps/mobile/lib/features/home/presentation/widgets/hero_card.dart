import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_gradients.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/utils/design_scale.dart';

/// Dark gradient hero card at the top of the home screen. Shows the 3-line
/// value proposition, a primary CTA pill, and a small AI/blockchain
/// illustration on the right.
class HeroCard extends StatelessWidget {
  const HeroCard({super.key, this.onExplorePressed});

  final VoidCallback? onExplorePressed;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(AppRadius.md),
      child: Container(
        padding: EdgeInsets.fromLTRB(
          context.sx(20),
          context.sy(28),
          context.sx(9),
          context.sy(18),
        ),
        decoration: BoxDecoration(
          gradient: AppGradients.heroDark,
          borderRadius: BorderRadius.circular(AppRadius.md),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            SizedBox(
              width: context.sx(195),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  _line(context, 'AI kết nối đúng người'),
                  _line(context, 'Smart Contract bảo vệ'),
                  _line(context, 'NFT xác thực quyền sở hữu'),
                  SizedBox(height: context.sy(16)),
                  _ExploreButton(onPressed: onExplorePressed),
                ],
              ),
            ),
            SizedBox(width: context.sx(6)),
            _HeroIllustration(size: context.ss(130)),
          ],
        ),
      ),
    );
  }

  Widget _line(BuildContext context, String text) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 2),
      child: Text(
        text,
        style: AppTypography.headingSM.copyWith(
          color: Colors.white,
          fontSize: context.ss(16),
          fontWeight: FontWeight.w700,
          height: 1.42,
        ),
      ),
    );
  }
}

class _ExploreButton extends StatelessWidget {
  const _ExploreButton({this.onPressed});

  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onPressed,
        borderRadius: AppRadius.button,
        child: Ink(
          height: context.sy(40),
          width: context.sx(124),
          padding: const EdgeInsets.symmetric(horizontal: 16),
          decoration: BoxDecoration(
            gradient: AppGradients.primary,
            borderRadius: AppRadius.button,
          ),
          child: Center(
            child: Text(
              'Khám phá ngay',
              style: AppTypography.labelMD.copyWith(
                color: Colors.white,
                fontWeight: FontWeight.w700,
                fontSize: context.ss(12.5),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _HeroIllustration extends StatelessWidget {
  const _HeroIllustration({required this.size});

  final double size;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: Stack(
        alignment: Alignment.center,
        children: <Widget>[
          // Outer ring.
          Container(
            width: size * 0.92,
            height: size * 0.92,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              border: Border.all(
                color: AppColors.secondary.withValues(alpha: 0.4),
              ),
            ),
          ),
          // Inner blue ring.
          Container(
            width: size * 0.65,
            height: size * 0.65,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              border: Border.all(
                color: AppColors.primary.withValues(alpha: 0.6),
              ),
            ),
          ),
          // Chip core with brain icon (AI).
          Container(
            width: size * 0.46,
            height: size * 0.46,
            decoration: BoxDecoration(
              gradient: AppGradients.primary,
              borderRadius: BorderRadius.circular(size * 0.11),
              boxShadow: <BoxShadow>[
                BoxShadow(
                  color: AppColors.secondary.withValues(alpha: 0.6),
                  blurRadius: 20,
                  spreadRadius: 1,
                ),
              ],
            ),
            child: Icon(
              Icons.psychology_alt_outlined,
              color: Colors.white.withValues(alpha: 0.95),
              size: size * 0.26,
            ),
          ),
          // Decorative satellite dots.
          _Satellite(
              position: Alignment.topRight,
              icon: Icons.hub_outlined,
              size: size * 0.16),
          _Satellite(
              position: Alignment.bottomLeft,
              icon: Icons.token_outlined,
              size: size * 0.16),
        ],
      ),
    );
  }
}

class _Satellite extends StatelessWidget {
  const _Satellite({
    required this.position,
    required this.icon,
    required this.size,
  });

  final Alignment position;
  final IconData icon;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: position,
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: 0.10),
          shape: BoxShape.circle,
          border: Border.all(
            color: Colors.white.withValues(alpha: 0.25),
          ),
        ),
        alignment: Alignment.center,
        child: Icon(icon, size: size * 0.55, color: Colors.white),
      ),
    );
  }
}
