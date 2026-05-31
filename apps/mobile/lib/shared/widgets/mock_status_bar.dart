import 'package:flutter/material.dart';

import '../../core/config/theme/app_typography.dart';
import '../../core/utils/design_scale.dart';

class MockStatusBar extends StatelessWidget {
  const MockStatusBar({super.key, required this.light});

  final bool light;

  @override
  Widget build(BuildContext context) {
    final Color color = light ? Colors.white : Colors.black;
    return Positioned(
      left: 0,
      top: 0,
      width: MediaQuery.sizeOf(context).width,
      height: context.sy(44),
      child: IgnorePointer(
        child: Stack(
          children: <Widget>[
            Positioned(
              left: context.sx(45),
              top: context.sy(18),
              child: Text(
                '9:41',
                style: AppTypography.labelLG.copyWith(
                  color: color,
                  fontSize: context.ss(14),
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.1,
                ),
              ),
            ),
            Positioned(
              right: context.sx(61),
              top: context.sy(20),
              child: Icon(Icons.signal_cellular_alt_rounded,
                  size: context.ss(18), color: color),
            ),
            Positioned(
              right: context.sx(38),
              top: context.sy(20),
              child: Icon(Icons.wifi_rounded,
                  size: context.ss(18), color: color),
            ),
            Positioned(
              right: context.sx(15),
              top: context.sy(20),
              child: Icon(Icons.battery_full_rounded,
                  size: context.ss(20), color: color),
            ),
          ],
        ),
      ),
    );
  }
}
