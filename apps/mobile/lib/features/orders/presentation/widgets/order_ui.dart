import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../shared/widgets/app_text.dart';
import '../../data/orders_preview.dart';

/// Scaffold shared by the order screens: Back, title, optional bottom bar
/// kept outside the scroll and above the system inset.
class OrderFrame extends StatelessWidget {
  const OrderFrame({
    super.key,
    required this.title,
    required this.fallback,
    required this.children,
    this.actions = const [],
    this.bottom,
  });

  final String title;

  /// Where Back goes when the screen was opened directly.
  final String fallback;
  final List<Widget> children;
  final List<Widget> actions;
  final Widget? bottom;

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: AppColors.surface,
        appBar: AppBar(
          backgroundColor: AppColors.surface,
          scrolledUnderElevation: 0,
          centerTitle: false,
          titleSpacing: 0,
          leading: IconButton(
            tooltip: 'Quay lại',
            icon: const Icon(Icons.arrow_back_rounded),
            onPressed: () =>
                context.canPop() ? context.pop() : context.go(fallback),
          ),
          title: AppText.headingMD(title),
          actions: actions,
        ),
        body: ListView(
          padding: const EdgeInsets.fromLTRB(
              AppSpacing.screenH, 4, AppSpacing.screenH, AppSpacing.xxl),
          children: children,
        ),
        bottomNavigationBar: bottom == null
            ? null
            : DecoratedBox(
                decoration: const BoxDecoration(
                  color: AppColors.surface,
                  border: Border(top: BorderSide(color: AppColors.divider)),
                ),
                child: SafeArea(
                  top: false,
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(
                        AppSpacing.screenH, 12, AppSpacing.screenH, 12),
                    child: bottom,
                  ),
                ),
              ),
      );
}

class OrderStatusChip extends StatelessWidget {
  const OrderStatusChip(this.status, {super.key, this.label});
  final OrderStatus status;

  /// Overrides the status name (e.g. "Chờ chuyển khoản" on checkout).
  final String? label;

  @override
  Widget build(BuildContext context) => DecoratedBox(
        decoration: BoxDecoration(
          color: status.tone.background,
          borderRadius: BorderRadius.circular(AppRadius.pill),
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
          child: AppText.labelSM(label ?? status.label,
              color: status.tone.foreground, maxLines: 2),
        ),
      );
}

/// Grey panel holding label/value rows.
class InfoPanel extends StatelessWidget {
  const InfoPanel({super.key, required this.rows});
  final List<Widget> rows;

  @override
  Widget build(BuildContext context) => DecoratedBox(
        decoration: BoxDecoration(
          color: AppColors.surfaceSecondary,
          borderRadius: BorderRadius.circular(AppRadius.lg),
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: Column(children: rows),
        ),
      );
}

/// `label ........ value [copy]`; copying confirms with a snackbar.
class InfoRow extends StatelessWidget {
  const InfoRow(this.label, this.value,
      {super.key, this.copy, this.mono = false, this.strong = false});
  final String label;
  final String value;

  /// Text put on the clipboard; null hides the copy button.
  final String? copy;
  final bool mono;
  final bool strong;

  @override
  Widget build(BuildContext context) {
    final style = mono
        ? AppTypography.mono
        : strong
            ? AppTypography.labelLG
            : AppTypography.bodyMD.copyWith(color: AppColors.textPrimary);
    return Padding(
      padding: EdgeInsets.fromLTRB(
          16, copy == null ? 10 : 2, 4, copy == null ? 10 : 2),
      child: Row(children: [
        Expanded(flex: 2, child: AppText.bodySM(label)),
        const SizedBox(width: 8),
        Expanded(
          flex: 3,
          child: Text(value, textAlign: TextAlign.end, style: style),
        ),
        if (copy != null)
          IconButton(
            tooltip: 'Sao chép ${label.toLowerCase()}',
            icon: const Icon(Icons.copy_rounded,
                size: 18, color: AppColors.primary),
            onPressed: () async {
              await Clipboard.setData(ClipboardData(text: copy!));
              if (!context.mounted) return;
              ScaffoldMessenger.of(context)
                ..hideCurrentSnackBar()
                ..showSnackBar(SnackBar(
                    content: Text('Đã sao chép ${label.toLowerCase()}')));
            },
          )
        else
          const SizedBox(width: 12),
      ]),
    );
  }
}

/// Tinted note with a leading icon (warnings, escrow explanations).
class OrderNote extends StatelessWidget {
  const OrderNote(this.text,
      {super.key, this.icon = Icons.info_outline_rounded, this.tone});
  final String text;
  final IconData icon;
  final OrderTone? tone;

  @override
  Widget build(BuildContext context) {
    final fg = tone?.foreground ?? AppColors.textSecondary;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: tone?.background ?? AppColors.surfaceSecondary,
        borderRadius: BorderRadius.circular(AppRadius.md),
      ),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, size: 18, color: fg),
          const SizedBox(width: 8),
          Expanded(child: AppText.bodySM(text, color: fg)),
        ]),
      ),
    );
  }
}

/// Three-step escrow progress: payment, in escrow, settled.
class OrderProgress extends StatelessWidget {
  const OrderProgress(this.status, {super.key});
  final OrderStatus status;

  static const _steps = ['Thanh toán', 'Đang bảo chứng', 'Kết thúc'];

  @override
  Widget build(BuildContext context) {
    final reached = status.ended ? -1 : status.step;
    return Semantics(
      label: 'Tiến trình đơn: ${_steps[status.step]}',
      child: ExcludeSemantics(
        child: Row(children: [
          for (final (i, label) in _steps.indexed)
            Expanded(
              child: Column(children: [
                Row(children: [
                  Expanded(
                      child: Container(
                          height: 2,
                          color: i == 0
                              ? Colors.transparent
                              : i <= reached
                                  ? AppColors.primary
                                  : AppColors.border)),
                  Container(
                    width: 22,
                    height: 22,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color:
                          i <= reached ? AppColors.primary : AppColors.surface,
                      border: Border.all(
                          color: i <= reached
                              ? AppColors.primary
                              : AppColors.border,
                          width: 2),
                    ),
                    child: i < reached || (i == reached && reached == 2)
                        ? const Icon(Icons.check_rounded,
                            size: 14, color: AppColors.textOnDark)
                        : null,
                  ),
                  Expanded(
                      child: Container(
                          height: 2,
                          color: i == _steps.length - 1
                              ? Colors.transparent
                              : i < reached
                                  ? AppColors.primary
                                  : AppColors.border)),
                ]),
                const SizedBox(height: 6),
                AppText.labelSM(label,
                    align: TextAlign.center,
                    color: i <= reached
                        ? AppColors.textPrimary
                        : AppColors.textSecondary),
              ]),
            ),
        ]),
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
