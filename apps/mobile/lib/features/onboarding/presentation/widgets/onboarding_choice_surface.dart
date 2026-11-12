import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';

class OnboardingChoiceSurface extends StatelessWidget {
  const OnboardingChoiceSurface({
    super.key,
    required this.selected,
    required this.onTap,
    required this.child,
    this.multiple = false,
  });

  final bool selected;
  final bool multiple;
  final VoidCallback onTap;
  final Widget child;

  static const _duration = Duration(milliseconds: 180);

  @override
  Widget build(BuildContext context) => Semantics(
        selected: multiple ? null : selected,
        checked: multiple ? selected : null,
        inMutuallyExclusiveGroup: !multiple,
        child: AnimatedContainer(
          duration: _duration,
          curve: Curves.easeOut,
          decoration: ShapeDecoration(
            color: selected
                ? Color.alphaBlend(AppColors.primary.withValues(alpha: 0.075),
                    AppColors.surface)
                : AppColors.surface.withValues(alpha: 0.63),
            shape: RoundedRectangleBorder(
              borderRadius: AppRadius.cardMD,
              side: BorderSide(
                color: selected
                    ? AppColors.primary
                    : Color.alphaBlend(
                        AppColors.primary.withValues(alpha: 0.08),
                        AppColors.border),
                width: selected ? 1.4 : 1,
              ),
            ),
          ),
          child: Material(
            type: MaterialType.transparency,
            shape: RoundedRectangleBorder(borderRadius: AppRadius.cardMD),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: onTap,
              child: Stack(fit: StackFit.passthrough, children: [
                child,
                PositionedDirectional(
                  top: 8,
                  end: 10,
                  child: ExcludeSemantics(
                    child: AnimatedSwitcher(
                      duration: _duration,
                      switchInCurve: Curves.easeOutBack,
                      transitionBuilder: (child, animation) =>
                          ScaleTransition(scale: animation, child: child),
                      child: selected
                          ? const DecoratedBox(
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: AppColors.primary,
                              ),
                              child: SizedBox.square(
                                dimension: 20,
                                child: Icon(Icons.check_rounded,
                                    color: Colors.white, size: 14),
                              ),
                            )
                          : const SizedBox.shrink(),
                    ),
                  ),
                ),
              ]),
            ),
          ),
        ),
      );
}
