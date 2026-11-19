import 'package:flutter/material.dart';

import '../../../shared/widgets/store_purchase_notice.dart';
import 'widgets/onboarding_choice_grid.dart';
import 'widgets/onboarding_grid_card.dart';
import 'widgets/onboarding_icon_tile.dart';
import 'widgets/onboarding_scaffold.dart';

/// Same four goals as the web and `entity.OnboardingGoals` in user-service.
enum OnboardingGoal {
  smartEscrow('smart_escrow', 'Ký quỹ\nSmart Escrow', OnboardingGlyph.shield),
  aiMatching(
    'ai_matching',
    'AI Matching\nghép cặp nhanh',
    OnboardingGlyph.brain,
  ),
  nftCopyright(
    'nft_copyright',
    'Bảo vệ quyền\nsở hữu on-chain',
    OnboardingGlyph.layers,
  ),
  instantPayout('instant_payout', 'Thanh toán\ntức thì', OnboardingGlyph.coins);

  const OnboardingGoal(this.apiValue, this.label, this.icon);

  /// Play build wording (ADR-055): no escrow, on-chain or payout claims.
  String get storeLabel => switch (this) {
    smartEscrow => 'Hợp đồng\nrõ ràng',
    aiMatching => label,
    nftCopyright => 'Bảo vệ quyền\nsở hữu',
    instantPayout => 'Theo dõi\nthu nhập',
  };

  /// Value `PUT /me/onboarding` expects in `primary_goal`.
  final String apiValue;
  final String label;
  final OnboardingGlyph icon;
}

class GoalSelectionScreen extends StatefulWidget {
  const GoalSelectionScreen({
    super.key,
    required this.onComplete,
    this.initialGoal,
  });

  final ValueChanged<OnboardingGoal> onComplete;
  final OnboardingGoal? initialGoal;

  @override
  State<GoalSelectionScreen> createState() => _GoalSelectionScreenState();
}

class _GoalSelectionScreenState extends State<GoalSelectionScreen> {
  late OnboardingGoal? _goal = widget.initialGoal;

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
    description: 'Chọn mục tiêu chính để Prova đề xuất trải nghiệm phù hợp.',
    buttonLabel: 'Hoàn tất',
    onContinue: _goal == null
        ? null
        // Read at tap time: a tap right after choosing sends that choice.
        : () => widget.onComplete(_goal!),
    content: (context, scale) => OnboardingChoiceGrid(
      scale: scale,
      children: [
        for (final goal in OnboardingGoal.values)
          OnboardingGridCard(
            label: storeBuildOf(context) ? goal.storeLabel : goal.label,
            icon: goal.icon.image(
              34 * scale,
              OnboardingIconTile.foreground(goal == _goal),
            ),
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
