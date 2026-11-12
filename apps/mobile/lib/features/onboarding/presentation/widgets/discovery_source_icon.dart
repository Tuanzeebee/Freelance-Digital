import 'package:flutter/material.dart';

import 'discovery_source_card.dart' show DiscoverySource;
import 'onboarding_icon_tile.dart';

class DiscoverySourceIcon extends StatelessWidget {
  const DiscoverySourceIcon({
    super.key,
    required this.source,
    required this.size,
    required this.selected,
  });

  final DiscoverySource source;
  final double size;
  final bool selected;

  @override
  Widget build(BuildContext context) {
    final glyph = switch (source) {
      DiscoverySource.friends => OnboardingGlyph.users,
      DiscoverySource.web3 => OnboardingGlyph.network,
      DiscoverySource.other => OnboardingGlyph.more,
      _ => null,
    };
    return glyph?.image(size, OnboardingIconTile.foreground(selected)) ??
        Image.asset(
          'assets/images/onboarding/${source.name}.png',
          width: size,
          height: size,
          excludeFromSemantics: true,
        );
  }
}
