import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/config/theme/ref_tokens.dart';
import '../../../../shared/widgets/prova_logo.dart';

class HomeAppBar extends StatelessWidget {
  const HomeAppBar({
    super.key,
    this.scale = 1,
    required this.hasUnreadNotifications,
    required this.onOpenNotifications,
    this.onBack,
    this.onOpenProfile,
  });

  final double scale;
  final bool hasUnreadNotifications;
  final VoidCallback onOpenNotifications;
  final VoidCallback? onBack;
  final VoidCallback? onOpenProfile;

  @override
  Widget build(BuildContext context) {
    final wordmark = Row(mainAxisSize: MainAxisSize.min, children: [
      ProvaLogoMark(size: 36 * scale),
      SizedBox(width: 5 * scale),
      Flexible(
        child: Text('Prova',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: AppTypography.sized(26, base: AppTypography.displayLarge)
                .copyWith(color: RefTokens.ink)),
      ),
    ]);
    final avatar = Container(
      width: 36 * scale,
      height: 36 * scale,
      decoration:
          const BoxDecoration(color: Color(0xFFECEFF6), shape: BoxShape.circle),
      child: Icon(Icons.person_rounded,
          color: const Color(0xFF94A1B9), size: 32 * scale),
    );
    return SizedBox(
      height: math.max(
        48.0,
        38 * scale * MediaQuery.textScalerOf(context).scale(1).clamp(1, 3),
      ),
      child: Row(children: <Widget>[
        Expanded(
          child: Align(
            alignment: Alignment.centerLeft,
            child: onBack == null
                ? wordmark
                : Tooltip(
                    message: 'Quay lại',
                    child: InkWell(
                      borderRadius: BorderRadius.circular(12),
                      onTap: onBack,
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(minHeight: 44),
                        child: wordmark,
                      ),
                    ),
                  ),
          ),
        ),
        NotificationBell(
          hasUnread: hasUnreadNotifications,
          onTap: onOpenNotifications,
        ),
        const SizedBox(width: AppSpacing.sm),
        if (onOpenProfile == null)
          avatar
        else
          IconButton(
            onPressed: onOpenProfile,
            tooltip: 'Tài khoản',
            padding: EdgeInsets.zero,
            icon: avatar,
          ),
      ]),
    );
  }
}
