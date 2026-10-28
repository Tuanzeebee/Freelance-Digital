import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_typography.dart';
import 'onboarding_choice_surface.dart';

class OnboardingGridCard extends StatelessWidget {
  const OnboardingGridCard(
      {super.key,
      required this.label,
      required this.icon,
      this.horizontal = false,
      required this.selected,
      required this.onTap,
      this.scale = 1});

  final String label;
  final Widget icon;
  final bool horizontal;
  final bool selected;
  final VoidCallback onTap;
  final double scale;

  @override
  Widget build(BuildContext context) {
    return OnboardingChoiceSurface(
      selected: selected,
      onTap: onTap,
      child: ConstrainedBox(
        constraints: BoxConstraints(minHeight: (horizontal ? 68 : 87) * scale),
        child: Padding(
          padding: EdgeInsets.symmetric(
              horizontal: 23 * scale, vertical: 12 * scale),
          child: Stack(children: [
            Padding(
              padding: EdgeInsets.only(right: horizontal ? 19 * scale : 0),
              child: horizontal
                  ? Row(children: [
                      icon,
                      SizedBox(width: 14 * scale),
                      Expanded(child: _label()),
                    ])
                  : Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                          icon,
                          SizedBox(height: 5 * scale),
                          _label(),
                        ]),
            ),
            Positioned(
              top: 0,
              bottom: 0,
              right: 0,
              child: ExcludeSemantics(
                  child: Icon(Icons.chevron_right_rounded,
                      size: 22 * scale,
                      color: selected
                          ? AppColors.primary
                          : AppColors.textSecondary)),
            ),
          ]),
        ),
      ),
    );
  }

  Widget _label() => Padding(
      padding: EdgeInsets.only(right: horizontal ? 0 : 18 * scale),
      child: Text(label,
          style: AppTypography.bodyLG.copyWith(
            fontSize: 13.5 * scale,
            height: 1.25,
            letterSpacing: -0.4,
            color: AppColors.textPrimary,
          )));
}
