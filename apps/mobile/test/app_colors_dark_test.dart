import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/app_prefs.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_colors.dart';

import 'support/prefs_fakes.dart';

double _contrast(Color a, Color b) {
  final la = a.computeLuminance(), lb = b.computeLuminance();
  return (math.max(la, lb) + 0.05) / (math.min(la, lb) + 0.05);
}

void main() {
  setUp(useMemoryPrefs);
  tearDown(() => AppPrefs.debugReset());

  test('neutral colours switch with the theme', () async {
    expect(AppColors.surface, const Color(0xFFFFFFFF));
    expect(AppColors.textPrimary, const Color(0xFF101426));

    await AppPrefs.setTheme(AppThemeChoice.dark);
    expect(AppColors.surface, const Color(0xFF0F172A));
    expect(AppColors.surfaceSecondary, const Color(0xFF020617));
    expect(AppColors.textPrimary, const Color(0xFFF1F5F9));

    await AppPrefs.setTheme(AppThemeChoice.light);
    expect(AppColors.surface, const Color(0xFFFFFFFF));
    expect(AppColors.surfaceSecondary, const Color(0xFFF6F7FB));
  });

  test('body text keeps 4.5:1 contrast in dark', () async {
    await AppPrefs.setTheme(AppThemeChoice.dark);
    for (final ground in [AppColors.surface, AppColors.surfaceSecondary]) {
      expect(_contrast(AppColors.textPrimary, ground), greaterThan(4.5));
      expect(_contrast(AppColors.textSecondary, ground), greaterThan(4.5));
      expect(_contrast(AppColors.exploreMuted, ground), greaterThan(4.5));
    }
  });

  test('brand colours do not change', () async {
    await AppPrefs.setTheme(AppThemeChoice.dark);
    expect(AppColors.primary, const Color(0xFF0052FF));
    expect(AppColors.textOnDark, const Color(0xFFFFFFFF));
  });
}
