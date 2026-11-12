import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/router/route_names.dart';
import '../../data/inbox_preview.dart';

abstract final class InboxUi {
  static Color tint(double opacity) => Color.alphaBlend(
        AppColors.primary.withValues(alpha: opacity),
        AppColors.surfaceSecondary,
      );

  static const actionGradient = LinearGradient(
    colors: [AppColors.brandCobalt, AppColors.brandCobaltDeep],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );

  static final background = LinearGradient(
    colors: [tint(0.025), AppColors.surface, tint(0.025)],
    begin: Alignment.topRight,
    end: Alignment.bottomLeft,
  );

  static InputBorder get fieldBorder => OutlineInputBorder(
        borderRadius: AppRadius.button,
        borderSide: BorderSide.none,
      );
}

class InboxFilters extends StatelessWidget {
  const InboxFilters({
    super.key,
    required this.unreadOnly,
    required this.onChanged,
  });

  final bool unreadOnly;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) => Wrap(
        spacing: AppSpacing.md,
        runSpacing: AppSpacing.xs,
        children: [
          for (final (label, value) in [('Tất cả', false), ('Chưa đọc', true)])
            Semantics(
              selected: value == unreadOnly,
              child: TextButton(
                onPressed: () => onChanged(value),
                style: TextButton.styleFrom(
                  backgroundColor: value == unreadOnly
                      ? AppColors.primary
                      : InboxUi.tint(0.045),
                  foregroundColor: value == unreadOnly
                      ? AppColors.textOnDark
                      : AppColors.textPrimary,
                  minimumSize: const Size(0, 44),
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppSpacing.xl,
                    vertical: AppSpacing.sm,
                  ),
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  textStyle: AppTypography.labelLG,
                ),
                child: Text(label),
              ),
            ),
        ],
      );
}

class InboxBackButton extends StatelessWidget {
  const InboxBackButton({super.key});

  @override
  Widget build(BuildContext context) => IconButton(
        tooltip: 'Quay lại',
        onPressed: () =>
            context.canPop() ? context.pop() : context.go(RouteNames.home),
        icon: const Icon(Icons.arrow_back_rounded),
      );
}

class InboxAvatar extends StatelessWidget {
  const InboxAvatar({
    super.key,
    required this.conversation,
    required this.size,
    this.showStatus = false,
  });

  final PreviewConversation conversation;
  final double size;
  final bool showStatus;

  @override
  Widget build(BuildContext context) {
    final (light, dark) = switch (conversation.id) {
      'minh-tran' => (AppColors.brandCobaltCyan, AppColors.sky),
      'linhdao' => (AppColors.brandCobaltVibrant, AppColors.aiAccent),
      'linh-nguyen' => (
          AppColors.brandCobaltVibrant,
          AppColors.brandCobaltDeep
        ),
      _ => (AppColors.info, AppColors.brandCobalt),
    };
    return ExcludeSemantics(
      child: SizedBox.square(
        dimension: size,
        child: Stack(
          children: [
            Positioned.fill(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: LinearGradient(
                    colors: [
                      Color.lerp(light, AppColors.surface, 0.36)!,
                      dark,
                    ],
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  ),
                ),
                child: Padding(
                  padding: EdgeInsets.all(size * 0.22),
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(
                      conversation.initials,
                      style: AppTypography.sized(
                        size * 0.42,
                        base: AppTypography.labelLG,
                      ).copyWith(color: AppColors.textOnDark),
                    ),
                  ),
                ),
              ),
            ),
            if (showStatus && conversation.isOnline)
              PositionedDirectional(
                end: 0,
                bottom: 0,
                child: Container(
                  width: 14,
                  height: 14,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: AppColors.success,
                    border: Border.all(color: AppColors.surface, width: 1.5),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
