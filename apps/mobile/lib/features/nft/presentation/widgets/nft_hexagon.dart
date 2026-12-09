import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_gradients.dart';
import '../../../../core/config/theme/app_shadows.dart';
import '../../../../shared/widgets/store_purchase_notice.dart';

/// Glowing NFT hexagon centerpiece used in the NFT Ownership banner.
class NftHexagon extends StatelessWidget {
  const NftHexagon({super.key, this.size = 130});

  final double size;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: Stack(
        alignment: Alignment.center,
        children: <Widget>[
          // Outer cobalt blue glow (rendered as a circular shadow source).
          Container(
            width: size * 0.92,
            height: size * 0.92,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              boxShadow: AppShadows.nftGlow,
            ),
          ),
          // Hexagon body with gradient fill + thin blue stroke.
          CustomPaint(size: Size(size, size), painter: const _HexagonPainter()),
          CustomPaint(
            size: Size(size * 0.70, size * 0.70),
            painter: const _HexagonPainter(strokeOnly: true),
          ),
          // Inner "NFT" label; the Play build shows a check (ADR-055).
          Text(
            storeBuildOf(context) ? '✓' : 'NFT',
            style: const TextStyle(
              fontFamily: 'Inter',
              fontSize: 24,
              fontWeight: FontWeight.w800,
              letterSpacing: 1.2,
              color: Colors.white,
            ),
          ),
        ],
      ),
    );
  }
}

class _HexagonPainter extends CustomPainter {
  const _HexagonPainter({this.strokeOnly = false});

  final bool strokeOnly;

  @override
  void paint(Canvas canvas, Size size) {
    final Path path = _hexagonPath(size);

    if (!strokeOnly) {
      final Paint fill = Paint()
        ..shader = AppGradients.primary.createShader(
          Rect.fromLTWH(0, 0, size.width, size.height),
        )
        ..style = PaintingStyle.fill;
      canvas.drawPath(path, fill);
    }

    final Paint stroke = Paint()
      ..color = Colors.white.withValues(alpha: strokeOnly ? 0.55 : 0.35)
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeOnly ? 2 : 1.5;
    canvas.drawPath(path, stroke);
  }

  Path _hexagonPath(Size size) {
    final double w = size.width;
    final double h = size.height;
    final double cx = w / 2;
    final double cy = h / 2;
    final double r = w * 0.46;
    final Path path = Path();
    for (int i = 0; i < 6; i++) {
      // Pointy-top orientation: start at -30° and step every 60°.
      final double angle = (i * 60 - 30) * math.pi / 180;
      final double x = cx + r * math.cos(angle);
      final double y = cy + r * math.sin(angle);
      if (i == 0) {
        path.moveTo(x, y);
      } else {
        path.lineTo(x, y);
      }
    }
    path.close();
    return path;
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
