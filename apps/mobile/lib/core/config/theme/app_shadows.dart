import 'package:flutter/material.dart';

/// Elevation shadows. Documented in `apps/mobile/DESIGN.md`.
class AppShadows {
  AppShadows._();

  /// Standard soft shadow used on light cards.
  static final List<BoxShadow> card = <BoxShadow>[
    BoxShadow(
      color: const Color(0xFF101426).withValues(alpha: 0.06),
      blurRadius: 12,
      offset: const Offset(0, 4),
    ),
  ];

  /// Stronger shadow with primary tint, used on hovered/active cards.
  static final List<BoxShadow> cardElevated = <BoxShadow>[
    BoxShadow(
      color: const Color(0xFF3B5BFF).withValues(alpha: 0.12),
      blurRadius: 20,
      offset: const Offset(0, 6),
    ),
  ];

  /// Glow under primary gradient buttons.
  static final List<BoxShadow> button = <BoxShadow>[
    BoxShadow(
      color: const Color(0xFF3B5BFF).withValues(alpha: 0.30),
      blurRadius: 16,
      offset: const Offset(0, 6),
    ),
  ];

  /// Cobalt blue glow under NFT hexagon.
  static final List<BoxShadow> nftGlow = <BoxShadow>[
    BoxShadow(
      color: const Color(0xFF0052FF).withValues(alpha: 0.50),
      blurRadius: 30,
      spreadRadius: 5,
    ),
  ];
}
