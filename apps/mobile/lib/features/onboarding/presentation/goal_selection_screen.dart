import 'package:flutter/material.dart';

import 'widgets/onboarding_choice_grid.dart';
import 'widgets/onboarding_grid_card.dart';
import 'widgets/onboarding_icon_tile.dart';
import 'widgets/onboarding_scaffold.dart';

enum OnboardingGoal {
  buySourceCode('Mua source code', OnboardingGlyph.cart),
  sellDigitalAssets('Bán sản phẩm số', OnboardingGlyph.store),
  hireFreelancer('Thuê freelancer', OnboardingGlyph.users),
  freelanceJobs('Nhận job freelance', OnboardingGlyph.briefcase),
  registerOwnership('Đăng ký quyền\nsở hữu on-chain', OnboardingGlyph.shield),
  trackPortfolio('Theo dõi portfolio\non-chain', OnboardingGlyph.chart);

  const OnboardingGoal(this.label, this.icon);
  final String label;
  final OnboardingGlyph icon;
}

class GoalSelectionScreen extends StatefulWidget {
  const GoalSelectionScreen(
      {super.key,
      required this.onComplete,
      this.initialGoal = OnboardingGoal.buySourceCode});

  final ValueChanged<OnboardingGoal> onComplete;
  final OnboardingGoal initialGoal;

  @override
  State<GoalSelectionScreen> createState() => _GoalSelectionScreenState();
}

class _GoalSelectionScreenState extends State<GoalSelectionScreen> {
  late OnboardingGoal _goal = widget.initialGoal;

  @override
  void didUpdateWidget(covariant GoalSelectionScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.initialGoal != oldWidget.initialGoal) {
      _goal = widget.initialGoal;
    }
  }

  @override
  Widget build(BuildContext context) => OnboardingScaffold(
        step: 4,
        title: 'Bạn hứng thú điều gì ở Prova?',
        description:
            'Chọn mục tiêu chính để Prova đề xuất trải nghiệm phù hợp.',
        buttonLabel: 'Hoàn tất',
        onContinue: () => widget.onComplete(_goal),
        content: (context, scale) => OnboardingChoiceGrid(
          scale: scale,
          children: [
            for (final goal in OnboardingGoal.values)
              OnboardingGridCard(
                label: goal.label,
                icon: goal.icon.image(
                    34 * scale, OnboardingIconTile.foreground(goal == _goal)),
                selected: goal == _goal,
                onTap: () => setState(() => _goal = goal),
                scale: scale,
                horizontal: false,
                minHeight: 123,
              ),
          ],
        ),
      );
}
