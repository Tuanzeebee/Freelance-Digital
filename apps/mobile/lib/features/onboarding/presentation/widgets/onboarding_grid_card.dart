import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_typography.dart';
import 'onboarding_choice_surface.dart';
import 'onboarding_icon_tile.dart';

class OnboardingGridCard extends StatelessWidget {
  const OnboardingGridCard({
    super.key,
    required this.label,
    required this.icon,
    required this.selected,
    required this.onTap,
    this.horizontal = true,
    this.multiple = false,
    this.minHeight = 88,
    this.scale = 1,
  });

  final String label;
  final Widget icon;
  final bool horizontal;
  final bool multiple;
  final bool selected;
  final VoidCallback onTap;
  final double minHeight;
  final double scale;

  @override
  Widget build(BuildContext context) {
    final color = OnboardingIconTile.foreground(selected);
    final tile = OnboardingIconTile(
      size: (horizontal ? 44 : 50) * scale,
      selected: selected,
      child: icon,
    );
    final text = Text(label,
        style: AppTypography.sized(horizontal ? 14 : 17,
                base: AppTypography.labelLG)
            .copyWith(height: 1.18, fontWeight: FontWeight.w800));
    final chevron =
        Icon(Icons.chevron_right_rounded, size: 16 * scale, color: color);
    return OnboardingChoiceSurface(
      selected: selected,
      multiple: multiple,
      onTap: onTap,
      child: ConstrainedBox(
        constraints: BoxConstraints(minHeight: minHeight * scale),
        child: Padding(
          padding: EdgeInsets.symmetric(
            horizontal: (horizontal ? 9 : 12) * scale,
            vertical: 10 * scale,
          ),
          child: horizontal
              ? Row(children: [
                  tile,
                  SizedBox(width: 7 * scale),
                  Expanded(child: text),
                  chevron,
                ])
              : Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    tile,
                    SizedBox(height: 7 * scale),
                    Row(children: [
                      Expanded(child: text),
                      chevron,
                    ]),
                  ],
                ),
        ),
      ),
    );
  }
}
