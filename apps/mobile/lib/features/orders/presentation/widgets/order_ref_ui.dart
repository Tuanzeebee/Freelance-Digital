import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/config/theme/ref_tokens.dart';
import '../../../../shared/widgets/app_text.dart';
import '../../../../shared/widgets/prova_logo.dart';
import '../../data/orders_preview.dart';
import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/app_prefs.dart';

/// White card with the template card border holding label/value rows.
class RefInfoCard extends StatelessWidget {
  const RefInfoCard({super.key, required this.scale, required this.rows});
  final double scale;
  final List<RefInfoRow> rows;

  @override
  Widget build(BuildContext context) => Container(
    decoration: BoxDecoration(
      color: AppColors.surface,
      border: Border.all(color: RefTokens.cardBorder),
      borderRadius: BorderRadius.circular(11 * scale),
    ),
    child: Column(
      children: [
        for (final (i, row) in rows.indexed) ...[
          if (i > 0)
            Divider(height: 1, thickness: 1, color: RefTokens.statDivider),
          row,
        ],
      ],
    ),
  );
}

/// `label ...... value [copy]`; value in the template's name style.
class RefInfoRow extends StatelessWidget {
  const RefInfoRow(
    this.label,
    this.value, {
    super.key,
    required this.scale,
    this.copy,
    this.mono = false,
  });
  final String label;
  final String value;
  final double scale;

  /// Clipboard text; null hides the copy button.
  final String? copy;
  final bool mono;

  @override
  Widget build(BuildContext context) {
    final s = scale;
    final valueStyle = mono
        ? RefTokens.text(
            13,
            weight: FontWeight.w600,
          ).copyWith(fontFamily: 'JetBrainsMono')
        : RefTokens.text(14, weight: FontWeight.w600);
    return ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 44),
      child: Padding(
        padding: EdgeInsets.only(
          left: 13 * s,
          right: copy == null ? 13 * s : 0,
        ),
        child: Row(
          children: [
            Expanded(
              flex: 2,
              child: Text(
                label,
                style: RefTokens.text(12, color: RefTokens.muted),
              ),
            ),
            SizedBox(width: 8 * s),
            Expanded(
              flex: 3,
              child: Padding(
                padding: EdgeInsets.symmetric(vertical: 10 * s),
                child: Text(value, textAlign: TextAlign.end, style: valueStyle),
              ),
            ),
            if (copy != null)
              OrderCopyButton(label: label, value: copy!, iconSize: 17 * s),
          ],
        ),
      ),
    );
  }
}

class OrderCopyButton extends StatelessWidget {
  const OrderCopyButton({
    super.key,
    required this.label,
    required this.value,
    this.iconSize = 20,
    this.backgroundColor,
  });

  final String label;
  final String value;
  final double iconSize;
  final Color? backgroundColor;

  @override
  Widget build(BuildContext context) {
    final field = label.toLowerCase();
    return IconButton(
      tooltip: tr('Sao chép $field', 'Copy $field'),
      icon: Icon(Icons.content_copy_rounded, size: iconSize),
      style: IconButton.styleFrom(
        minimumSize: const Size.square(44),
        padding: EdgeInsets.zero,
        foregroundColor: RefTokens.blue,
        backgroundColor: backgroundColor,
      ),
      onPressed: () async {
        await Clipboard.setData(ClipboardData(text: value));
        if (!context.mounted) return;
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(
            SnackBar(content: Text(tr('Đã sao chép $field', 'Copied $field'))),
          );
      },
    );
  }
}

/// Small text action, as the template's "Xem thêm" link (12 / w600).
class RefTextAction extends StatelessWidget {
  const RefTextAction({
    super.key,
    required this.label,
    required this.onPressed,
    this.color = RefTokens.blue,
    this.icon,
    required this.scale,
  });
  final String label;
  final VoidCallback onPressed;
  final Color color;
  final IconData? icon;
  final double scale;

  @override
  Widget build(BuildContext context) => TextButton(
    onPressed: onPressed,
    style: TextButton.styleFrom(
      foregroundColor: color,
      minimumSize: const Size(0, 44),
      textStyle: RefTokens.text(12, weight: FontWeight.w600),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (icon != null) ...[
          Icon(icon, size: 16 * scale),
          SizedBox(width: 4 * scale),
        ],
        Flexible(child: Text(label, textAlign: TextAlign.center)),
      ],
    ),
  );
}

class OrderPageHeader extends StatelessWidget {
  const OrderPageHeader({
    super.key,
    required this.title,
    required this.scale,
    required this.fallback,
    this.titleStyle,
    this.trailing,
  });
  final String title;
  final double scale;
  final String fallback;
  final TextStyle? titleStyle;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Row(
        children: [
          IconButton(
            tooltip: tr('Quay lại', 'Back'),
            onPressed: () =>
                context.canPop() ? context.pop() : context.go(fallback),
            style: IconButton.styleFrom(
              backgroundColor: RefTokens.panelBg,
              foregroundColor: RefTokens.ink,
              minimumSize: const Size.square(44),
              shape: RoundedRectangleBorder(borderRadius: AppRadius.cardSM),
            ),
            icon: const Icon(Icons.chevron_left_rounded, size: 26),
          ),
          SizedBox(width: 24 * scale),
          ProvaWordmark(
            markSize: 32 * scale,
            textStyle: AppTypography.headingXL,
          ),
          if (trailing != null) ...[const Spacer(), trailing!],
        ],
      ),
      SizedBox(height: 8 * scale),
      Semantics(
        header: true,
        child: AppText(
          title,
          style: (titleStyle ?? AppTypography.displayLarge).copyWith(
            height: 1.05,
          ),
          color: RefTokens.ink,
        ),
      ),
    ],
  );
}

class OrderStatusChip extends StatelessWidget {
  const OrderStatusChip(
    this.status, {
    super.key,
    this.label,
    this.icon,
    this.foregroundColor,
  });
  final OrderStatus status;
  final IconData? icon;
  final Color? foregroundColor;

  /// Overrides the status name (e.g. "Chờ chuyển khoản" on checkout).
  final String? label;

  @override
  Widget build(BuildContext context) {
    final fg = foregroundColor ?? status.tone.foreground;
    final text = AppText.labelSM(label ?? status.label, color: fg, maxLines: 2);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: status.tone.background,
        borderRadius: AppRadius.badge,
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        child: icon == null
            ? text
            : Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(icon, size: 17, color: fg),
                  const SizedBox(width: 5),
                  Flexible(child: text),
                ],
              ),
      ),
    );
  }
}

/// Square kind tile used in order lists.
class KindTile extends StatelessWidget {
  const KindTile(this.icon, this.color, {super.key, this.size = 48});
  final IconData icon;
  final Color color;
  final double size;

  @override
  Widget build(BuildContext context) => Container(
    width: size,
    height: size,
    decoration: BoxDecoration(
      color: color.withValues(alpha: .1),
      borderRadius: BorderRadius.circular(AppRadius.md),
    ),
    child: Icon(icon, color: color, size: size * .46),
  );
}
