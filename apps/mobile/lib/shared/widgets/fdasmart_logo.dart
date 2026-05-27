import 'package:flutter/material.dart';

import '../../core/config/theme/app_colors.dart';
import '../../core/config/theme/app_gradients.dart';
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
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        gradient: AppGradients.primary,
        borderRadius: BorderRadius.circular(size * 0.22),
        boxShadow: withGlow ? AppShadows.nftGlow : null,
      ),
      child: CustomPaint(
        painter: _FMarkPainter(),
      ),
    );
  }
}

class _FMarkPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final Paint paint = Paint()
      ..color = Colors.white
      ..style = PaintingStyle.fill;

    final double w = size.width;
    final double h = size.height;
    final double thickness = h * 0.16;
    final double padding = w * 0.22;

    // Vertical stem of the "F".
    final Rect stem = Rect.fromLTWH(padding, padding, thickness, h - padding * 2);
    canvas.drawRRect(
      RRect.fromRectAndRadius(stem, Radius.circular(thickness * 0.4)),
      paint,
    );

    // Top horizontal bar.
    final Rect top = Rect.fromLTWH(padding, padding, w - padding * 2, thickness);
    canvas.drawRRect(
      RRect.fromRectAndRadius(top, Radius.circular(thickness * 0.4)),
      paint,
    );

    // Middle bar (shorter).
    final Rect mid = Rect.fromLTWH(
      padding,
      h * 0.45,
      (w - padding * 2) * 0.7,
      thickness,
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(mid, Radius.circular(thickness * 0.4)),
      paint,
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
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        gradient: AppGradients.primary,
        borderRadius: BorderRadius.circular(size * 0.24),
        boxShadow: <BoxShadow>[
          BoxShadow(
            color: AppColors.secondary.withValues(alpha: 0.55),
            blurRadius: 32,
            spreadRadius: 4,
          ),
        ],
      ),
      child: CustomPaint(
        painter: _FMarkPainter(),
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
