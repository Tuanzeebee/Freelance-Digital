import 'package:flutter/material.dart';

/// Color palette for FDASmart.
///
/// Tokens are sourced from `DESIGNMobile.md` (single source of truth).
/// Do NOT add new colors here without updating the design doc first.
class AppColors {
  AppColors._();

  // ── Primary ────────────────────────────────────────
  static const Color darkBgStart = Color(0xFF020617);
  static const Color darkBgMid = Color(0xFF07113A);
  static const Color darkBgEnd = Color(0xFF030712);

  static const Color primaryBlue = Color(0xFF4F46E5);
  static const Color primaryPurple = Color(0xFF6D5DFF);
  static const Color electricPurple = Color(0xFF8B5CF6);
  static const Color magenta = Color(0xFFD946EF);
  static const Color violet = Color(0xFF7C3AED);

  static const Color primary = primaryBlue;
  static const Color secondary = primaryPurple;

  // ── Gradient stops ─────────────────────────────────
  static const Color gradientStart = primaryBlue;
  static const Color gradientEnd = magenta;

  static const Color gradientDarkStart = Color(0xFF090B2F);
  static const Color gradientDarkMid = Color(0xFF10145A);
  static const Color gradientDarkEnd = Color(0xFF20106B);

  // ── Background / Surface ───────────────────────────
  static const Color backgroundDark = darkBgStart;
  static const Color backgroundLight = Color(0xFFFFFFFF);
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
  static const Color textPrimaryDark = Color(0xFFFFFFFF);
  static const Color textSecondaryDark = Color(0xFFCBD5E1);
  static const Color textMutedDark = Color(0xFF94A3B8);

  // ── Border / Divider ───────────────────────────────
  static const Color border = Color(0xFFE5E7EB);
  static const Color borderSoft = Color(0xFFEEF2F7);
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
