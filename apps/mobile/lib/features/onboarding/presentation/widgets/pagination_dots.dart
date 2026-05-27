import 'package:flutter/material.dart';

/// Three pagination dots used at the bottom of the onboarding screen. The
/// active dot is wider and fully opaque white; the others are smaller and
/// translucent.
class PaginationDots extends StatelessWidget {
  const PaginationDots({
    super.key,
    required this.count,
    required this.activeIndex,
  });

  final int count;
  final int activeIndex;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: List<Widget>.generate(count, (int i) {
        final bool active = i == activeIndex;
        return AnimatedContainer(
          duration: const Duration(milliseconds: 200),
          margin: const EdgeInsets.symmetric(horizontal: 3),
          width: active ? 20 : 6,
          height: 6,
          decoration: BoxDecoration(
            color: Colors.white.withValues(alpha: active ? 1.0 : 0.32),
            borderRadius: BorderRadius.circular(3),
          ),
        );
      }),
    );
  }
}
