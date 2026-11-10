import 'package:flutter/material.dart';
import 'discovery_source_icon.dart';
import 'onboarding_grid_card.dart';

enum DiscoverySource {
  youtube('YouTube'),
  tiktok('TikTok'),
  facebook('Facebook'),
  google('Google Search'),
  friends('Bạn bè giới thiệu'),
  web3('Cộng đồng Web3'),
  other('Khác');

  const DiscoverySource(this.label);
  final String label;
}

class DiscoverySourceCard extends StatelessWidget {
  const DiscoverySourceCard(
      {super.key,
      required this.source,
      required this.selected,
      required this.onTap,
      this.scale = 1});
  final DiscoverySource source;
  final bool selected;
  final VoidCallback onTap;
  final double scale;

  @override
  Widget build(BuildContext context) => OnboardingGridCard(
        label: source.label,
        icon: DiscoverySourceIcon(
          source: source,
          size: 32 * scale,
          selected: selected,
        ),
        minHeight: source == DiscoverySource.other ? 76 : 92,
        selected: selected,
        onTap: onTap,
        scale: scale,
      );
}
