import 'package:flutter/material.dart';

import '../../core/config/theme/app_gradients.dart';
import '../../core/config/theme/app_radius.dart';
import '../../core/config/theme/app_shadows.dart';
import '../../core/config/theme/app_typography.dart';

/// Pill-shaped gradient button used for the primary CTA on every screen
/// ("Bắt đầu ngay", "Tiếp tục với Smart Contract", "Khám phá ngay", …).
class PrimaryButton extends StatelessWidget {
  const PrimaryButton({
    super.key,
    required this.label,
    this.onPressed,
    this.height = 52,
    this.trailingIcon,
    this.fullWidth = true,
    this.fontSize = 16,
    this.borderRadius,
    this.wrapLabel = false,
    this.gradient = AppGradients.primary,
  });

  final String label;
  final VoidCallback? onPressed;
  final double height;
  final IconData? trailingIcon;
  final bool fullWidth;
  final double fontSize;
  final BorderRadius? borderRadius;
  final bool wrapLabel;
  final Gradient gradient;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onPressed,
        borderRadius: borderRadius ?? AppRadius.button,
        child: Ink(
          height: height,
          width: fullWidth ? double.infinity : null,
          decoration: BoxDecoration(
            gradient: gradient,
            borderRadius: borderRadius ?? AppRadius.button,
            boxShadow: AppShadows.button,
          ),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Flexible(
                  child: Text(
                    label,
                    style:
                        AppTypography.sized(
                          fontSize,
                          base: AppTypography.labelLG,
                        ).copyWith(
                          color: Colors.white,
                          fontWeight: FontWeight.w700,
                        ),
                    textAlign: TextAlign.center,
                    overflow: wrapLabel ? null : TextOverflow.ellipsis,
                  ),
                ),
                if (trailingIcon != null) ...<Widget>[
                  const SizedBox(width: 10),
                  Icon(trailingIcon, color: Colors.white, size: 18),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
