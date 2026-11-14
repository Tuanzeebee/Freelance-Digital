import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'widgets/onboarding_choice_grid.dart';
import 'widgets/onboarding_grid_card.dart';
import 'widgets/onboarding_icon_tile.dart';
import 'widgets/onboarding_scaffold.dart';

enum OnboardingInterest {
  sourceCode('fullstack_dev', 'Source code\nFullstack', OnboardingGlyph.code),
  music('audio_music', 'Âm nhạc', OnboardingGlyph.music),
  gameAssets('audio_3d', 'Assets game', OnboardingGlyph.game),
  ai('ai_ml', 'LLM / AI', OnboardingGlyph.brain),
  web3('web3_blockchain', 'Web3', OnboardingGlyph.box),
  uiUx('ui_ux_design', 'UI/UX', OnboardingGlyph.design),
  mobileApp('mobile_app', 'Mobile App', OnboardingGlyph.phone),
  saasTemplate('templates_no_code', 'SaaS Template', OnboardingGlyph.layers),
  marketing('digital_marketing', 'Marketing số', OnboardingGlyph.megaphone),
  writing('writing_translation', 'Viết & dịch thuật', OnboardingGlyph.pen),
  education(
    'education_coaching',
    'Giáo dục & coaching',
    OnboardingGlyph.graduation,
  ),
  other('other', 'Khác', OnboardingGlyph.more);

  const OnboardingInterest(this.apiValue, this.label, this.icon);

  /// Value of `entity.OnboardingDomains` in user-service.
  final String apiValue;
  final String label;
  final OnboardingGlyph icon;
}

class InterestSelectionScreen extends StatefulWidget {
  const InterestSelectionScreen({
    super.key,
    required this.onContinue,
    this.initialInterests = const {OnboardingInterest.sourceCode},
  });

  final ValueChanged<Set<OnboardingInterest>> onContinue;
  final Set<OnboardingInterest> initialInterests;

  @override
  State<InterestSelectionScreen> createState() =>
      _InterestSelectionScreenState();
}

class _InterestSelectionScreenState extends State<InterestSelectionScreen> {
  late Set<OnboardingInterest> _interests = {...widget.initialInterests};

  @override
  void didUpdateWidget(covariant InterestSelectionScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!setEquals(widget.initialInterests, oldWidget.initialInterests)) {
      _interests = {...widget.initialInterests};
    }
  }

  @override
  Widget build(BuildContext context) => OnboardingScaffold(
    step: 3,
    title: 'Lĩnh vực hoặc kỹ năng bạn quan tâm?',
    description:
        'Chọn một hoặc nhiều lĩnh vực để cá nhân hóa sản phẩm, job và đề xuất AI.',
    onContinue: _interests.isEmpty
        ? null
        : () => widget.onContinue(Set.unmodifiable(_interests)),
    content: (context, scale) => OnboardingChoiceGrid(
      scale: scale,
      children: [
        for (final interest in OnboardingInterest.values)
          OnboardingGridCard(
            label: interest.label,
            icon: interest.icon.image(
              31 * scale,
              OnboardingIconTile.foreground(_interests.contains(interest)),
            ),
            scale: scale,
            selected: _interests.contains(interest),
            multiple: true,
            onTap: () => setState(() {
              if (!_interests.remove(interest)) _interests.add(interest);
            }),
          ),
      ],
    ),
  );
}
