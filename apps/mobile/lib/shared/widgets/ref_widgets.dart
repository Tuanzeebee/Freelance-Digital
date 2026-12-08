import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/config/theme/app_typography.dart';
import '../../core/config/theme/ref_tokens.dart';
import '../../core/config/theme/app_colors.dart';
import '../../core/config/app_prefs.dart';

/// Widgets copied from the reference screens; every size is multiplied by
/// [scale] (`RefTokens.scale`). See `docs/ui/MOBILE_PORT_REFERENCE.md`.

/// Round 34 × 34 header button of Product detail.
class RefRoundButton extends StatelessWidget {
  const RefRoundButton({
    super.key,
    required this.icon,
    required this.tooltip,
    required this.onPressed,
    required this.scale,
  });
  final IconData icon;
  final String tooltip;
  final VoidCallback onPressed;
  final double scale;

  @override
  Widget build(BuildContext context) => SizedBox(
    width: 34 * scale,
    height: 34 * scale,
    child: IconButton.filled(
      onPressed: onPressed,
      tooltip: tooltip,
      padding: EdgeInsets.zero,
      style: IconButton.styleFrom(
        backgroundColor: RefTokens.headerButtonBg,
        foregroundColor: RefTokens.ink,
      ),
      icon: Icon(icon),
    ),
  );
}

/// Back button plus optional context title; Back pops or goes to [fallback].
class RefHeader extends StatelessWidget {
  const RefHeader({
    super.key,
    required this.scale,
    required this.fallback,
    this.title,
    this.actions = const [],
  });
  final double scale;
  final String fallback;
  final String? title;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) => ConstrainedBox(
    constraints: BoxConstraints(minHeight: 34 * scale),
    child: Row(
      children: [
        RefRoundButton(
          icon: Icons.arrow_back_rounded,
          tooltip: tr('Quay lại', 'Back'),
          scale: scale,
          onPressed: () =>
              context.canPop() ? context.pop() : context.go(fallback),
        ),
        if (title != null) ...[
          SizedBox(width: 12 * scale),
          Expanded(
            child: Text(
              title!,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: RefTokens.text(16, weight: FontWeight.w700, height: 1.375),
            ),
          ),
        ] else
          const Spacer(),
        for (final (i, action) in actions.indexed) ...[
          if (i > 0) SizedBox(width: 6 * scale),
          action,
        ],
      ],
    ),
  );
}

/// Home's search field: 42 high, radius 16, search icon and a trailing action.
class RefSearchField extends StatelessWidget {
  const RefSearchField({
    super.key,
    required this.controller,
    required this.hint,
    required this.scale,
    this.onChanged,
    this.onSubmitted,
    this.suffix,
  });
  final TextEditingController controller;
  final String hint;
  final double scale;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;
  final Widget? suffix;

  @override
  Widget build(BuildContext context) {
    OutlineInputBorder border(Color color) => OutlineInputBorder(
      borderRadius: BorderRadius.circular(16 * scale),
      borderSide: BorderSide(color: color),
    );
    return SizedBox(
      height: 42 * scale * RefTokens.textGrow(context),
      child: TextField(
        controller: controller,
        onChanged: onChanged,
        onSubmitted: onSubmitted,
        textInputAction: TextInputAction.search,
        style: AppTypography.sized(12, base: AppTypography.bodyLG),
        decoration: InputDecoration(
          hintText: hint,
          hintStyle: AppTypography.sized(
            12,
            base: AppTypography.bodyLG,
          ).copyWith(color: RefTokens.hint),
          filled: true,
          fillColor: RefTokens.searchFill,
          contentPadding: EdgeInsets.zero,
          prefixIcon: Icon(
            Icons.search_rounded,
            size: 21 * scale,
            color: RefTokens.iconMuted,
          ),
          suffixIcon: suffix,
          enabledBorder: border(RefTokens.searchBorder),
          focusedBorder: border(RefTokens.blue),
        ),
      ),
    );
  }
}

/// Home's category chip. [width] null sizes it to the label (sheets).
class RefChip extends StatelessWidget {
  const RefChip({
    super.key,
    required this.label,
    required this.selected,
    required this.onTap,
    required this.scale,
    this.width,
  });
  final String label;
  final bool selected;
  final VoidCallback onTap;
  final double scale;
  final double? width;

