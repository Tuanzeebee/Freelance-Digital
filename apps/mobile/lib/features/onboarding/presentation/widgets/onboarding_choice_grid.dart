import 'package:flutter/material.dart';

/// Two equal columns, with a full-width final item when the count is odd.
class OnboardingChoiceGrid extends StatelessWidget {
  const OnboardingChoiceGrid({
    super.key,
    required this.children,
    this.scale = 1,
  });

  final List<Widget> children;
  final double scale;

  @override
  Widget build(BuildContext context) {
    final singleColumn = MediaQuery.textScalerOf(context).scale(1) > 1.35;
    final columns = singleColumn ? 1 : 2;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (int i = 0; i < children.length; i += columns) ...[
          if (i > 0) SizedBox(height: 10 * scale),
          if (singleColumn || i + 1 == children.length)
            children[i]
          else
            IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Expanded(child: children[i]),
                  SizedBox(width: 10 * scale),
                  Expanded(child: children[i + 1]),
                ],
              ),
            ),
        ],
      ],
    );
  }
}
