import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../shared/widgets/store_purchase_notice.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/prova_logo.dart';
import 'widgets/onboarding_icon_tile.dart';
import 'widgets/pagination_dots.dart';
import '../../../core/config/app_prefs.dart';

/// Welcome layout measured from the 359 × 817 reference, without device chrome.
class OnboardingScreen extends StatelessWidget {
  const OnboardingScreen({super.key});

  @override
  Widget build(BuildContext context) {
    // Warm the step icons while the user reads the welcome screen.
    precacheOnboardingImages(context);
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light.copyWith(
        statusBarColor: Colors.transparent,
        systemNavigationBarColor: const Color(0xFF001027),
      ),
      child: Scaffold(
        backgroundColor: const Color(0xFF001027),
        body: GestureDetector(
          onHorizontalDragEnd: (details) {
            if ((details.primaryVelocity ?? 0) < -250) {
              context.push(RouteNames.onboardingRole);
            }
          },
          child: LayoutBuilder(
            builder: (BuildContext context, BoxConstraints constraints) {
              final EdgeInsets insets = MediaQuery.paddingOf(context);
              final double width = math.min(
                430,
                constraints.maxWidth - insets.horizontal,
              );
              final double scale = width / 359;
              final double height = constraints.maxHeight - insets.vertical;
              final double buttonHeight = math.max(48, 52 * scale);
              final double bottomPadding = 5 * scale;
              // Reserve the logo and CTA before fitting the copy on short screens.
              final double copyHeight = math.max(
                0,
                height - 71 * scale - buttonHeight - 26 * scale - bottomPadding,
              );

              return Stack(
                fit: StackFit.expand,
                children: <Widget>[
                  // Fit by width to retain the artwork's panel proportions.
                  Positioned(
                    top: -28 * scale,
                    left: 0,
                    right: 0,
                    child: ShaderMask(
                      blendMode: BlendMode.dstIn,
                      shaderCallback: (Rect bounds) => const LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: <Color>[
                          Colors.white,
                          Colors.white,
                          Colors.transparent,
                        ],
                        stops: <double>[0, 0.8, 1],
                      ).createShader(bounds),
                      child: Image.asset(
                        'assets/images/backgroundwelcome.png',
                        fit: BoxFit.fitWidth,
                        excludeFromSemantics: true,
                      ),
                    ),
                  ),
                  SafeArea(
                    child: Align(
                      alignment: Alignment.bottomCenter,
                      child: SizedBox(
                        width: width,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: <Widget>[
                            Expanded(
                              child: LayoutBuilder(
                                builder: (context, heroConstraints) => Stack(
                                  children: <Widget>[
                                    Positioned(
                                      top: (82 * scale - insets.top).clamp(
                                        0,
                                        math.max(
                                          0,
                                          heroConstraints.maxHeight -
                                              55 * scale,
                                        ),
                                      ),
                                      left: 24 * scale,
                                      child: SizedBox(
                                        height: 55 * scale,
                                        width: 160 * scale,
                                        child: FittedBox(
                                          fit: BoxFit.scaleDown,
                                          alignment: Alignment.centerLeft,
                                          child: Row(
                                            mainAxisSize: MainAxisSize.min,
                                            children: <Widget>[
                                              ProvaHeroIcon(size: 55 * scale),
                                              SizedBox(width: 3 * scale),
                                              Text(
                                                'Prova',
                                                style: AppTypography
                                                    .displayLarge
                                                    .copyWith(
                                                      color: Colors.white,
                                                      fontSize: 34 * scale,
                                                      fontWeight:
                                                          FontWeight.w700,
                                                      letterSpacing:
                                                          -1.5 * scale,
                                                    ),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                            ConstrainedBox(
                              constraints: BoxConstraints(
                                maxHeight: copyHeight,
                              ),
                              child: FittedBox(
                                fit: BoxFit.scaleDown,
                                alignment: Alignment.bottomCenter,
                                child: SizedBox(
                                  width: width,
                                  child: Column(
                                    mainAxisSize: MainAxisSize.min,
                                    children: <Widget>[
                                      Padding(
                                        padding: EdgeInsets.symmetric(
                                          horizontal: 24 * scale,
                                        ),
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: <Widget>[
                                            Text.rich(
                                              TextSpan(
                                                children: <TextSpan>[
                                                  TextSpan(
                                                    text: tr(
                                                      'Nơi tài sản số\n',
                                                      'Where digital assets\n',
                                                    ),
                                                    style: const TextStyle(
                                                      color: Colors.white,
                                                    ),
                                                  ),
                                                  TextSpan(
                                                    text: tr(
                                                      'của bạn có giá trị\n',
                                                      'hold their\n',
                                                    ),
                                                    style: const TextStyle(
                                                      color: Color(0xFF8CCBFF),
                                                    ),
                                                  ),
                                                  TextSpan(
                                                    text: tr(
                                                      'thật sự',
                                                      'real value',
                                                    ),
                                                    style: const TextStyle(
                                                      color: Color(0xFF70B9FF),
                                                    ),
                                                  ),
                                                ],
                                              ),
                                              style:
                                                  AppTypography.sized(
                                                    32,
                                                    base: AppTypography.bodyLG,
                                                  ).copyWith(
                                                    fontWeight: FontWeight.w700,
                                                    height: 1.22,
                                                  ),
                                            ),
                                            SizedBox(height: 10 * scale),
                                            Text(
                                              '${storeBuildOf(context) ? tr('Trao đổi', 'Trade') : tr('Mua bán, trao đổi', 'Buy, sell, trade')} ${tr('và phát triển tài sản số\ncho cộng đồng freelancer Việt Nam.', 'and grow digital assets\nfor the freelance community of Vietnam.')}',
                                              style:
                                                  AppTypography.sized(
                                                    15,
                                                    base: AppTypography.bodyLG,
                                                  ).copyWith(
                                                    color: const Color(
                                                      0xFFBECADF,
                                                    ),
                                                    height: 1.6,
                                                  ),
                                            ),
                                          ],
                                        ),
                                      ),
                                      SizedBox(height: 28 * scale),
                                      PaginationDots(
                                        count: 4,
                                        activeIndex: 0,
                                        scale: scale,
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                            SizedBox(height: 26 * scale),
                            Padding(
                              padding: EdgeInsets.symmetric(
                                horizontal: 20 * scale,
                              ),
                              child: SizedBox(
                                height: buttonHeight,
                                child: FilledButton(
                                  onPressed: () =>
                                      context.push(RouteNames.onboardingRole),
                                  style: FilledButton.styleFrom(
                                    backgroundColor: const Color(0xFF0C68FF),
                                    foregroundColor: Colors.white,
                                    padding: EdgeInsets.symmetric(
                                      horizontal: 16 * scale,
                                    ),
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(
                                        16 * scale,
                                      ),
                                    ),
                                    textStyle: AppTypography.sized(
                                      15,
                                      base: AppTypography.labelLG,
                                    ).copyWith(fontWeight: FontWeight.w600),
                                  ),
                                  child: FittedBox(
                                    fit: BoxFit.scaleDown,
                                    child: Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: <Widget>[
                                        Text(tr('Bắt đầu', 'Get started')),
                                        SizedBox(width: 10 * scale),
                                        Icon(
                                          Icons.arrow_forward_rounded,
                                          size: 20 * scale,
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ),
                            ),
                            SizedBox(height: bottomPadding),
                          ],
                        ),
                      ),
                    ),
                  ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }
}
