import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'widgets/onboarding_choice_grid.dart';
import 'widgets/onboarding_grid_card.dart';
import 'widgets/onboarding_icon_tile.dart';
import 'widgets/onboarding_scaffold.dart';
import '../../../core/config/app_prefs.dart';

enum OnboardingInterest {
  // vi-only-begin: labels are translated by the label getters below.
  sourceCode('fullstack_dev', 'Source code\nFullstack', OnboardingGlyph.code),
  music('audio_music', 'Âm nhạc', OnboardingGlyph.music, 'Music'),
  gameAssets('audio_3d', 'Assets game', OnboardingGlyph.game),
  ai('ai_ml', 'LLM / AI', OnboardingGlyph.brain),
  web3('web3_blockchain', 'Web3', OnboardingGlyph.box),
  uiUx('ui_ux_design', 'UI/UX', OnboardingGlyph.design),
  mobileApp('mobile_app', 'Mobile App', OnboardingGlyph.phone),
  saasTemplate('templates_no_code', 'SaaS Template', OnboardingGlyph.layers),
  marketing(
    'digital_marketing',
    'Marketing số',
    OnboardingGlyph.megaphone,
    'Digital marketing',
  ),
  writing(
    'writing_translation',
    'Viết & dịch thuật',
    OnboardingGlyph.pen,
    'Writing & translation',
  ),
  education(
    'education_coaching',
    'Giáo dục & coaching',
    OnboardingGlyph.graduation,
    'Education & coaching',
  ),
  other('other', 'Khác', OnboardingGlyph.more, 'Other');

  // vi-only-end
  const OnboardingInterest(
    this.apiValue,
    this._label,
    this.icon, [
    this._labelEn,
  ]);

  /// Value of `entity.OnboardingDomains` in user-service.
  final String apiValue;
  final String _label;
  final String? _labelEn;
  String get label => _labelEn == null ? _label : tr(_label, _labelEn);
  final OnboardingGlyph icon;
}

class InterestSelectionScreen extends StatefulWidget {
  const InterestSelectionScreen({
    super.key,
    required this.onContinue,
    this.initialInterests = const {},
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
    title: tr(
      'Lĩnh vực hoặc kỹ năng bạn quan tâm?',
      'Which fields or skills interest you?',
    ),
    description: tr(
      'Chọn một hoặc nhiều lĩnh vực để cá nhân hóa sản phẩm, job và đề xuất AI.',
      'Pick one or more fields to tailor products, jobs and AI suggestions.',
    ),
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
