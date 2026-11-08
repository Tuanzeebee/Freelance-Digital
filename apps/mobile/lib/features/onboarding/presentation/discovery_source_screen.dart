import 'package:flutter/material.dart';

import 'widgets/discovery_source_card.dart';
import 'widgets/onboarding_scaffold.dart';
import 'widgets/onboarding_choice_grid.dart';

export 'widgets/discovery_source_card.dart' show DiscoverySource;

class DiscoverySourceScreen extends StatefulWidget {
  const DiscoverySourceScreen(
      {super.key,
      required this.onContinue,
      this.initialSource = DiscoverySource.youtube});

  final ValueChanged<DiscoverySource> onContinue;
  final DiscoverySource initialSource;

  @override
  State<DiscoverySourceScreen> createState() => _DiscoverySourceScreenState();
}

class _DiscoverySourceScreenState extends State<DiscoverySourceScreen> {
  late DiscoverySource _source = widget.initialSource;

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
        title: 'Bạn biết đến Prova\nqua kênh nào?',
        description: 'Giúp chúng tôi hiểu cách bạn tìm thấy nền tảng.',
        onContinue: () => widget.onContinue(_source),
        content: (context, scale) => OnboardingChoiceGrid(
          scale: scale,
          children: [
            for (final source in DiscoverySource.values) _card(source, scale)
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
