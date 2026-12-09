import 'package:flutter/material.dart';

import '../../core/config/theme/app_colors.dart';
import '../../core/config/theme/app_radius.dart';
import '../../core/config/theme/app_typography.dart';

/// Pill-shaped outlined button ("Lưu dự án", "Đăng nhập", "Xem trên Explorer").
class SecondaryButton extends StatelessWidget {
  const SecondaryButton({
    super.key,
    required this.label,
    this.onPressed,
    this.height = 52,
    this.trailingIcon,
    this.borderColor,
    this.labelColor,
    this.fontSize = 16,
    this.fullWidth = true,
  });

  final String label;
  final VoidCallback? onPressed;
  final double height;
  final IconData? trailingIcon;
  final Color? borderColor; // null: AppColors.border, follows light/dark
  final Color? labelColor; // null: AppColors.textPrimary, follows light/dark
  final double fontSize;
  final bool fullWidth;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onPressed,
        borderRadius: AppRadius.button,
        child: Ink(
          height: height,
          width: fullWidth ? double.infinity : null,
          decoration: BoxDecoration(
            color: AppColors.surface,
            borderRadius: AppRadius.button,
            border: Border.all(
              color: (borderColor ?? AppColors.border),
              width: 1.5,
            ),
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
                          color: (labelColor ?? AppColors.textPrimary),
                          fontWeight: FontWeight.w700,
                        ),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                if (trailingIcon != null) ...<Widget>[
                  const SizedBox(width: 8),
                  Icon(
                    trailingIcon,
                    color: (labelColor ?? AppColors.textPrimary),
                    size: 18,
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
