import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/config/theme/ref_tokens.dart';
import '../../../../shared/widgets/ref_widgets.dart';
import '../../data/orders_preview.dart';

/// Order screens on the Product detail template (frame 353): white page,
/// round Back + title, content at 20 × scale, template bottom bar.
class RefOrderScaffold extends StatelessWidget {
  const RefOrderScaffold({
    super.key,
    required this.scale,
    required this.title,
    required this.fallback,
    required this.children,
    this.actions = const [],
    this.bottom,
  });
  final double scale;
  final String title;
  final String fallback;
  final List<Widget> children;
  final List<Widget> actions;
  final Widget? bottom;

  @override
  Widget build(BuildContext context) {
    final s = scale;
    return Scaffold(
      backgroundColor: Colors.white,
      body: Align(
        alignment: Alignment.topCenter,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: RefTokens.maxWidth),
          child: ListView(
            padding: EdgeInsets.fromLTRB(
                20 * s,
                math.max(46 * s, MediaQuery.paddingOf(context).top),
                20 * s,
                16 * s +
                    (bottom == null
                        ? MediaQuery.paddingOf(context).bottom
                        : 0)),
            children: [
              RefHeader(
                  scale: s, title: title, fallback: fallback, actions: actions),
              SizedBox(height: 12 * s),
              ...children,
            ],
          ),
        ),
      ),
      bottomNavigationBar:
          bottom == null ? null : RefBottomBar(scale: s, child: bottom!),
    );
  }
}

/// Status badge in the shape of the template's "-26%" badge.
class OrderBadge extends StatelessWidget {
  const OrderBadge(this.status, {super.key, required this.scale, this.label});
  final OrderStatus status;
  final double scale;

  /// Overrides the status name (e.g. "Chờ chuyển khoản").
  final String? label;

  static (Color, Color) colors(OrderTone tone) => switch (tone) {
        OrderTone.progress || OrderTone.info => (
            RefTokens.panelBg,
            RefTokens.blue
          ),
        OrderTone.success => (RefTokens.successBg, RefTokens.successText),
        OrderTone.warn => (RefTokens.warnBg, RefTokens.warnText),
        OrderTone.neutral => (RefTokens.tagBg, RefTokens.tagText),
      };

  @override
  Widget build(BuildContext context) {
    final (bg, fg) = colors(status.tone);
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8 * scale, vertical: 3 * scale),
      decoration: BoxDecoration(
          color: bg, borderRadius: BorderRadius.circular(5 * scale)),
      child: Text(label ?? status.label,
          style: RefTokens.text(12, color: fg, weight: FontWeight.w600)),
    );
  }
}

/// One-line note in the trust-panel ground (or the warning ground).
class RefNote extends StatelessWidget {
  const RefNote(this.text,
      {super.key, required this.icon, required this.scale, this.warn = false});
  final String text;
  final IconData icon;
  final double scale;
  final bool warn;

  @override
  Widget build(BuildContext context) {
    final fg = warn ? RefTokens.warnText : RefTokens.ink;
    return Container(
      padding:
          EdgeInsets.symmetric(vertical: 12 * scale, horizontal: 13 * scale),
      decoration: BoxDecoration(
          color: warn ? RefTokens.warnBg : RefTokens.panelBg,
          borderRadius: BorderRadius.circular(13 * scale)),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(icon,
            size: 20 * scale,
            color: warn ? RefTokens.warnText : RefTokens.blue),
        SizedBox(width: 9 * scale),
        Expanded(
            child:
                Text(text, style: RefTokens.text(12, color: fg, height: 1.5))),
      ]),
    );
  }
}

/// Section title, as the template's "Mô tả sản phẩm" (14 / w700).
class RefSectionTitle extends StatelessWidget {
  const RefSectionTitle(this.text, {super.key, required this.scale});
  final String text;
  final double scale;

  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.only(bottom: 9 * scale),
        child: Text(text, style: RefTokens.text(14, weight: FontWeight.w700)),
      );
}

/// White card with the template card border holding label/value rows.
class RefInfoCard extends StatelessWidget {
  const RefInfoCard({super.key, required this.scale, required this.rows});
  final double scale;
  final List<RefInfoRow> rows;

  @override
  Widget build(BuildContext context) => Container(
        decoration: BoxDecoration(
            color: Colors.white,
            border: Border.all(color: RefTokens.cardBorder),
            borderRadius: BorderRadius.circular(11 * scale)),
        child: Column(children: [
          for (final (i, row) in rows.indexed) ...[
            if (i > 0)
              const Divider(
                  height: 1, thickness: 1, color: RefTokens.statDivider),
            row,
          ],
        ]),
      );
}

/// `label ...... value [copy]`; value in the template's name style.
class RefInfoRow extends StatelessWidget {
  const RefInfoRow(this.label, this.value,
      {super.key, required this.scale, this.copy, this.mono = false});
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
        ? RefTokens.text(13, weight: FontWeight.w600)
            .copyWith(fontFamily: 'JetBrainsMono')
        : RefTokens.text(14, weight: FontWeight.w600);
    return ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 44),
      child: Padding(
        padding:
            EdgeInsets.only(left: 13 * s, right: copy == null ? 13 * s : 0),
        child: Row(children: [
          Expanded(
              flex: 2,
              child: Text(label,
                  style: RefTokens.text(12, color: RefTokens.muted))),
          SizedBox(width: 8 * s),
          Expanded(
            flex: 3,
            child: Padding(
              padding: EdgeInsets.symmetric(vertical: 10 * s),
              child: Text(value, textAlign: TextAlign.end, style: valueStyle),
            ),
          ),
          if (copy != null)
            IconButton(
              tooltip: 'Sao chép ${label.toLowerCase()}',
              icon: Icon(Icons.content_copy_rounded,
                  size: 17 * s, color: RefTokens.blue),
              onPressed: () async {
                await Clipboard.setData(ClipboardData(text: copy!));
                if (!context.mounted) return;
                ScaffoldMessenger.of(context)
                  ..hideCurrentSnackBar()
                  ..showSnackBar(SnackBar(
                      content: Text('Đã sao chép ${label.toLowerCase()}')));
              },
            ),
        ]),
      ),
    );
  }
}

/// Small text action, as the template's "Xem thêm" link (12 / w600).
class RefTextAction extends StatelessWidget {
  const RefTextAction(
      {super.key,
      required this.label,
      required this.onPressed,
      this.color = RefTokens.blue,
      this.icon,
      required this.scale});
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
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          if (icon != null) ...[
            Icon(icon, size: 16 * scale),
            SizedBox(width: 4 * scale),
          ],
          Flexible(child: Text(label, textAlign: TextAlign.center)),
        ]),
      );
}
