import 'package:flutter/material.dart';

import 'widgets/discovery_source_card.dart';
import 'widgets/onboarding_scaffold.dart';
import 'widgets/onboarding_choice_grid.dart';
import '../../../core/config/app_prefs.dart';

export 'widgets/discovery_source_card.dart' show DiscoverySource;

class DiscoverySourceScreen extends StatefulWidget {
  const DiscoverySourceScreen({
    super.key,
    required this.onContinue,
    this.initialSource,
  });

  final ValueChanged<DiscoverySource> onContinue;
  final DiscoverySource? initialSource;

  @override
  State<DiscoverySourceScreen> createState() => _DiscoverySourceScreenState();
}

class _DiscoverySourceScreenState extends State<DiscoverySourceScreen> {
  late DiscoverySource? _source = widget.initialSource;

  @override
  void didUpdateWidget(covariant DiscoverySourceScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.initialSource != oldWidget.initialSource) {
      _source = widget.initialSource;
    }
  }

  @override
  Widget build(BuildContext context) => OnboardingScaffold(
    step: 2,
    title: tr(
      'Bạn biết đến Prova qua kênh nào?',
      'How did you hear about Prova?',
    ),
    description: tr(
      'Giúp chúng tôi hiểu cách bạn tìm thấy nền tảng.',
      'Help us understand how you found the platform.',
    ),
    onContinue: _source == null
        ? null
        // Read at tap time: a tap right after choosing sends that choice.
        : () => widget.onContinue(_source!),
    content: (context, scale) => OnboardingChoiceGrid(
      scale: scale,
      children: [
        for (final source in DiscoverySource.values) _card(source, scale),
      ],
    ),
  );

  Widget _card(DiscoverySource source, double scale) => DiscoverySourceCard(
    source: source,
    selected: source == _source,
    scale: scale,
    onTap: () => setState(() => _source = source),
  );
}
