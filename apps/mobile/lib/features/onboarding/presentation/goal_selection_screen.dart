import 'package:flutter/material.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_gradients.dart';
import '../../../core/config/theme/app_typography.dart';
import 'widgets/onboarding_choice_grid.dart';
import 'widgets/onboarding_grid_card.dart';
import 'widgets/onboarding_scaffold.dart';

enum OnboardingGoal {
  buySourceCode('Mua source code', Icons.shopping_cart_rounded),
  sellDigitalAssets('Bán sản phẩm số', Icons.sell_rounded),
  hireFreelancer('Thuê freelancer', Icons.person_rounded),
  freelanceJobs('Nhận job freelance', Icons.description_rounded),
  registerOwnership('Đăng ký quyền\nsở hữu on-chain', Icons.hexagon_outlined),
  trackPortfolio('Theo dõi portfolio\non-chain', Icons.link_rounded);

  const OnboardingGoal(this.label, this.icon);
  final String label;
  final IconData icon;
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
        titleFontSize: 24,
        description:
            'Chọn mục tiêu chính để Prova đề xuất trải nghiệm phù hợp.',
        buttonLabel: 'Hoàn tất',
        onContinue: () => widget.onComplete(_goal),
        content: (context, scale) => OnboardingChoiceGrid(
          scale: scale,
          children: [
            for (final goal in OnboardingGoal.values)
              ConstrainedBox(
                constraints: BoxConstraints(minHeight: 107 * scale),
                child: OnboardingGridCard(
                  label: goal.label,
                  icon: _GoalIcon(goal: goal, size: 44 * scale),
                  selected: goal == _goal,
                  onTap: () => setState(() => _goal = goal),
                  scale: scale,
                ),
              ),
          ],
        ),
      );
}

class _GoalIcon extends StatelessWidget {
  const _GoalIcon({required this.goal, required this.size});

  final OnboardingGoal goal;
  final double size;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
        child: SizedBox.square(
          dimension: size,
          child: goal == OnboardingGoal.registerOwnership
              ? Stack(alignment: Alignment.center, children: [
                  Icon(goal.icon, size: size, color: AppColors.primary),
                  Text('NFT',
                      textScaler: TextScaler.noScaling,
                      style: AppTypography.labelLG.copyWith(
                          color: AppColors.primary,
                          fontSize: size * 0.27,
                          fontWeight: FontWeight.w800)),
                ])
              : ShaderMask(
                  shaderCallback: (goal == OnboardingGoal.hireFreelancer
                          ? const LinearGradient(
                              colors: [Color(0xFF7733FF), Color(0xFF5038FF)])
                          : AppGradients.primary)
                      .createShader,
                  child: Icon(goal.icon, size: size, color: Colors.white),
                ),
        ),
      );
}
