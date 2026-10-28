import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_gradients.dart';
import '../../../../core/config/theme/app_typography.dart';
import 'discovery_source_card.dart' show DiscoverySource;

/// Offline vector treatments of discovery channels, independent of text scaling.
class DiscoverySourceIcon extends StatelessWidget {
  const DiscoverySourceIcon({super.key, required this.source, this.size = 42});

  final DiscoverySource source;
  final double size;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
        child: SizedBox(
            width: size,
            height: size,
            child: Center(
                child: switch (source) {
              DiscoverySource.youtube => Container(
                  width: size,
                  height: size * 0.68,
                  decoration: BoxDecoration(
                      color: const Color(0xFFFF0000),
                      borderRadius: BorderRadius.circular(size * 0.18)),
                  child: Icon(Icons.play_arrow_rounded,
                      color: Colors.white, size: size * 0.65),
                ),
              DiscoverySource.tiktok =>
                Stack(alignment: Alignment.center, children: [
                  Transform.translate(
                      offset: Offset(-size * 0.04, size * 0.04),
                      child: Icon(Icons.music_note_rounded,
                          size: size, color: const Color(0xFF25F4EE))),
                  Transform.translate(
                      offset: Offset(size * 0.04, 0),
                      child: Icon(Icons.music_note_rounded,
                          size: size, color: const Color(0xFFFE2C55))),
                  Icon(Icons.music_note_rounded,
                      size: size, color: Colors.black),
                ]),
              DiscoverySource.facebook => Container(
                  width: size,
                  height: size,
                  decoration: const BoxDecoration(
                      shape: BoxShape.circle, gradient: AppGradients.primary),
                  alignment: Alignment.bottomCenter,
                  child: Text('f',
                      textScaler: TextScaler.noScaling,
                      style: AppTypography.displayLarge.copyWith(
                          color: Colors.white,
                          fontSize: size,
                          height: 1,
                          fontWeight: FontWeight.w800)),
                ),
              DiscoverySource.google => CustomPaint(
                  size: Size.square(size), painter: _GoogleMarkPainter()),
              DiscoverySource.friends => ShaderMask(
                  shaderCallback: AppGradients.primary.createShader,
                  child: Icon(Icons.groups_rounded,
                      size: size, color: Colors.white)),
              DiscoverySource.web3 => Icon(Icons.groups_rounded,
                  size: size, color: const Color(0xFF6945FF)),
              DiscoverySource.other => Container(
                  decoration: const BoxDecoration(
                      shape: BoxShape.circle, color: Color(0xFF7D8BA3)),
                  child: Icon(Icons.more_horiz_rounded,
                      size: size, color: Colors.white),
                ),
            })),
      );
}

class _GoogleMarkPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final bounds = (Offset.zero & size).deflate(size.width * 0.12);
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = size.width * 0.17;
    for (final segment in <(double, double, Color)>[
      (-140, 95, const Color(0xFFEA4335)),
      (140, 80, const Color(0xFFFBBC05)),
      (40, 100, const Color(0xFF34A853)),
      (0, 40, AppColors.brandCobaltLight),
    ]) {
      paint.color = segment.$3;
      canvas.drawArc(bounds, segment.$1 * math.pi / 180,
          segment.$2 * math.pi / 180, false, paint);
    }
    paint.color = AppColors.brandCobaltLight;
    canvas.drawLine(Offset(size.width * 0.52, size.height * 0.5),
        Offset(size.width * 0.88, size.height * 0.5), paint);
    canvas.drawLine(Offset(size.width * 0.88, size.height * 0.5),
        Offset(size.width * 0.88, size.height * 0.62), paint);
  }

  @override
  bool shouldRepaint(covariant _GoogleMarkPainter oldDelegate) => false;
}
