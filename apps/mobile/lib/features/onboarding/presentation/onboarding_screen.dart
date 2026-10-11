import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/prova_logo.dart';
import 'widgets/pagination_dots.dart';

/// Welcome layout measured from the 359 × 817 reference, without device chrome.
class OnboardingScreen extends StatelessWidget {
  const OnboardingScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light.copyWith(
        statusBarColor: Colors.transparent,
        systemNavigationBarColor: const Color(0xFF001027),
      ),
      child: Scaffold(
        backgroundColor: const Color(0xFF001027),
        body: LayoutBuilder(
          builder: (BuildContext context, BoxConstraints constraints) {
            final double scale = constraints.maxWidth / 359;
            final double extraHeight =
                math.max(0, constraints.maxHeight - 817 * scale);
            final double bottomPadding = math.max(
              5 * scale,
              MediaQuery.paddingOf(context).bottom,
            );

            return SingleChildScrollView(
              child: Stack(
                children: <Widget>[
                  // Fit by width to retain the artwork's panel proportions.
                  Positioned(
                    top: -28 * scale + extraHeight / 2,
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
                          Colors.transparent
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
                  Positioned(
                    top: 82 * scale,
                    left: 37 * scale,
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        ProvaHeroIcon(size: 55 * scale),
                        SizedBox(width: 3 * scale),
                        Text(
                          'Prova',
                          style: AppTypography.displayLarge.copyWith(
                            color: Colors.white,
                            fontSize: 34 * scale,
                            fontWeight: FontWeight.w700,
                            letterSpacing: -1.5 * scale,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: <Widget>[
                      SizedBox(height: 521 * scale + extraHeight),
                      Padding(
                        padding: EdgeInsets.only(
                          left: 37 * scale,
                          right: 22 * scale,
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: <Widget>[
                            Text.rich(
                              const TextSpan(
                                children: <TextSpan>[
                                  TextSpan(
                                    text: 'Nơi tài sản số\n',
                                    style: TextStyle(color: Colors.white),
                                  ),
                                  TextSpan(
                                    text: 'của bạn có giá trị\n',
                                    style: TextStyle(color: Color(0xFF8CCBFF)),
                                  ),
                                  TextSpan(
                                    text: 'thật sự',
                                    style: TextStyle(color: Color(0xFF70B9FF)),
                                  ),
                                ],
                              ),
                              style: AppTypography.bodyLG.copyWith(
                                fontSize: 32 * scale,
                                fontWeight: FontWeight.w700,
                                height: 1.22,
                                letterSpacing: 0,
                              ),
                            ),
                            SizedBox(height: 10 * scale),
                            Text(
                              'Mua bán, trao đổi và phát triển tài sản số\n'
                              'an toàn cho cộng đồng freelancer Việt Nam.',
                              style: AppTypography.bodyLG.copyWith(
                                color: const Color(0xFFBECADF),
                                fontSize: 15 * scale,
                                height: 1.6,
                                letterSpacing: -0.3 * scale,
                              ),
                            ),
                          ],
                        ),
                      ),
                      SizedBox(height: 28 * scale),
                      Padding(
                        padding: EdgeInsets.only(left: 11 * scale),
                        child: PaginationDots(
                            count: 4, activeIndex: 0, scale: scale),
                      ),
                      SizedBox(height: 26 * scale),
                      Padding(
                        padding: EdgeInsets.only(
                          left: 26 * scale,
                          right: 14 * scale,
                        ),
                        child: FilledButton(
                          onPressed: () => context.go(RouteNames.home),
                          style: FilledButton.styleFrom(
                            backgroundColor: const Color(0xFF0C68FF),
                            foregroundColor: Colors.white,
                            minimumSize: Size.fromHeight(52 * scale),
                            padding: EdgeInsets.symmetric(vertical: 14 * scale),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(16 * scale),
                            ),
                            textStyle: AppTypography.labelLG.copyWith(
                              fontSize: 15 * scale,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: <Widget>[
                              const Text('Bắt đầu'),
                              SizedBox(width: 10 * scale),
                              Icon(Icons.arrow_forward_rounded,
                                  size: 20 * scale),
                            ],
                          ),
                        ),
                      ),
                      SizedBox(height: bottomPadding),
                    ],
                  ),
                ],
              ),
            );
          },
        ),
      ),
    );
  }
}
