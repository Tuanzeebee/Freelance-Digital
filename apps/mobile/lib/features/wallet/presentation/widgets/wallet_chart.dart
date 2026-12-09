import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/ref_tokens.dart';
import '../../../../core/utils/formatters.dart';
import '../../../../shared/widgets/app_text.dart';
import '../../data/wallet_preview.dart';
import 'wallet_ui.dart';
import '../../../../core/config/app_prefs.dart';

class WalletChart extends StatefulWidget {
  const WalletChart({
    super.key,
    required this.title,
    required this.points,
    this.bars = false,
  });
  final String title;
  final List<FinancePoint> points;
  final bool bars;

  @override
  State<WalletChart> createState() => _WalletChartState();
}

class _WalletChartState extends State<WalletChart> {
  int? _selected;

  @override
  Widget build(BuildContext context) {
    final values = widget.points.map((point) => point.value).toList();
    final peak = values.reduce(math.max);
    final step = math.max(1, (peak / 4000000).ceil());
    final selected = _selected ?? (widget.bars ? null : values.indexOf(peak));
    final previous = selected != null && selected > 0 ? selected - 1 : null;
    final next = (selected ?? -1) + 1 < values.length
        ? (selected ?? -1) + 1
        : null;
    final summary = selected == null ? null : _describe(selected);
    final textScale = MediaQuery.textScalerOf(context).scale(1);
    final compact = textScale > 1.25 || MediaQuery.sizeOf(context).width < 345;

    return WalletPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(child: AppText.headingMD(widget.title)),
              WalletTag(tr('Triệu đồng', 'Million VND')),
            ],
          ),
          const SizedBox(height: 6),
          if (summary != null)
            Align(alignment: Alignment.centerRight, child: WalletTag(summary)),
          const SizedBox(height: 7),
          Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              SizedBox(
                height: 134,
                width: 29 * textScale.clamp(1, 2),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    for (var tick = 4; tick >= 0; tick -= compact ? 2 : 1)
                      AppText.labelSM(
                        '${tick * step}',
                        color: RefTokens.cardMeta,
                        maxLines: 1,
                      ),
                  ],
                ),
              ),
              Expanded(
                child: SizedBox(
                  height: 123,
                  child: LayoutBuilder(
                    builder: (context, constraints) => Semantics(
                      label: widget.bars
                          ? tr('Biểu đồ cột chi tiêu', 'Spending bar chart')
                          : tr('Biểu đồ đường thu nhập', 'Income line chart'),
                      value:
                          summary ?? tr('Chưa chọn mốc', 'No point selected'),
                      increasedValue: next == null ? null : _describe(next),
                      decreasedValue: previous == null
                          ? null
                          : _describe(previous),
                      onIncrease: next == null
                          ? null
                          : () => setState(() => _selected = next),
                      onDecrease: previous == null
                          ? null
                          : () => setState(() => _selected = previous),
                      child: GestureDetector(
                        behavior: HitTestBehavior.opaque,
                        excludeFromSemantics: true,
                        onTapUp: (details) {
                          final position =
                              (details.localPosition.dx / constraints.maxWidth)
                                  .clamp(0.0, 1.0);
                          final index = widget.bars
                              ? (position * values.length).floor()
                              : (position * (values.length - 1)).round();
                          setState(
                            () =>
                                _selected = math.min(index, values.length - 1),
                          );
                        },
                        child: CustomPaint(
                          key: const Key('wallet-chart-plot'),
                          painter: _FinancePainter(
                            values: values,
                            ceiling: step * 4000000,
                            bars: widget.bars,
                            selected: selected,
                          ),
                          child: const SizedBox.expand(),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
          Padding(
            padding: EdgeInsets.only(left: compact ? 29 : 23),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                for (var tick = 0; tick <= (compact ? 2 : 4); tick++)
                  Flexible(
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: AppText.labelSM(
                        _axisDate(tick / (compact ? 2 : 4)),
                        color: RefTokens.cardMeta,
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  String _describe(int index) {
    final point = widget.points[index];
    return '${point.date.day} Thg ${point.date.month} · ${formatVnd(point.value)}';
  }

  String _axisDate(double position) {
    final date =
        widget.points[(position * (widget.points.length - 1)).round()].date;
    return '${date.day}/${date.month}';
  }
}

class _FinancePainter extends CustomPainter {
  const _FinancePainter({
    required this.values,
    required this.ceiling,
    required this.bars,
    required this.selected,
  });

  final List<int> values;
  final int ceiling;
  final bool bars;
  final int? selected;

  @override
  void paint(Canvas canvas, Size size) {
    final grid = Paint()..color = RefTokens.statDivider;
    for (var tick = 0; tick <= 4; tick++) {
      final y = tick * size.height / 4;
      final x = tick * size.width / 4;
      canvas.drawLine(Offset(0, y), Offset(size.width, y), grid);
      canvas.drawLine(Offset(x, 0), Offset(x, size.height), grid);
    }

    final stride = size.width / (bars ? values.length : values.length - 1);
    final points = [
      for (final (index, value) in values.indexed)
        Offset(
          stride * (index + (bars ? .5 : 0)),
          size.height * (1 - value / ceiling),
        ),
    ];

    if (bars) {
      for (final (index, point) in points.indexed) {
        canvas.drawRect(
          Rect.fromLTWH(
            point.dx - stride * .31,
            point.dy,
            stride * .62,
            size.height - point.dy,
          ),
          Paint()
            ..color = selected == index || index.isEven
                ? RefTokens.blue
                : AppColors.brandCobaltVibrant,
        );
      }
    } else {
      final line = Path()..addPolygon(points, false);
      final fill = Path.from(line)
        ..lineTo(points.last.dx, size.height)
        ..lineTo(points.first.dx, size.height)
        ..close();
      canvas.drawPath(
        fill,
        Paint()
          ..shader = LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [
              RefTokens.blue.withValues(alpha: .30),
              RefTokens.blue.withValues(alpha: .03),
            ],
          ).createShader(Offset.zero & size),
      );
      canvas.drawPath(
        line,
        Paint()
          ..color = RefTokens.blue
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2
          ..strokeJoin = StrokeJoin.round,
      );
      for (final point in points) {
        canvas.drawCircle(point, 3.4, Paint()..color = Colors.white);
        canvas.drawCircle(point, 2.7, Paint()..color = RefTokens.blue);
      }
    }

    if (selected case final index?) {
      final marker = points[index];
      canvas.drawLine(
        Offset(marker.dx, 0),
        Offset(marker.dx, size.height),
        Paint()..color = AppColors.brandCobalt.withValues(alpha: .20),
      );
      canvas.drawCircle(marker, 5.5, Paint()..color = Colors.white);
      canvas.drawCircle(marker, 4.2, Paint()..color = RefTokens.blue);
    }
  }

  @override
  bool shouldRepaint(covariant _FinancePainter oldDelegate) =>
      oldDelegate.values != values ||
      oldDelegate.selected != selected ||
      oldDelegate.bars != bars ||
      oldDelegate.ceiling != ceiling;
}