  @override
  Widget build(BuildContext context) => Semantics(
    selected: selected,
    child: SizedBox(
      width: width == null ? null : width! * scale,
      height: 35 * scale * RefTokens.textGrow(context),
      child: TextButton(
        onPressed: onTap,
        style: TextButton.styleFrom(
          backgroundColor: selected ? RefTokens.blue : RefTokens.chipBg,
          foregroundColor: selected ? Colors.white : RefTokens.chipText,
          padding: width == null
              ? EdgeInsets.symmetric(horizontal: 14 * scale)
              : EdgeInsets.zero,
          side: BorderSide(
            color: selected ? RefTokens.blue : RefTokens.chipBorder,
          ),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(15 * scale),
          ),
          textStyle: AppTypography.sized(
            12,
            base: AppTypography.bodyLG,
          ).copyWith(fontWeight: selected ? FontWeight.w600 : FontWeight.w400),
        ),
        child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis),
      ),
    ),
  );
}

/// Product detail's technology tag; [onRemove] adds a close icon.
class RefTag extends StatelessWidget {
  const RefTag(
    this.label, {
    super.key,
    required this.scale,
    this.onRemove,
    this.removeTooltip,
  });
  final String label;
  final double scale;
  final VoidCallback? onRemove;
  final String? removeTooltip;

  @override
  Widget build(BuildContext context) {
    final tag = Container(
      padding: EdgeInsets.symmetric(
        horizontal: 10 * scale,
        vertical: 4 * scale,
      ),
      decoration: BoxDecoration(
        color: RefTokens.tagBg,
        borderRadius: BorderRadius.circular(12 * scale),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Flexible(
            child: Text(
              label,
              style: RefTokens.text(10.5, color: RefTokens.tagText),
            ),
          ),
          if (onRemove != null) ...[
            SizedBox(width: 4 * scale),
            Icon(
              Icons.close_rounded,
              size: 14 * scale,
              color: RefTokens.tagText,
            ),
          ],
        ],
      ),
    );
    if (onRemove == null) return tag;
    return Tooltip(
      message: removeTooltip ?? tr('Bỏ $label', 'Remove $label'),
      child: Semantics(
        button: true,
        label: removeTooltip ?? tr('Bỏ $label', 'Remove $label'),
        child: ExcludeSemantics(
          child: InkWell(
            onTap: onRemove,
            borderRadius: BorderRadius.circular(12 * scale),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 44),
              child: Align(widthFactor: 1, child: tag),
            ),
          ),
        ),
      ),
    );
  }
}

/// Product detail's "Mua ngay": solid, 52 high, radius 13, optional icon.
class RefCtaButton extends StatelessWidget {
  const RefCtaButton({
    super.key,
    required this.label,
    required this.onPressed,
    required this.scale,
    this.icon,
  });
  final String label;
  final VoidCallback? onPressed;
  final double scale;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final style = FilledButton.styleFrom(
      backgroundColor: RefTokens.ctaBlue,
      foregroundColor: Colors.white,
      minimumSize: Size.fromHeight(52 * scale),
      padding: EdgeInsets.symmetric(vertical: 14 * scale),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(13 * scale),
      ),
      textStyle: RefTokens.text(14, weight: FontWeight.w600),
    );
    final text = Text(label, textAlign: TextAlign.center);
    return FilledButton(
      onPressed: onPressed,
      style: style,
      child: icon == null
          ? text
          : Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(icon, size: 21 * scale),
                SizedBox(width: 8 * scale),
                Flexible(child: text),
              ],
            ),
    );
  }
}

/// Product detail's tonal button ("Nhắn tin"): icon only, or a text label.
class RefTonalButton extends StatelessWidget {
  const RefTonalButton({
    super.key,
    required this.onPressed,
    required this.scale,
    this.icon,
    this.label,
    this.tooltip,
  }) : assert(icon != null || label != null);
  final VoidCallback? onPressed;
  final double scale;
  final IconData? icon;
  final String? label;
  final String? tooltip;

