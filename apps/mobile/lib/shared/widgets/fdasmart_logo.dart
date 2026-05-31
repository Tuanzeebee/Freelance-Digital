import 'package:flutter/material.dart';

import '../../core/config/theme/app_colors.dart';
import '../../core/config/theme/app_shadows.dart';
import '../../core/config/theme/app_typography.dart';

/// Pure-Flutter rendering of the FDASmart logomark — a stylised 3D "F" tile
/// with a violet→blue gradient. Used both inside the app bar (small) and on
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
          painter: _CubeFMarkPainter(),
        ),
      ),
    );
  }
}

class _CubeFMarkPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final double w = size.width;
    final double h = size.height;
    final Paint paint = Paint()
      ..shader = const LinearGradient(
        colors: <Color>[
          AppColors.magenta,
          AppColors.electricPurple,
          Color(0xFF40A4FF),
        ],
        begin: Alignment.bottomLeft,
        end: Alignment.topRight,
      ).createShader(Offset.zero & size)
      ..style = PaintingStyle.fill;
    final Paint glow = Paint()
      ..color = AppColors.electricPurple.withValues(alpha: 0.16)
      ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 10);

    final Path top = Path()
      ..moveTo(w * 0.18, h * 0.29)
      ..lineTo(w * 0.50, h * 0.08)
      ..lineTo(w * 0.86, h * 0.29)
      ..lineTo(w * 0.86, h * 0.43)
      ..lineTo(w * 0.50, h * 0.24)
      ..lineTo(w * 0.32, h * 0.36)
      ..lineTo(w * 0.32, h * 0.47)
      ..lineTo(w * 0.58, h * 0.60)
      ..lineTo(w * 0.40, h * 0.72)
      ..lineTo(w * 0.18, h * 0.60)
      ..close();
    final Path bottom = Path()
      ..moveTo(w * 0.42, h * 0.72)
      ..lineTo(w * 0.86, h * 0.48)
      ..lineTo(w * 0.86, h * 0.63)
      ..lineTo(w * 0.58, h * 0.80)
      ..lineTo(w * 0.58, h * 0.92)
      ..lineTo(w * 0.42, h * 0.84)
      ..close();
    canvas.drawPath(top.shift(Offset(0, h * 0.015)), glow);
    canvas.drawPath(bottom.shift(Offset(0, h * 0.015)), glow);
    canvas.drawPath(top, paint);
    canvas.drawPath(bottom, paint);

    final Paint shine = Paint()
      ..color = Colors.white.withValues(alpha: 0.22)
      ..style = PaintingStyle.stroke
      ..strokeWidth = w * 0.035
      ..strokeCap = StrokeCap.round;
    canvas.drawLine(
      Offset(w * 0.48, h * 0.11),
      Offset(w * 0.78, h * 0.29),
      shine,
    );
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

/// Inline "FDASmart" word-mark composed of the gradient mark + bicolour text:
/// `FDA` in the primary text colour and `Smart` in the violet accent.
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
/// in white and `Smart` in the violet accent on the same baseline.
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
        painter: _CubeFMarkPainter(),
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
