import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../data/marketplace_preview.dart';

/// Vector cover drawn from the asset type, used until the listing has an
/// approved preview image (ADR-035). Crisp at any pixel density.
class AssetCover extends StatelessWidget {
  const AssetCover(this.kind, {super.key});
  final AssetKind kind;

  @override
  Widget build(BuildContext context) => AspectRatio(
    aspectRatio: 4 / 3,
    child: ExcludeSemantics(
      child: DecoratedBox(
        decoration: BoxDecoration(color: kind.accent.withValues(alpha: .09)),
        child: CustomPaint(painter: _CoverPainter(kind)),
      ),
    ),
  );
}

class _CoverPainter extends CustomPainter {
  _CoverPainter(this.kind);
  final AssetKind kind;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width, h = size.height;
    final accent = Paint()..color = kind.accent;
    final soft = Paint()..color = kind.accent.withValues(alpha: .28);
    final line = Paint()..color = AppColors.textPrimary.withValues(alpha: .1);
    final card = Paint()..color = AppColors.surface;
    final shadow = Paint()
      ..color = kind.accent.withValues(alpha: .16)
      ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 8);

    RRect box(double l, double t, double r, double b, double radius) =>
        RRect.fromLTRBR(w * l, h * t, w * r, h * b, Radius.circular(radius));
    void bar(
      double l,
      double t,
      double width,
      Paint paint, {
      double height = .045,
    }) => canvas.drawRRect(box(l, t, l + width, t + height, 3), paint);
    void panel(RRect r) {
      canvas.drawRRect(r.shift(const Offset(0, 4)), shadow);
      canvas.drawRRect(r, card);
    }

    switch (kind) {
      case AssetKind.sourceCode:
        panel(box(.14, .2, .86, .84, 10));
        for (final (i, c) in [0xFFFF6B6B, 0xFFFFB020, 0xFF19C37D].indexed) {
          canvas.drawCircle(
            Offset(w * (.2 + i * .05), h * .28),
            w * .014,
            Paint()..color = Color(c),
          );
        }
        const rows = [
          (.2, .3, true),
          (.25, .38, false),
          (.25, .24, true),
          (.3, .3, false),
          (.25, .2, false),
          (.2, .14, true),
        ];
        for (final (i, (indent, width, strong)) in rows.indexed) {
          bar(indent, .38 + i * .072, width, strong ? accent : line);
        }
      case AssetKind.templateWeb:
        panel(box(.12, .18, .88, .86, 10));
        bar(.17, .25, .12, accent, height: .04);
        for (var i = 0; i < 3; i++) {
          bar(.52 + i * .1, .255, .07, line, height: .03);
        }
        canvas.drawRRect(box(.17, .36, .83, .58, 6), soft);
        bar(.22, .42, .26, accent, height: .05);
        bar(.22, .5, .18, card, height: .03);
        for (var i = 0; i < 3; i++) {
          canvas.drawRRect(
            box(.17 + i * .225, .64, .36 + i * .225, .8, 5),
            line,
          );
        }
      case AssetKind.mobileApp:
        final phone = box(.36, .1, .64, .92, 14);
        panel(phone);
        bar(.46, .15, .08, line, height: .025);
        canvas.drawRRect(box(.4, .22, .6, .44, 6), soft);
        for (var i = 0; i < 3; i++) {
          bar(.4, .5 + i * .09, i == 0 ? .2 : .14, i == 0 ? accent : line);
        }
        canvas.drawRRect(box(.4, .78, .6, .85, 8), accent);
      case AssetKind.workflow:
        final link = Paint()
          ..color = kind.accent.withValues(alpha: .45)
          ..strokeWidth = 2
          ..style = PaintingStyle.stroke;
        const nodes = [(.14, .42), (.42, .2), (.42, .64), (.7, .42)];
        Offset centre((double, double) n) =>
            Offset(w * (n.$1 + .08), h * (n.$2 + .08));
        for (final (a, b) in [(0, 1), (0, 2), (1, 3), (2, 3)]) {
          final from = centre(nodes[a]), to = centre(nodes[b]);
          final mid = (from.dx + to.dx) / 2;
          canvas.drawPath(
            Path()
              ..moveTo(from.dx, from.dy)
              ..cubicTo(mid, from.dy, mid, to.dy, to.dx, to.dy),
            link,
          );
        }
        for (final (i, n) in nodes.indexed) {
          final r = box(n.$1, n.$2, n.$1 + .16, n.$2 + .16, 8);
          panel(r);
          canvas.drawCircle(
            r.center,
            w * .022,
            i == 0 || i == 3 ? accent : soft,
          );
        }
    }
  }

  @override
  bool shouldRepaint(_CoverPainter old) => old.kind != kind;
}
