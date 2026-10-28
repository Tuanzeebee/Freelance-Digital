import 'package:flutter/material.dart';

import '../../../core/config/theme/app_gradients.dart';
import 'widgets/onboarding_choice_grid.dart';
import 'widgets/onboarding_grid_card.dart';
import 'widgets/onboarding_scaffold.dart';

enum OnboardingInterest {
  sourceCode('Source code\nFullstack', Icons.code_rounded),
  music('Âm nhạc', Icons.music_note_rounded),
  gameAssets('Assets game', Icons.sports_esports_rounded),
  ai('LLM / AI', Icons.psychology_rounded),
  web3('Web3', Icons.view_in_ar_rounded),
  uiUx('UI/UX', Icons.edit_rounded),
  mobileApp('Mobile App', Icons.smartphone_rounded),
  saasTemplate('SaaS Template', Icons.layers_rounded);

  const OnboardingInterest(this.label, this.icon);
  final String label;
  final IconData icon;
}

class InterestSelectionScreen extends StatefulWidget {
  const InterestSelectionScreen(
      {super.key,
      required this.onContinue,
      this.initialInterest = OnboardingInterest.sourceCode});

  final ValueChanged<OnboardingInterest> onContinue;
  final OnboardingInterest initialInterest;

  @override
  State<InterestSelectionScreen> createState() =>
      _InterestSelectionScreenState();
}

class _InterestSelectionScreenState extends State<InterestSelectionScreen> {
  late OnboardingInterest _interest = widget.initialInterest;

  @override
  void didUpdateWidget(covariant InterestSelectionScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.initialInterest != oldWidget.initialInterest) {
      _interest = widget.initialInterest;
    }
  }

  @override
  Widget build(BuildContext context) => OnboardingScaffold(
        step: 3,
        title: 'Lĩnh vực hoặc kỹ năng\nbạn quan tâm?',
        description: 'Chọn để cá nhân hóa sản phẩm, job và đề xuất AI.',
        onContinue: () => widget.onContinue(_interest),
        content: (context, scale) => OnboardingChoiceGrid(
          scale: scale,
          children: [
            for (final interest in OnboardingInterest.values)
              OnboardingGridCard(
                label: interest.label,
                icon: ExcludeSemantics(
                    child: ShaderMask(
                  shaderCallback: (interest == OnboardingInterest.music ||
                              interest == OnboardingInterest.ai
                          ? const LinearGradient(
                              colors: [Color(0xFF7733FF), Color(0xFF5038FF)])
                          : AppGradients.primary)
                      .createShader,
                  child: Icon(interest.icon,
                      size: 38 * scale, color: Colors.white),
                )),
                scale: scale,
                selected: interest == _interest,
                onTap: () => setState(() => _interest = interest),
              ),
          ],
        ),
      );
}
