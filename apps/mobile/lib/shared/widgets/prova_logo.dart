import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import '../../core/config/theme/app_colors.dart';
import '../../core/config/theme/app_shadows.dart';
import '../../core/config/theme/app_typography.dart';

/// Pure-Flutter rendering of the Prova logo (cobalt variant, as on the web for
/// light backgrounds). Used in the app bar and job cards; the onboarding
/// screens use [ProvaHeroIcon].
class ProvaLogoMark extends StatelessWidget {
  const ProvaLogoMark({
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
        child: const CustomPaint(
          painter: _LogoMarkPainter(_LogoPalette.cobalt),
        ),
      ),
    );
  }
}

/// Gradient stops of one logo variant, copied from apps/web/public/prova-logo*.svg.
class _LogoPalette {
  const _LogoPalette(this.stem, this.loop, this.top, this.inner, this.shadow);

  final List<Color> stem, loop, top, inner;
  final Color shadow;

  /// prova-logo-cobalt.svg — for light backgrounds.
  static const _LogoPalette cobalt = _LogoPalette(
    <Color>[Color(0xFF0052FF), Color(0xFF0A5BFF), Color(0xFF2E74FF)],
    <Color>[Color(0xFF1A62FF), Color(0xFF0052FF), Color(0xFF0046E0)],
    <Color>[Color(0xFF8FB1FF), Color(0xFF5C8DFF), Color(0xFF2366FF)],
    <Color>[Color(0xFFA9C3FF), Color(0xFF7DA3FF), Color(0xFF3B77FF)],
    Color(0xFF003DC4),
  );

  /// prova-logo.svg — for dark backgrounds.
  static const _LogoPalette onDark = _LogoPalette(
    <Color>[Color(0xFF0061FC), Color(0xFF2391FE), Color(0xFF67CDF4)],
    <Color>[Color(0xFF1E90FF), Color(0xFF117AFF), Color(0xFF005CFA)],
    <Color>[Color(0xFFE5F8FC), Color(0xFFC3EAF8), Color(0xFF83D0F7)],
    <Color>[Color(0xFFCBEBF8), Color(0xFFB5E2F8), Color(0xFF73C4FA)],
    Color(0xFF0637A8),
  );
}

/// Paints the Prova mark: the paths of prova-logo.svg (viewBox 292 105 448 488)
/// scaled to fit and centred in the square, like SVG `xMidYMid meet`.
class _LogoMarkPainter extends CustomPainter {
  const _LogoMarkPainter(this.palette);

  final _LogoPalette palette;

  static Paint _gradient(
          Offset from, Offset to, List<Color> colors, List<double> stops) =>
      Paint()..shader = ui.Gradient.linear(from, to, colors, stops);

