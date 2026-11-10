import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_gradients.dart';

/// Decorative 3D-ish illustration used on the onboarding screen:
/// an NFT card glowing on a blue pedestal, flanked by a shield, a `</>`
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
          Positioned.fill(
              child: CustomPaint(painter: _BlockchainLinesPainter())),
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
            left: size * 0.06,
            top: size * 0.32,
            child: _SatelliteIcon(
              icon: Icons.shield_outlined,
              size: size * 0.18,
            ),
          ),

          // Code satellite (right).
          Positioned(
            right: size * 0.06,
            top: size * 0.27,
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
          Positioned(
            left: size * 0.10,
            bottom: size * 0.17,
            child: _CubeIcon(size: size * 0.13),
          ),

          // Central NFT card.
          Positioned(
            top: size * 0.08,
            child: Transform(
              transform: Matrix4.identity()
                ..setEntry(3, 2, 0.001)
                ..rotateX(-0.08)
                ..rotateY(-0.08),
              alignment: Alignment.center,
              child: _NftCard(width: size * 0.39, height: size * 0.50),
            ),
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
        gradient: LinearGradient(
          colors: <Color>[
            AppColors.brandCobalt.withValues(alpha: 0.66),
            AppColors.brandCobaltLight.withValues(alpha: 0.40),
            AppColors.gradientDarkEnd.withValues(alpha: 0.27),
          ],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: Colors.white.withValues(alpha: 0.42),
          width: 1.4,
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
                  fontSize: 25,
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
                  color: Colors.white.withValues(alpha: 0.15),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: Colors.white.withValues(alpha: 0.18),
                  ),
                ),
                child: Center(
                  child: Icon(
                    Icons.image_outlined,
                    color: Colors.white.withValues(alpha: 0.85),
                    size: width * 0.52,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 10),
            Align(
              alignment: Alignment.bottomRight,
              child: Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  gradient: AppGradients.primary,
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: Colors.white.withValues(alpha: 0.5),
                    width: 1.2,
                  ),
                ),
                child: const Icon(Icons.check, color: Colors.white, size: 25),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _BlockchainLinesPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final Paint line = Paint()
      ..color = AppColors.primary.withValues(alpha: 0.25)
      ..strokeWidth = 1;
    final Paint dot = Paint()..color = AppColors.brandCobaltVibrant;
    final List<Offset> points = <Offset>[
      Offset(size.width * 0.12, size.height * 0.58),
      Offset(size.width * 0.30, size.height * 0.46),
      Offset(size.width * 0.50, size.height * 0.57),
      Offset(size.width * 0.70, size.height * 0.43),
      Offset(size.width * 0.88, size.height * 0.55),
      Offset(size.width * 0.78, size.height * 0.78),
      Offset(size.width * 0.52, size.height * 0.84),
      Offset(size.width * 0.24, size.height * 0.76),
    ];
    for (int i = 0; i < points.length; i++) {
      canvas.drawCircle(points[i], i.isEven ? 2.2 : 1.5, dot);
      if (i < points.length - 1) {
        canvas.drawLine(points[i], points[i + 1], line);
      }
    }
    canvas.drawLine(points.last, points.first, line);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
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
              colors: <Color>[Color(0xFF1D4ED8), Color(0xFF0A2540)],
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
            ),
            borderRadius:
                BorderRadius.all(Radius.elliptical(size, size * 0.22)),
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
            colors: <Color>[Color(0xFF3575FF), Color(0xFF0052FF)],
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
