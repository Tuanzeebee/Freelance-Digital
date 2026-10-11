import 'package:flutter/material.dart';

/// Circular welcome indicators, with the current page highlighted in blue.
class PaginationDots extends StatelessWidget {
  const PaginationDots({
    super.key,
    required this.count,
    required this.activeIndex,
    this.scale = 1,
  });

  final int count;
  final int activeIndex;
  final double scale;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: List<Widget>.generate(count, (int i) {
        final bool active = i == activeIndex;
        return AnimatedContainer(
          duration: const Duration(milliseconds: 200),
          margin: EdgeInsets.symmetric(horizontal: 6 * scale),
          width: 9 * scale,
          height: 9 * scale,
          decoration: BoxDecoration(
            color: active ? const Color(0xFF439CFF) : const Color(0xFF526383),
            shape: BoxShape.circle,
          ),
        );
      }),
    );
  }
}