  @override
  void paint(Canvas canvas, Size size) {
    final double scale = size.shortestSide / 488;
    canvas.save();
    canvas.translate(
        (size.width - 448 * scale) / 2, (size.height - 488 * scale) / 2);
    canvas.scale(scale);
    canvas.translate(-292, -105);

    canvas.clipPath(Path()
      ..fillType = PathFillType.evenOdd
      ..moveTo(664, 209)
      ..cubicTo(655.05, 201.98, 644.92, 196.57, 635, 191)
      ..cubicTo(604.57, 173.9, 574.37, 156.3, 543, 141)
      ..cubicTo(533.9, 136.56, 523.86, 134.28, 514, 132)
      ..cubicTo(506.47, 130.26, 498.73, 129.15, 491, 129)
      ..cubicTo(480.98, 128.81, 470.87, 129.25, 461, 131)
      ..cubicTo(450.09, 132.94, 439.17, 135.6, 429, 140)
      ..cubicTo(416.67, 145.34, 404.79, 151.99, 394, 160)
      ..cubicTo(381.31, 169.43, 369.78, 180.44, 359, 192)
      ..cubicTo(351.36, 200.19, 344.86, 209.45, 339, 219)
      ..cubicTo(335.79, 224.22, 333.88, 230.17, 332, 236)
      ..cubicTo(330.86, 239.55, 330, 243.27, 330, 247)
      ..lineTo(330, 513)
      ..arcToPoint(const Offset(442, 513),
          radius: const Radius.circular(56), clockwise: false)
      ..lineTo(442, 489)
      ..cubicTo(453.33, 492, 464.43, 496.11, 476, 498)
      ..cubicTo(482.91, 499.13, 490.07, 498.95, 497, 498)
      ..cubicTo(507.17, 496.6, 517.22, 494.13, 527, 491)
      ..cubicTo(533.96, 488.77, 540.63, 485.59, 547, 482)
      ..lineTo(632, 434)
      ..cubicTo(637.64, 430.82, 643, 427.11, 648, 423)
      ..cubicTo(654.37, 417.75, 660.55, 412.2, 666, 406)
      ..cubicTo(672.6, 398.49, 678.79, 390.53, 684, 382)
      ..cubicTo(689.83, 372.46, 695.13, 362.49, 699, 352)
      ..cubicTo(703.17, 340.7, 706.05, 328.89, 708, 317)
      ..cubicTo(709.4, 308.44, 709.8, 299.64, 709, 291)
      ..cubicTo(708.12, 281.5, 705.78, 272.13, 703, 263)
      ..cubicTo(701.09, 256.72, 698.08, 250.8, 695, 245)
      ..cubicTo(692.4, 240.1, 689.62, 235.2, 686, 231)
      ..cubicTo(679.23, 223.14, 672.16, 215.4, 664, 209)
      ..close()
      ..moveTo(610, 312)
      ..cubicTo(611.7, 314.89, 612.21, 318.88, 611, 322)
      ..cubicTo(609.63, 325.51, 606.3, 328.17, 603, 330)
      ..lineTo(453, 413)
      ..lineTo(452, 344)
      ..cubicTo(451.95, 340.72, 454.14, 337.71, 456, 335)
      ..cubicTo(457.87, 332.28, 460.14, 329.64, 463, 328)
      ..lineTo(531, 289)
      ..cubicTo(536.32, 285.95, 542.05, 283.49, 548, 282)
      ..cubicTo(551.56, 281.11, 555.78, 280.24, 559, 282)
      ..lineTo(601, 305)
      ..cubicTo(604.33, 306.83, 608.07, 308.72, 610, 312)
      ..close());

    final Paint loop = _gradient(const Offset(530, 275), const Offset(670, 480),
        palette.loop, const <double>[0, .63, 1]);

    canvas.drawRect(const Rect.fromLTWH(300, 100, 460, 490), loop);
    canvas.drawPath(
        Path()
          ..moveTo(439, 211)
          ..lineTo(571, 294)
          ..lineTo(441, 389)
          ..close(),
        Paint()..color = palette.shadow);
    canvas.drawPath(
        Path()
          ..moveTo(441, 409)
          ..lineTo(609, 318)
          ..quadraticBezierTo(616, 315, 622, 322)
          ..lineTo(698, 378)
          ..cubicTo(687, 407, 633, 442, 560, 471)
          ..cubicTo(515, 492, 473, 465, 441, 409)
          ..close(),
        _gradient(const Offset(470, 390), const Offset(623, 389), palette.inner,
            const <double>[0, .54, 1]));
    canvas.drawPath(
        Path()
          ..moveTo(611, 310)
          ..lineTo(719, 369)
          ..lineTo(698, 383)
          ..lineTo(610, 323)
          ..close(),
        loop);
    canvas.drawPath(
        Path()
          ..moveTo(328, 241)
          ..cubicTo(328, 210, 352, 193, 384, 193)
          ..cubicTo(408, 193, 428, 210, 444, 223)
          ..lineTo(444, 512)
          ..cubicTo(444, 546, 419, 575, 385, 575)
          ..cubicTo(351, 575, 328, 548, 328, 515)
          ..close(),
        _gradient(const Offset(350, 195), const Offset(400, 565), palette.stem,
            const <double>[0, .52, 1]));
    canvas.drawPath(
        Path()
          ..moveTo(285, 269)
          ..cubicTo(318, 166, 414, 97, 479, 108)
          ..cubicTo(555, 105, 643, 162, 698, 215)
          ..cubicTo(741, 245, 772, 305, 770, 358)
          ..lineTo(760, 425)
          ..lineTo(394, 200)
          ..cubicTo(367, 190, 348, 199, 285, 269)
          ..close(),
        _gradient(const Offset(460, 150), const Offset(702, 335), palette.top,
            const <double>[0, .5, 1]));
    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _LogoMarkPainter oldDelegate) =>
      oldDelegate.palette != palette;
}

/// Inline "Prova" word-mark composed of the gradient mark + bicolour text:
/// `Pro` in the primary text colour and `va` in the blue accent.
class ProvaWordmark extends StatelessWidget {
  const ProvaWordmark({
    super.key,
    this.markSize = 22,
    this.textStyle,
    this.proColor = AppColors.textPrimary,
    this.vaColor = AppColors.secondary,
  });

  final double markSize;
  final TextStyle? textStyle;
  final Color proColor;
  final Color vaColor;

  @override
  Widget build(BuildContext context) {
    final TextStyle baseStyle = (textStyle ?? AppTypography.headingMD).copyWith(
      fontWeight: FontWeight.w800,
      letterSpacing: -0.4,
    );

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        ProvaLogoMark(size: markSize),
        const SizedBox(width: 8),
        RichText(
          text: TextSpan(
            children: <TextSpan>[
              TextSpan(text: 'Pro', style: baseStyle.copyWith(color: proColor)),
              TextSpan(text: 'va', style: baseStyle.copyWith(color: vaColor)),
            ],
          ),
        ),
      ],
    );
  }
}

/// Large "Prova" wordmark used on the onboarding screen. `Pro` is rendered
/// in white and `va` in the blue accent on the same baseline.
class ProvaDisplayWordmark extends StatelessWidget {
  const ProvaDisplayWordmark({super.key, this.fontSize = 40});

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
            text: 'Pro',
            style: style.copyWith(color: Colors.white),
          ),
          TextSpan(
            text: 'va',
            style: style.copyWith(color: AppColors.secondary),
          ),
        ],
      ),
    );
  }
}

/// Prova logo for the dark onboarding screens (prova-logo.svg palette).
class ProvaHeroIcon extends StatelessWidget {
  const ProvaHeroIcon({super.key, this.size = 88});

  final double size;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: const CustomPaint(
        painter: _LogoMarkPainter(_LogoPalette.onDark),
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
