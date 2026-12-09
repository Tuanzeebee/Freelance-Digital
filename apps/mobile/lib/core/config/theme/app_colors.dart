import 'package:flutter/services.dart';

import '../app_prefs.dart';

/// Color palette for Prova.
///
/// Tokens are documented in `apps/mobile/DESIGN.md`.
/// Add a new color here (and to the design doc) before using it in a widget.
///
/// Neutrals (surfaces, text, borders) are getters with a light and a Navy
/// Prova dark value (ADR-066): they follow [AppPrefs.dark], so they cannot be
/// used in `const` expressions. Brand and semantic colours stay `const`.
class AppColors {
  AppColors._();

  // ── Primary ────────────────────────────────────────
  static const Color darkBgStart = Color(0xFF020617);
  static const Color darkBgMid = Color(0xFF07113A);
  static const Color darkBgEnd = Color(0xFF030712);
  static const Color walletNavy = Color(0xFF062B65);

  static const Color brandCobalt = Color(0xFF0052FF);
  static const Color brandCobaltLight = Color(0xFF3B82F6);
  static const Color brandCobaltVibrant = Color(0xFF60A5FA);
  static const Color brandCobaltCyan = Color(0xFF38BDF8);
  static const Color brandCobaltDeep = Color(0xFF1D4ED8);

  static const Color primary = brandCobalt;
  static const Color secondary = brandCobaltLight;
  static const Color aiAccent = Color(0xFF6842F5);

  /// Template web accent (marketplace covers); sky between cobalt and cyan.
  static const Color sky = Color(0xFF0284C7);
  static Color get aiSurface =>
      AppPrefs.dark ? const Color(0xFF1E1A3A) : const Color(0xFFF1EEFE);

  // Function groups in the More menu, paired with a tint of the same ink.
  static const Color utilityGreen = Color(0xFF12917A);
  static const Color utilityAmber = Color(0xFFA65620);
  static const Color utilityRose = Color(0xFFC94467);

  // ── Gradient stops ─────────────────────────────────
  static const Color gradientStart = brandCobalt;
  static const Color gradientEnd = brandCobaltCyan;

  static const Color gradientDarkStart = Color(0xFF0A2540);
  static const Color gradientDarkMid = Color(0xFF0F172A);
  static const Color gradientDarkEnd = Color(0xFF1E293B);

  // ── Background / Surface ───────────────────────────
  static const Color backgroundDark = darkBgStart;
  static Color get backgroundLight =>
      AppPrefs.dark ? const Color(0xFF020617) : const Color(0xFFFFFFFF);
  static Color get surface =>
      AppPrefs.dark ? const Color(0xFF0F172A) : const Color(0xFFFFFFFF);
  static Color get surfaceSecondary =>
      AppPrefs.dark ? const Color(0xFF020617) : const Color(0xFFF6F7FB);

  // Quiet Explore ground; separate from the original header artwork.
  static Color get exploreCanvas =>
      AppPrefs.dark ? const Color(0xFF020617) : const Color(0xFFF5F8FD);
  static Color get exploreAmbientTop =>
      AppPrefs.dark ? const Color(0xFF0A1433) : const Color(0xFFE7F0FF);
  static Color get exploreAmbientBottom =>
      AppPrefs.dark ? const Color(0xFF061226) : const Color(0xFFEDF7FC);
  static Color get exploreRibbon =>
      AppPrefs.dark ? const Color(0xFF1E3A6E) : const Color(0xFFB4CEF5);
  static Color get exploreMuted =>
      AppPrefs.dark ? const Color(0xFF94A3B8) : const Color(0xFF5D687A);
  static Color get exploreBorder =>
      AppPrefs.dark ? const Color(0xFF1E293B) : const Color(0xFFE0E5ED);
  static Color get exploreSelected =>
      AppPrefs.dark ? const Color(0xFF10204A) : const Color(0xFFE9F0FF);

  // ── Semantic ───────────────────────────────────────
  static const Color success = Color(0xFF19C37D);
  static const Color warning = Color(0xFFFFB020);
  static const Color error = Color(0xFFEF4444);
  static const Color info = Color(0xFF3B5BFF);

  // ── Text ───────────────────────────────────────────
  static Color get textPrimary =>
      AppPrefs.dark ? const Color(0xFFF1F5F9) : const Color(0xFF101426);
  static Color get textSecondary =>
      AppPrefs.dark ? const Color(0xFF94A3B8) : const Color(0xFF6B7280);
  static Color get textHint =>
      AppPrefs.dark ? const Color(0xFF64748B) : const Color(0xFFB0B7C3);
  static const Color textOnDark = Color(0xFFFFFFFF);

  /// Text on a surface that stays white in dark mode (the hero's button).
  static const Color textOnLight = Color(0xFF101426);
  static const Color textOnDarkSub = Color(0xFFB8C0E0);
  static const Color textPrimaryDark = Color(0xFFFFFFFF);
  static const Color textSecondaryDark = Color(0xFFCBD5E1);
  static const Color textMutedDark = Color(0xFF94A3B8);

  /// Status bar icons for pages on the plain surface: dark icons on the light
  /// page, light icons on the dark page.
  static SystemUiOverlayStyle get statusBarStyle =>
      AppPrefs.dark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark;

  /// A screen's own light tint and its dark-mode pair (badges, chips, panels
  /// measured from reference images).
  static Color tone(Color light, Color dark) => AppPrefs.dark ? dark : light;

  /// Navy text some screens use instead of [textPrimary] (inbox, settings).
  static Color get inkNavy =>
      AppPrefs.dark ? const Color(0xFFF1F5F9) : const Color(0xFF07113A);
  static Color get inkDeep =>
      AppPrefs.dark ? const Color(0xFFF1F5F9) : const Color(0xFF0A2540);

  // ── Border / Divider ───────────────────────────────
  static Color get border =>
      AppPrefs.dark ? const Color(0xFF1E293B) : const Color(0xFFE5E7EB);
  static Color get borderSoft =>
      AppPrefs.dark ? const Color(0xFF172033) : const Color(0xFFEEF2F7);
  static const Color borderFocus = Color(0xFF3B5BFF);
  static Color get divider =>
      AppPrefs.dark ? const Color(0xFF1E293B) : const Color(0xFFF0F1F5);

  // ── Matching score (AI matching list) ──────────────
  static const Color matchHigh = Color(0xFF19C37D); // >= 95
  static const Color matchMid = Color(0xFF3B5BFF); // 80-94
  static const Color matchLow = Color(0xFFFFB020); // < 80

  // ── Verified badge ─────────────────────────────────
  static const Color verified = Color(0xFF19C37D);
  static Color get verifiedBg =>
      AppPrefs.dark ? const Color(0xFF0B2E22) : const Color(0xFFECFDF5);

  // ── Overlay ────────────────────────────────────────
  static const Color overlay = Color(0x66000000);

  /// Returns the appropriate match-score color for `percent` (0-100).
  static Color matchScoreColor(int percent) {
    if (percent >= 95) return matchHigh;
    if (percent >= 80) return matchMid;
    return matchLow;
  }
}
