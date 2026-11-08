import 'package:flutter/material.dart';

/// Two equal columns with content-driven row heights for large text.
class OnboardingChoiceGrid extends StatelessWidget {
  const OnboardingChoiceGrid(
      {super.key, required this.children, this.scale = 1});

  final List<Widget> children;
  final double scale;

  @override
  Widget build(BuildContext context) => Column(children: [
        for (int i = 0; i < children.length; i += 2)
          Padding(
            padding: EdgeInsets.only(bottom: 8 * scale),
            child: IntrinsicHeight(
                child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Expanded(child: children[i]),
                SizedBox(width: 8 * scale),
                Expanded(
                    child: i + 1 < children.length
                        ? children[i + 1]
                        : const SizedBox.shrink()),
              ],
            )),
          ),
      ]);
}
