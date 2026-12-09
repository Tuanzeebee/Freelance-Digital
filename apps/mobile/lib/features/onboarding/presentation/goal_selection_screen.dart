import 'package:flutter/material.dart';

import '../../../shared/widgets/store_purchase_notice.dart';
import 'widgets/onboarding_choice_grid.dart';
import 'widgets/onboarding_grid_card.dart';
import 'widgets/onboarding_icon_tile.dart';
import 'widgets/onboarding_scaffold.dart';
import '../../../core/config/app_prefs.dart';

/// Same four goals as the web and `entity.OnboardingGoals` in user-service.
enum OnboardingGoal {
  // vi-only-begin: labels are translated by the label getters below.
  smartEscrow(
    'smart_escrow',
    'Ký quỹ\nSmart Escrow',
    OnboardingGlyph.shield,
    'Smart Escrow\npayments',
  ),
  aiMatching(
    'ai_matching',
    'AI Matching\nghép cặp nhanh',
    OnboardingGlyph.brain,
    'AI Matching\nfast pairing',
  ),
  nftCopyright(
    'nft_copyright',
    'Bảo vệ quyền\nsở hữu on-chain',
    OnboardingGlyph.layers,
    'On-chain\nownership',
  ),
  instantPayout(
    'instant_payout',
    'Thanh toán\ntức thì',
    OnboardingGlyph.coins,
    'Instant\npayments',
  );

  // vi-only-end
  const OnboardingGoal(this.apiValue, this._label, this.icon, [this._labelEn]);

  /// Play build wording (ADR-055): no escrow, on-chain or payout claims.
  String get storeLabel => switch (this) {
    smartEscrow => tr('Hợp đồng\nrõ ràng', 'Clear\ncontracts'),
    aiMatching => label,
    nftCopyright => tr('Bảo vệ quyền\nsở hữu', 'Protected\nownership'),
    instantPayout => tr('Theo dõi\nthu nhập', 'Track\nincome'),
  };

  /// Value `PUT /me/onboarding` expects in `primary_goal`.
  final String apiValue;
  final String _label;
  final String? _labelEn;
  String get label => _labelEn == null ? _label : tr(_label, _labelEn);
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
    title: tr('Bạn hứng thú điều gì ở Prova?', 'What interests you in Prova?'),
    description: tr(
      'Chọn mục tiêu chính để Prova đề xuất trải nghiệm phù hợp.',
      'Pick your main goal so Prova can suggest what fits.',
    ),
    buttonLabel: tr('Hoàn tất', 'Finish'),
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
