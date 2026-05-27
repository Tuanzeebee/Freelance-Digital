import 'package:flutter/material.dart';

/// Color palette for FDASmart.
///
/// Tokens are sourced from `DESIGNMobile.md` (single source of truth).
/// Do NOT add new colors here without updating the design doc first.
class AppColors {
  AppColors._();

  // ── Primary ────────────────────────────────────────
  static const Color primary = Color(0xFF3B5BFF); // Electric blue
  static const Color secondary = Color(0xFF8A4DFF); // Violet

  // ── Gradient stops ─────────────────────────────────
  static const Color gradientStart = Color(0xFF3B5BFF);
  static const Color gradientEnd = Color(0xFF8A4DFF);

  static const Color gradientDarkStart = Color(0xFF1A1F5E);
  static const Color gradientDarkEnd = Color(0xFF2D1B69);

  // ── Background / Surface ───────────────────────────
  static const Color backgroundDark = Color(0xFF070B2D);
  static const Color backgroundLight = Color(0xFFF6F7FB);
  static const Color surface = Color(0xFFFFFFFF);
  static const Color surfaceSecondary = Color(0xFFF6F7FB);

  // ── Semantic ───────────────────────────────────────
  static const Color success = Color(0xFF19C37D);
  static const Color warning = Color(0xFFFFB020);
  static const Color error = Color(0xFFEF4444);
  static const Color info = Color(0xFF3B5BFF);

  // ── Text ───────────────────────────────────────────
  static const Color textPrimary = Color(0xFF101426);
  static const Color textSecondary = Color(0xFF6B7280);
  static const Color textHint = Color(0xFFB0B7C3);
  static const Color textOnDark = Color(0xFFFFFFFF);
  static const Color textOnDarkSub = Color(0xFFB8C0E0);

  // ── Border / Divider ───────────────────────────────
  static const Color border = Color(0xFFE5E7EB);
  static const Color borderFocus = Color(0xFF3B5BFF);
  static const Color divider = Color(0xFFF0F1F5);

  // ── Matching score (AI matching list) ──────────────
  static const Color matchHigh = Color(0xFF19C37D); // >= 95
  static const Color matchMid = Color(0xFF3B5BFF); // 80-94
  static const Color matchLow = Color(0xFFFFB020); // < 80

  // ── Verified badge ─────────────────────────────────
  static const Color verified = Color(0xFF19C37D);
  static const Color verifiedBg = Color(0xFFECFDF5);

  // ── Overlay ────────────────────────────────────────
  static const Color overlay = Color(0x66000000);

  /// Returns the appropriate match-score color for `percent` (0-100).
  static Color matchScoreColor(int percent) {
    if (percent >= 95) return matchHigh;
    if (percent >= 80) return matchMid;
    return matchLow;
  }
}
