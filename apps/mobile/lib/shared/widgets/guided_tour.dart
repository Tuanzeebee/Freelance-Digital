import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../core/config/theme/app_colors.dart';
import '../../core/config/theme/app_radius.dart';
import '../../core/config/theme/app_typography.dart';
import '../../core/config/app_prefs.dart';

/// One stop of a [showGuidedTour]: the widget under [target] is spotlighted.
class TourStep {
  const TourStep({
    required this.target,
    required this.title,
    required this.body,
  });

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
    barrierLabel: tr('Hướng dẫn', 'Guide'),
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
    // Bring off-screen targets into view before measuring them. Tall targets
    // go to the top so the card still fits underneath.
    // No MediaQuery here: _go(0) runs from initState.
    final viewport = target
        .findAncestorStateOfType<ScrollableState>()
        ?.position
        .viewportDimension;
    final tall =
        viewport != null &&
        (target.findRenderObject()! as RenderBox).size.height > viewport / 3;
    await Scrollable.ensureVisible(
      target,
      alignment: tall ? 0.02 : 0.35,
      duration: const Duration(milliseconds: 350),
      curve: _curve,
    );
    if (!mounted || !target.mounted) return;
    final rect = await _settledRect(target);
    if (!mounted || rect == null) return;
    setState(() {
      _index = index;
      _hole = rect.inflate(6);
      _moving = false;
    });
  }

  /// The target's on-screen rect once it stops moving. On first launch the
  /// tour opens while Home is still in its page transition, so a rect taken
  /// right away points beside the target.
  Future<Rect?> _settledRect(BuildContext target) async {
    Rect? last;
    // ponytail: ~1 s cap at 60 fps for targets that never settle.
    for (var i = 0; i < 60; i++) {
      if (!mounted || !target.mounted) return null;
      final box = target.findRenderObject()! as RenderBox;
      final rect = box.localToGlobal(Offset.zero) & box.size;
      if (rect == last) return rect;
      last = rect;
      await WidgetsBinding.instance.endOfFrame;
    }
    return last;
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
    // The card goes on the roomier side of the spotlight. When neither side
    // holds it (a very tall target) it overlaps the bottom of the spotlight.
    final spaceAbove = hole == null ? 0.0 : hole.top - padding.top;
    final spaceBelow = hole == null
        ? 0.0
        : size.height - padding.bottom - hole.bottom;
    final below = spaceBelow >= spaceAbove;
    // ponytail: 240 ≈ card height at 1× text; measure the card if it grows.
    final overlap = math.max(spaceAbove, spaceBelow) < 240;
    final cardTop = overlap || !below ? padding.top + 16 : hole!.bottom + 14;
    final cardBottom = overlap || below
        ? padding.bottom + 16
        : size.height - hole!.top + 14;
    final alignTop = below && !overlap;
    return Material(
      type: MaterialType.transparency,
      child: Stack(
        children: [
          Positioned.fill(
            // Swallows taps on the dimmed area (and the spotlit widget): only
            // the card buttons move the tour.
            child: AbsorbPointer(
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
              top: cardTop,
              bottom: cardBottom,
              child: AnimatedAlign(
                duration: _move,
                curve: _curve,
                alignment: alignTop
                    ? Alignment.topCenter
                    : Alignment.bottomCenter,
                child: AnimatedSlide(
                  duration: const Duration(milliseconds: 250),
                  curve: Curves.easeOut,
                  offset: _moving
                      ? Offset(0, alignTop ? -0.04 : 0.04)
                      : Offset.zero,
                  child: AnimatedOpacity(
                    duration: const Duration(milliseconds: 200),
                    opacity: _moving ? 0 : 1,
                    // The 240 estimate can be short (long copy, large
                    // text): scroll inside the space instead of overflowing.
                    child: SingleChildScrollView(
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
            ),
        ],
      ),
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
        boxShadow: const [BoxShadow(blurRadius: 24, color: Color(0x33000000))],
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(right: 8),
            child: Row(
              children: [
                Expanded(
                  child: Text(step.title, style: AppTypography.headingSM),
                ),
                Text(position, style: AppTypography.labelSM),
              ],
            ),
          ),
          const SizedBox(height: 6),
          Padding(
            padding: const EdgeInsets.only(right: 8),
            child: Text(
              step.body,
              style: AppTypography.bodyMD.copyWith(height: 1.4),
            ),
          ),
          // Wraps onto a second line on narrow screens or large text.
          OverflowBar(
            alignment: MainAxisAlignment.end,
            children: [
              TextButton(onPressed: onSkip, child: Text(tr('Bỏ qua', 'Skip'))),
              if (onBack != null)
                TextButton(onPressed: onBack, child: Text(tr('Trước', 'Back'))),
              FilledButton(
                onPressed: onNext,
                child: Text(last ? 'Xong' : tr('Tiếp', 'Next')),
              ),
            ],
          ),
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