  @override
  Widget build(BuildContext context) {
    final shape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(13 * scale),
    );
    if (label == null) {
      return SizedBox(
        width: 50 * scale,
        height: 52 * scale,
        child: IconButton(
          onPressed: onPressed,
          tooltip: tooltip,
          icon: Icon(icon, size: 22 * scale, color: RefTokens.blue),
          style: IconButton.styleFrom(
            backgroundColor: RefTokens.tonalBg,
            disabledBackgroundColor: RefTokens.tonalBg,
            shape: shape,
          ),
        ),
      );
    }
    return TextButton(
      onPressed: onPressed,
      style: TextButton.styleFrom(
        backgroundColor: RefTokens.tonalBg,
        foregroundColor: RefTokens.blue,
        disabledForegroundColor: RefTokens.hint,
        minimumSize: Size.fromHeight(52 * scale),
        padding: EdgeInsets.symmetric(vertical: 14 * scale),
        shape: shape,
        textStyle: RefTokens.text(14, weight: FontWeight.w600),
      ),
      child: Text(label!, textAlign: TextAlign.center),
    );
  }
}

/// Product detail's "Theo dõi": 1px #8FBDFF border, radius 8, 11 / w600.
class RefOutlinedButton extends StatelessWidget {
  const RefOutlinedButton({
    super.key,
    required this.label,
    required this.onPressed,
    required this.scale,
  });
  final String label;
  final VoidCallback onPressed;
  final double scale;

  @override
  Widget build(BuildContext context) => OutlinedButton(
    onPressed: onPressed,
    style: OutlinedButton.styleFrom(
      foregroundColor: RefTokens.blue,
      padding: EdgeInsets.symmetric(horizontal: 12 * scale),
      minimumSize: Size(78 * scale, 30 * scale),
      tapTargetSize: MaterialTapTargetSize.padded,
      side: const BorderSide(color: RefTokens.outlineBorder),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(8 * scale),
      ),
      textStyle: RefTokens.text(11, weight: FontWeight.w600),
    ),
    child: Text(label),
  );
}

/// Product detail's bottom bar: white, 1px top border, safe area below.
class RefBottomBar extends StatelessWidget {
  const RefBottomBar({super.key, required this.scale, required this.child});
  final double scale;
  final Widget child;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: AppColors.surface,
      border: Border(top: BorderSide(color: RefTokens.barBorder)),
    ),
    child: SafeArea(
      top: false,
      child: Center(
        heightFactor: 1,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: RefTokens.maxWidth),
          child: Padding(
            padding: EdgeInsets.symmetric(
              horizontal: 20 * scale,
              vertical: 8 * scale,
            ),
            child: child,
          ),
        ),
      ),
    ),
  );
}

/// Product detail's trust panel: #EBF3FF, radius 13, rows 7 apart.
class RefPanel extends StatelessWidget {
  const RefPanel({super.key, required this.scale, required this.children});
  final double scale;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Container(
    padding: EdgeInsets.symmetric(vertical: 14 * scale, horizontal: 13 * scale),
    decoration: BoxDecoration(
      color: RefTokens.panelBg,
      borderRadius: BorderRadius.circular(13 * scale),
    ),
    child: Column(
      children: [
        for (final (i, child) in children.indexed) ...[
          if (i > 0) SizedBox(height: 7 * scale),
          child,
        ],
      ],
    ),
  );
}

/// A trust-panel row: 34 circle icon, title 11.5 / w700, subtitle 9.5.
class RefPanelRow extends StatelessWidget {
  const RefPanelRow({
    super.key,
    required this.icon,
    required this.title,
    required this.scale,
    this.subtitle,
    this.trailing,
  });
  final IconData icon;
  final String title;
  final String? subtitle;
  final double scale;

  /// Defaults to the template's chevron; pass a widget to replace it.
  final Widget? trailing;

  @override
  Widget build(BuildContext context) => Row(
    children: [
      Container(
        width: 34 * scale,
        height: 34 * scale,
        decoration: BoxDecoration(
          color: RefTokens.panelIconBg,
          shape: BoxShape.circle,
        ),
        child: Icon(icon, size: 23 * scale, color: RefTokens.blue),
      ),
      SizedBox(width: 9 * scale),
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(title, style: RefTokens.text(11.5, weight: FontWeight.w700)),
            if (subtitle != null) ...[
              SizedBox(height: 3 * scale),
              Text(
                subtitle!,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: RefTokens.text(9.5, color: RefTokens.muted),
              ),
            ],
          ],
        ),
      ),
      SizedBox(width: 4 * scale),
      trailing ??
          Icon(
            Icons.chevron_right_rounded,
            size: 17 * scale,
            color: RefTokens.muted,
          ),
    ],
  );
}
