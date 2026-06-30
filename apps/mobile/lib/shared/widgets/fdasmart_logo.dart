import 'package:flutter/material.dart';

import '../../core/config/theme/app_colors.dart';
import '../../core/config/theme/app_shadows.dart';
import '../../core/config/theme/app_typography.dart';

/// Pure-Flutter rendering of the FDASmart enterprise hexagon logo
/// with a blue-to-cobalt gradient. Used both inside the app bar (small) and on
/// the onboarding screen (large).
class FdaSmartLogoMark extends StatelessWidget {
  const FdaSmartLogoMark({
    super.key,
    this.size = 28,
    this.withGlow = false,
  });

  final double size;
  final bool withGlow;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: DecoratedBox(
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          boxShadow: withGlow ? AppShadows.nftGlow : null,
        ),
        child: CustomPaint(
          painter: _LogoMarkPainter(),
        ),
      ),
    );
  }
}

class _LogoMarkPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final double sx = size.width / 256.0;
    final double sy = size.height / 256.0;

    final Shader gradientShader = const LinearGradient(
      colors: <Color>[
        Color(0xFF0052FF),
        Color(0xFF0035A0),
      ],
      begin: Alignment.topLeft,
      end: Alignment.bottomRight,
    ).createShader(Offset.zero & size);

    // 1. Outer Hexagon
    final Path outerHex = Path()
      ..moveTo(128 * sx, 20 * sy)
      ..lineTo(232 * sx, 80 * sy)
      ..lineTo(232 * sx, 176 * sy)
      ..lineTo(128 * sx, 236 * sy)
      ..lineTo(24 * sx, 176 * sy)
      ..lineTo(24 * sx, 80 * sy)
      ..close();

    final Paint outerHexFillPaint = Paint()
      ..shader = gradientShader
      ..style = PaintingStyle.fill
      ..color = const Color(0xFFFFFFFF).withValues(alpha: 0.08);

    final Paint outerHexStrokePaint = Paint()
      ..shader = gradientShader
      ..style = PaintingStyle.stroke
      ..strokeWidth = 16 * sx
      ..strokeJoin = StrokeJoin.round;

    canvas.drawPath(outerHex, outerHexFillPaint);
    canvas.drawPath(outerHex, outerHexStrokePaint);

    // 2. Face 1 (Top right)
    final Path face1 = Path()
      ..moveTo(128 * sx, 80 * sy)
      ..lineTo(196 * sx, 112 * sy)
      ..lineTo(196 * sx, 160 * sy)
      ..lineTo(128 * sx, 128 * sy)
      ..close();

    final Paint face1Paint = Paint()
      ..shader = gradientShader
      ..style = PaintingStyle.fill;

    canvas.drawPath(face1, face1Paint);

    // 3. Draw Face 2 (Left)
    final Path face2 = Path()
      ..moveTo(60 * sx, 112 * sy)
      ..lineTo(128 * sx, 144 * sy)
      ..lineTo(128 * sx, 192 * sy)
      ..lineTo(60 * sx, 160 * sy)
      ..close();

    final Paint face2Paint = Paint()
      ..shader = gradientShader
      ..style = PaintingStyle.fill
      ..color = const Color(0xFFFFFFFF).withValues(alpha: 0.9);

    canvas.drawPath(face2, face2Paint);

    // 4. Draw Face 3 (Bottom)
    final Path face3 = Path()
      ..moveTo(128 * sx, 144 * sy)
      ..lineTo(196 * sx, 176 * sy)
      ..lineTo(128 * sx, 208 * sy)
      ..lineTo(60 * sx, 176 * sy)
      ..close();

    final Paint face3Paint = Paint()
      ..shader = gradientShader
      ..style = PaintingStyle.fill
      ..color = const Color(0xFFFFFFFF).withValues(alpha: 0.8);

    canvas.drawPath(face3, face3Paint);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

/// Inline "FDASmart" word-mark composed of the gradient mark + bicolour text:
/// `FDA` in the primary text colour and `Smart` in the blue accent.
class FdaSmartWordmark extends StatelessWidget {
  const FdaSmartWordmark({
    super.key,
    this.markSize = 22,
    this.textStyle,
    this.fdaColor = AppColors.textPrimary,
    this.smartColor = AppColors.secondary,
  });

  final double markSize;
  final TextStyle? textStyle;
  final Color fdaColor;
  final Color smartColor;

  @override
  Widget build(BuildContext context) {
    final TextStyle baseStyle = (textStyle ?? AppTypography.headingMD).copyWith(
      fontWeight: FontWeight.w800,
      letterSpacing: -0.4,
    );

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        FdaSmartLogoMark(size: markSize),
        const SizedBox(width: 8),
        RichText(
          text: TextSpan(
            children: <TextSpan>[
              TextSpan(text: 'FDA', style: baseStyle.copyWith(color: fdaColor)),
              TextSpan(text: 'Smart', style: baseStyle.copyWith(color: smartColor)),
            ],
          ),
        ),
      ],
    );
  }
}

/// Large "FDASmart" wordmark used on the onboarding screen. `FDA` is rendered
/// in white and `Smart` in the blue accent on the same baseline.
class FdaSmartDisplayWordmark extends StatelessWidget {
  const FdaSmartDisplayWordmark({super.key, this.fontSize = 40});

  final double fontSize;

  @override
  Widget build(BuildContext context) {
    final TextStyle style = AppTypography.displayLarge.copyWith(
      fontSize: fontSize,
      height: 1,
    );
    return RichText(
      text: TextSpan(
        children: <TextSpan>[
          TextSpan(
            text: 'FDA',
            style: style.copyWith(color: Colors.white),
          ),
          TextSpan(
            text: 'Smart',
            style: style.copyWith(color: AppColors.secondary),
          ),
        ],
      ),
    );
  }
}

/// 3D-ish hero icon used at the very top of the onboarding screen.
/// Pure-Flutter (no asset image) so the mockup builds anywhere.
class FdaSmartHeroIcon extends StatelessWidget {
  const FdaSmartHeroIcon({super.key, this.size = 88});

  final double size;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(
        painter: _LogoMarkPainter(),
      ),
    );
  }
}

/// Small rounded-square notification bell with a red dot indicator,
/// used inside the home screen app bar.
class NotificationBell extends StatelessWidget {
  const NotificationBell({super.key, this.hasUnread = true, this.onTap});

  final bool hasUnread;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return InkResponse(
      onTap: onTap,
      radius: 24,
      child: SizedBox(
        width: 40,
        height: 40,
        child: Stack(
          clipBehavior: Clip.none,
          alignment: Alignment.center,
          children: <Widget>[
            const Icon(
              Icons.notifications_none_rounded,
              size: 24,
              color: AppColors.textPrimary,
            ),
            if (hasUnread)
              Positioned(
                top: 8,
                right: 9,
                child: Container(
                  width: 8,
                  height: 8,
                  decoration: BoxDecoration(
                    color: AppColors.error,
                    shape: BoxShape.circle,
                    border: Border.all(color: AppColors.surface, width: 1.5),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }

}
