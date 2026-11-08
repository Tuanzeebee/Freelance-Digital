import 'dart:math' as math;

import 'package:flutter/material.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../shared/widgets/prova_logo.dart';

class HomeAppBar extends StatelessWidget {
  const HomeAppBar({
    super.key,
    this.scale = 1,
    required this.hasUnreadNotifications,
    required this.onOpenNotifications,
  });

  final double scale;
  final bool hasUnreadNotifications;
  final VoidCallback onOpenNotifications;

  @override
  Widget build(BuildContext context) => SizedBox(
        height: math.max(
          48.0,
          38 * scale * MediaQuery.textScalerOf(context).scale(1).clamp(1, 3),
        ),
        child: Row(children: <Widget>[
          ProvaLogoMark(size: 36 * scale),
          SizedBox(width: 5 * scale),
          Expanded(
              child: Text('Prova',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTypography.displayLarge.copyWith(
                    color: const Color(0xFF071330),
                    fontSize: 26 * scale,
                    letterSpacing: -1 * scale,
                  ))),
          NotificationBell(
            hasUnread: hasUnreadNotifications,
            onTap: onOpenNotifications,
          ),
          const SizedBox(width: AppSpacing.sm),
          Container(
            width: 36 * scale,
            height: 36 * scale,
            decoration: const BoxDecoration(
                color: Color(0xFFECEFF6), shape: BoxShape.circle),
            child: Icon(Icons.person_rounded,
                color: const Color(0xFF94A1B9), size: 32 * scale),
          ),
        ]),
      );
}
