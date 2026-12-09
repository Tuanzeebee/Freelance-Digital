import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/router/route_names.dart';
import 'login_reference_icon.dart';
import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/app_prefs.dart';

enum AuthOptionPage { email, wallet, social }

TextStyle authText(
  double size, {
  Color? color,
  FontWeight weight = FontWeight.w400,
  double height = 1.3,
}) => AppTypography.sized(size).copyWith(
  color:
      color ?? AppColors.tone(const Color(0xFF07172F), const Color(0xFFF1F5F9)),
  fontWeight: weight,
  height: height,
);

void authUnavailable(BuildContext context, String message) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));
}

Widget authAction(double scale, String label, VoidCallback onPressed) =>
    SizedBox(
      width: double.infinity,
      child: FilledButton(
        onPressed: onPressed,
        style: FilledButton.styleFrom(
          backgroundColor: const Color(0xFF005BFF),
          foregroundColor: Colors.white,
          minimumSize: Size.fromHeight(math.max(48, 48 * scale)),
          padding: EdgeInsets.symmetric(
            horizontal: 14 * scale,
            vertical: 12 * scale,
          ),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12 * scale),
          ),
        ),
        child: Row(
          children: [
            SizedBox(width: 20 * scale),
            Expanded(
              child: Text(
                label,
                textAlign: TextAlign.center,
                style: authText(
                  15,
                  color: Colors.white,
                  weight: FontWeight.w600,
                ),
              ),
            ),
            Icon(Icons.arrow_forward_rounded, size: 20 * scale),
          ],
        ),
      ),
    );

/// Header artwork is clipped from the supplied board; controls/text are native.
class AuthOptionScaffold extends StatelessWidget {
  const AuthOptionScaffold({super.key, required this.page, required this.body});
  final AuthOptionPage page;
  final Widget Function(BuildContext context, double scale) body;

