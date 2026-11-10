import 'package:flutter/material.dart';

import '../../core/config/theme/app_colors.dart';
import '../../core/config/theme/app_radius.dart';
import '../../core/config/theme/app_typography.dart';

/// One stop of a [showGuidedTour]: the widget under [target] is spotlighted.
class TourStep {
  const TourStep(
      {required this.target, required this.title, required this.body});

  final GlobalKey target;
  final String title;
  final String body;
}

/// Dims the screen, spotlights each step's widget and explains it in a card.
/// Runs as a dialog route, so Android back closes the tour.
Future<void> showGuidedTour(BuildContext context, List<TourStep> steps) {
  final visible = steps.where((s) => s.target.currentContext != null).toList();
  if (visible.isEmpty) return Future.value();
  return showGeneralDialog<void>(
    context: context,
    barrierColor: Colors.transparent,
    barrierLabel: 'Hướng dẫn',
    pageBuilder: (_, __, ___) => _GuidedTour(steps: visible),
  );
}

class _GuidedTour extends StatefulWidget {
  const _GuidedTour({required this.steps});

  final List<TourStep> steps;

  @override
  State<_GuidedTour> createState() => _GuidedTourState();
}

class _GuidedTourState extends State<_GuidedTour> {
  static const _move = Duration(milliseconds: 450);
  static const _curve = Curves.easeInOutCubic;

  int _index = 0;
  Rect? _hole;

  /// True while scrolling to the next target: the card fades out meanwhile
  /// and taps are ignored so a quick double tap cannot skip a step.
  bool _moving = true;

  @override
  void initState() {
    super.initState();
    _go(0);
  }

  Future<void> _go(int index) async {
    if (index >= widget.steps.length) {
      Navigator.of(context).pop();
      return;
    }
    final target = widget.steps[index].target.currentContext;
    if (target == null) return _go(index + 1);
    if (_hole != null) setState(() => _moving = true);
    // Bring off-screen targets into view before measuring them.
    await Scrollable.ensureVisible(target,
        alignment: 0.35,
        duration: const Duration(milliseconds: 350),
        curve: _curve);
    if (!mounted || !target.mounted) return;
    final box = target.findRenderObject()! as RenderBox;
    setState(() {
      _index = index;
      _hole = (box.localToGlobal(Offset.zero) & box.size).inflate(6);
      _moving = false;
    });
  }

  void _step(int delta) {
    if (!_moving) _go(_index + delta);
  }

  @override
  Widget build(BuildContext context) {
    final hole = _hole;
    final step = widget.steps[_index];
    final size = MediaQuery.sizeOf(context);
    final padding = MediaQuery.paddingOf(context);
    final last = _index == widget.steps.length - 1;
    final below = hole != null && hole.center.dy < size.height / 2;
    return Material(
      type: MaterialType.transparency,
      child: Stack(children: [
        Positioned.fill(
          child: GestureDetector(
            onTap: () => _step(1),
            child: hole == null
                ? CustomPaint(painter: _SpotlightPainter(null))
                : TweenAnimationBuilder<Rect?>(
                    tween: RectTween(begin: hole, end: hole),
                    duration: _move,
                    curve: _curve,
                    builder: (_, rect, __) =>
                        CustomPaint(painter: _SpotlightPainter(rect)),
                  ),
          ),
        ),
        if (hole != null)
          // Both edges stay set so switching above/below the target slides
          // instead of jumping.
          AnimatedPositioned(
            duration: _move,
            curve: _curve,
            left: 16,
            right: 16,
            top: below ? hole.bottom + 14 : padding.top + 16,
            bottom: below ? padding.bottom + 16 : size.height - hole.top + 14,
            child: AnimatedAlign(
              duration: _move,
              curve: _curve,
              alignment: below ? Alignment.topCenter : Alignment.bottomCenter,
              child: AnimatedSlide(
                duration: const Duration(milliseconds: 250),
                curve: Curves.easeOut,
                offset: _moving ? Offset(0, below ? -0.04 : 0.04) : Offset.zero,
                child: AnimatedOpacity(
                  duration: const Duration(milliseconds: 200),
                  opacity: _moving ? 0 : 1,
                  child: _TourCard(
                    step: step,
                    position: '${_index + 1}/${widget.steps.length}',
                    last: last,
                    onSkip: () => Navigator.of(context).pop(),
                    onBack: _index == 0 ? null : () => _step(-1),
                    onNext: () => _step(1),
                  ),
                ),
              ),
            ),
          ),
      ]),
    );
  }
}

class _TourCard extends StatelessWidget {
  const _TourCard({
    required this.step,
    required this.position,
    required this.last,
    required this.onSkip,
    required this.onBack,
    required this.onNext,
  });

  final TourStep step;
  final String position;
  final bool last;
  final VoidCallback onSkip;
  final VoidCallback? onBack;
  final VoidCallback onNext;

  @override
  Widget build(BuildContext context) => AnimatedSize(
        duration: const Duration(milliseconds: 250),
        curve: Curves.easeInOutCubic,
        child: Container(
          padding: const EdgeInsets.fromLTRB(16, 14, 8, 6),
          decoration: BoxDecoration(
            color: AppColors.surface,
            borderRadius: AppRadius.cardMD,
            boxShadow: const [
              BoxShadow(blurRadius: 24, color: Color(0x33000000)),
            ],
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: Row(children: [
                  Expanded(
                      child: Text(step.title, style: AppTypography.headingSM)),
                  Text(position, style: AppTypography.labelSM),
                ]),
              ),
              const SizedBox(height: 6),
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: Text(step.body,
                    style: AppTypography.bodyMD.copyWith(height: 1.4)),
              ),
              // Wraps onto a second line on narrow screens or large text.
              OverflowBar(alignment: MainAxisAlignment.end, children: [
                TextButton(onPressed: onSkip, child: const Text('Bỏ qua')),
                if (onBack != null)
                  TextButton(onPressed: onBack, child: const Text('Trước')),
                FilledButton(
                  onPressed: onNext,
                  child: Text(last ? 'Xong' : 'Tiếp'),
                ),
              ]),
            ],
          ),
        ),
      );
}

class _SpotlightPainter extends CustomPainter {
  _SpotlightPainter(this.hole);

  final Rect? hole;

  @override
  void paint(Canvas canvas, Size size) {
    final screen = Path()..addRect(Offset.zero & size);
    final hole = this.hole;
    if (hole == null) {
      canvas.drawPath(screen, Paint()..color = const Color(0xB3000000));
      return;
    }
    final rrect = RRect.fromRectAndRadius(hole, const Radius.circular(14));
    canvas.drawPath(
      Path.combine(PathOperation.difference, screen, Path()..addRRect(rrect)),
      Paint()..color = const Color(0xB3000000),
    );
    canvas.drawRRect(
      rrect,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2
        ..color = Colors.white,
    );
  }

  @override
  bool shouldRepaint(_SpotlightPainter old) => old.hole != hole;
}
