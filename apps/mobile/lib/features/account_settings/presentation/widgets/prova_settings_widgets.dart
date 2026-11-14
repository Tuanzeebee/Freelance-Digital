import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../shared/widgets/app_text.dart';
import '../../../home/presentation/widgets/home_icons.dart';

const provaLanguage = 'Tiếng Việt';
const provaSettingsInk = AppColors.gradientDarkStart;

class ProvaSettingsRow extends StatelessWidget {
  const ProvaSettingsRow({
    super.key,
    required this.icon,
    required this.title,
    this.subtitle,
    this.value,
    this.trailing,
    this.onTap,
    this.minHeight = 62,
    this.chevronColor = AppColors.primary,
    this.showChevron = true,
    this.muted = false,
  });

  final IconData icon;
  final String title;
  final String? subtitle;
  final String? value;
  final Widget? trailing;
  final VoidCallback? onTap;
  final double minHeight;
  final Color chevronColor;
  final bool showChevron;
  final bool muted;

  @override
  Widget build(BuildContext context) {
    final valueLabel = value;
    final subtitleLabel = subtitle;
    final stackValue = MediaQuery.textScalerOf(context).scale(1) > 1.25;
    return InkWell(
      onTap: onTap,
      borderRadius: AppRadius.cardSM,
      child: ConstrainedBox(
        constraints: BoxConstraints(minHeight: minHeight),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 7),
          child: Row(
            children: [
              DecoratedBox(
                decoration: BoxDecoration(
                  color: muted
                      ? AppColors.borderSoft
                      : AppColors.primary.withValues(alpha: 0.065),
                  borderRadius: AppRadius.cardSM,
                ),
                child: SizedBox.square(
                  dimension: 36,
                  child: Center(
                    child: Icon(
                      icon,
                      size: 19,
                      color: muted
                          ? AppColors.textSecondary
                          : AppColors.primary,
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 11),
              Expanded(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    AppText(
                      title,
                      color: provaSettingsInk,
                      weight: FontWeight.w600,
                    ),
                    if (subtitleLabel != null) ...[
                      const SizedBox(height: 3),
                      AppText.bodySM(
                        subtitleLabel,
                        color: AppColors.textSecondary,
                      ),
                    ],
                    if (stackValue && valueLabel != null)
                      AppText.labelSM(valueLabel, color: AppColors.primary),
                  ],
                ),
              ),
              if (!stackValue && valueLabel != null) ...[
                const SizedBox(width: 6),
                AppText.labelSM(valueLabel, color: AppColors.primary),
              ],
              if (trailing != null)
                trailing!
              else if (showChevron) ...[
                const SizedBox(width: 8),
                Icon(HomeIcons.chevronRight, color: chevronColor, size: 19),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

Future<T?> showProvaSettingsSheet<T>(
  BuildContext context, {
  required String title,
  required WidgetBuilder content,
}) => showModalBottomSheet<T>(
  context: context,
  useSafeArea: true,
  showDragHandle: true,
  isScrollControlled: true,
  backgroundColor: AppColors.surface,
  builder: (sheetContext) => SafeArea(
    top: false,
    child: SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.screenH,
        0,
        AppSpacing.screenH,
        AppSpacing.lg,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AppText.headingLG(title, color: provaSettingsInk),
          const SizedBox(height: 12),
          content(sheetContext),
        ],
      ),
    ),
  ),
);

Future<void> showProvaLanguage(BuildContext context) =>
    showProvaSettingsSheet<void>(
      context,
      title: 'Ngôn ngữ',
      content: (_) => const ListTile(
        title: AppText(provaLanguage),
        trailing: Icon(HomeIcons.circleCheck, color: AppColors.primary),
        subtitle: AppText.bodySM('Ngôn ngữ hiện được hỗ trợ trên Prova.'),
      ),
    );