  @override
  Widget build(BuildContext context) => AnnotatedRegion<SystemUiOverlayStyle>(
    value: SystemUiOverlayStyle.light.copyWith(
      statusBarColor: Colors.transparent,
      systemNavigationBarColor: AppColors.tone(
        const Color(0xFFFAFCFF),
        const Color(0xFF020617),
      ),
      systemNavigationBarIconBrightness: Brightness.dark,
    ),
    child: Scaffold(
      backgroundColor: const Color(0xFF001527),
      body: LayoutBuilder(
        builder: (context, constraints) {
          final insets = MediaQuery.paddingOf(context);
          final width = math.min(
            430.0,
            constraints.maxWidth - insets.horizontal,
          );
          final scale = width / 384;
          final textScale = math.max(
            1.0,
            MediaQuery.textScalerOf(context).scale(1),
          );
          final (heroHeight, brandTop, artwork) = switch (page) {
            AuthOptionPage.email => (
              183.0,
              78.0,
              const Rect.fromLTWH(314, 76, 214, 158),
            ),
            AuthOptionPage.wallet => (
              290.0,
              99.0,
              const Rect.fromLTWH(888, 74, 187, 285),
            ),
            AuthOptionPage.social => (
              270.0,
              120.0,
              const Rect.fromLTWH(1394, 74, 231, 261),
            ),
          };
          final extraTop = math.max(0.0, insets.top - 46 * scale);
          final headerHeight =
              (heroHeight + 70 * (textScale - 1)) * scale + extraTop;
          return SingleChildScrollView(
            padding: EdgeInsets.only(left: insets.left, right: insets.right),
            child: Align(
              alignment: Alignment.topCenter,
              child: SizedBox(
                width: width,
                child: Column(
                  children: [
                    SizedBox(
                      height: headerHeight,
                      child: Stack(
                        children: [
                          Positioned(
                            right: 0,
                            bottom: 0,
                            child: SizedBox(
                              width: artwork.width * 384 / 452 * scale,
                              height: artwork.height * 384 / 452 * scale,
                              child: ShaderMask(
                                blendMode: BlendMode.dstIn,
                                shaderCallback: (bounds) =>
                                    (page == AuthOptionPage.wallet
                                            ? const LinearGradient(
                                                begin: Alignment.topCenter,
                                                end: Alignment.bottomCenter,
                                                colors: [
                                                  Colors.white,
                                                  Colors.white,
                                                  Colors.transparent,
                                                ],
                                                stops: [0, .55, .70],
                                              )
                                            : LinearGradient(
                                                colors: const [
                                                  Colors.transparent,
                                                  Colors.transparent,
                                                  Colors.white,
                                                  Colors.white,
                                                ],
                                                stops:
                                                    page ==
                                                        AuthOptionPage.social
                                                    ? [0, .20, .29, 1]
                                                    : [0, 0, .08, 1],
                                              ))
                                        .createShader(bounds),
                                child: ClipRect(
                                  child: Stack(
                                    children: [
                                      Positioned(
                                        left: -artwork.left * 384 / 452 * scale,
                                        top: -artwork.top * 384 / 452 * scale,
                                        width: 1698 * 384 / 452 * scale,
                                        height: 926 * 384 / 452 * scale,
                                        child: Image.asset(
                                          'assets/images/auth_options_reference.png',
                                          fit: BoxFit.fill,
                                          excludeFromSemantics: true,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                          ),
                          if (page != AuthOptionPage.email)
                            Positioned(
                              top: 51 * scale + extraTop,
                              left: 15 * scale,
                              child: SizedBox(
                                width: 36 * scale,
                                height: 36 * scale,
                                child: IconButton(
                                  tooltip: tr('Quay lại', 'Back'),
                                  padding: EdgeInsets.zero,
                                  onPressed: () => context.canPop()
                                      ? context.pop()
                                      : context.go(RouteNames.login),
                                  icon: Icon(
                                    Icons.arrow_back_rounded,
                                    color: Colors.white,
                                    size: 23 * scale,
                                  ),
                                ),
                              ),
                            ),
                          Positioned(
                            top: brandTop * scale + extraTop,
                            left:
                                (page == AuthOptionPage.social ? 23 : 20) *
                                scale,
                            right: 20 * scale,
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                LoginReferenceIcon(
                                  region: const Rect.fromLTWH(128, 201, 74, 91),
                                  width: 34 * scale,
                                  height: 42 * scale,
                                ),
                                SizedBox(width: 15 * scale),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        'Prova',
                                        style: authText(
                                          29,
                                          color: Colors.white,
                                          weight: FontWeight.w700,
                                          height: 1.2,
                                        ),
                                      ),
                                      SizedBox(height: 6 * scale),
                                      Text(
                                        'Freelance Digital Assets\non Blockchain',
                                        style: authText(
                                          12,
                                          color: const Color(0xFFC4CEE0),
                                          height: 1.3,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),
                          if (page == AuthOptionPage.wallet)
                            Positioned(
                              bottom: 16 * scale,
                              left: 20 * scale,
                              right: 20 * scale,
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    tr(
                                      'Đăng nhập bằng Ví',
                                      'Sign in with a wallet',
                                    ),
                                    style: authText(
                                      24,
                                      color: Colors.white,
                                      weight: FontWeight.w700,
                                      height: 1.25,
                                    ),
                                  ),
                                  SizedBox(height: 7 * scale),
                                  Text(
                                    tr(
                                      'Kết nối ví để truy cập tài khoản của bạn',
                                      'Connect a wallet to open your account',
                                    ),
                                    style: authText(
                                      14,
                                      color: const Color(0xFFC4CEE0),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                        ],
                      ),
                    ),
                    ClipRRect(
                      borderRadius: BorderRadius.vertical(
                        top: Radius.circular(28 * scale),
                      ),
                      child: Container(
                        key: const Key('auth-option-panel'),
                        constraints: BoxConstraints(
                          minHeight: math.max(
                            0,
                            constraints.maxHeight - headerHeight,
                          ),
                        ),
                        color: AppColors.tone(
                          const Color(0xFFFAFCFF),
                          const Color(0xFF020617),
                        ),
                        child: Stack(
                          children: [
                            if (page == AuthOptionPage.social)
                              const Positioned.fill(
                                child: IgnorePointer(
                                  child: CustomPaint(
                                    painter: _SocialDecoration(),
                                  ),
                                ),
                              ),
                            Padding(
                              padding: EdgeInsets.fromLTRB(
                                16 * scale,
                                25 * scale,
                                16 * scale,
                                math.max(24 * scale, insets.bottom + 8 * scale),
                              ),
                              child: body(context, scale),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    ),
  );
}

class _SocialDecoration extends CustomPainter {
  const _SocialDecoration();
  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawPath(
      Path()
        ..moveTo(0, size.height)
        ..lineTo(size.width, size.height * .62)
        ..lineTo(size.width, size.height)
        ..close(),
      Paint()
        ..color = AppColors.tone(
          const Color(0xFFF0F6FF),
          const Color(0xFF0A1433),
        ),
    );
    canvas.drawPath(
      Path()
        ..moveTo(size.width * .12, size.height)
        ..lineTo(size.width, size.height * .78)
        ..lineTo(size.width, size.height)
        ..close(),
      Paint()
        ..color = AppColors.tone(
          const Color(0xFFEAF2FF),
          const Color(0xFF10204A),
        ),
    );
  }

  @override
  bool shouldRepaint(covariant _SocialDecoration oldDelegate) => false;
}
