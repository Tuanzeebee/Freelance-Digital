import 'package:flutter/widgets.dart';

/// Border-radius scale. Documented in `apps/mobile/DESIGN.md`.
class AppRadius {
  AppRadius._();

  static const double xs = 6;
  static const double sm = 8;
  static const double md = 12;
  static const double lg = 16;
  static const double xl = 20;
  static const double xxl = 24;
  static const double pill = 100;

  static final BorderRadius cardSM = BorderRadius.circular(md);
  static final BorderRadius cardMD = BorderRadius.circular(lg);
  static final BorderRadius cardLG = BorderRadius.circular(xl);
  static final BorderRadius button = BorderRadius.circular(pill);
  static final BorderRadius chip = BorderRadius.circular(pill);
  static final BorderRadius badge = BorderRadius.circular(pill);
  static final BorderRadius input = BorderRadius.circular(10);
  static final BorderRadius avatar = BorderRadius.circular(pill);
}
