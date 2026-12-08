import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/app_prefs.dart';

import 'support/prefs_fakes.dart';

void main() {
  tearDown(() => AppPrefs.debugReset());

  test('prefs default to light and Vietnamese', () async {
    useMemoryPrefs();
    await AppPrefs.load();
    expect(AppPrefs.theme, AppThemeChoice.light);
    expect(AppPrefs.lang, AppLangChoice.vi);
    expect(AppPrefs.dark, isFalse);
    expect(tr('Ngôn ngữ', 'Language'), 'Ngôn ngữ');
  });

  test('setLang(en) is saved and tr returns English', () async {
    final store = useMemoryPrefs();
    await AppPrefs.setLang(AppLangChoice.en);
    expect(store.values['lang'], 'en');
    expect(tr('Ngôn ngữ', 'Language'), 'Language');

    AppPrefs.debugReset(store: store);
    await AppPrefs.load();
    expect(AppPrefs.english, isTrue);
  });

  test('setTheme(dark) is saved and AppPrefs.dark is true', () async {
    final store = useMemoryPrefs();
    await AppPrefs.setTheme(AppThemeChoice.dark);
    expect(store.values['theme'], 'dark');
    expect(AppPrefs.dark, isTrue);

    AppPrefs.debugReset(store: store);
    await AppPrefs.load();
    expect(AppPrefs.dark, isTrue);
  });

  test('system theme follows the phone brightness', () async {
    useMemoryPrefs();
    var phone = Brightness.light;
    AppPrefs.platformBrightness = () => phone;
    await AppPrefs.setTheme(AppThemeChoice.system);
    expect(AppPrefs.dark, isFalse);
    phone = Brightness.dark;
    AppPrefs.refresh();
    expect(AppPrefs.dark, isTrue);
  });

  test('an unknown saved value falls back to the default', () async {
    final store = useMemoryPrefs()
      ..values['theme'] = 'sepia'
      ..values['lang'] = 'fr';
    AppPrefs.debugReset(store: store);
    await AppPrefs.load();
    expect(AppPrefs.theme, AppThemeChoice.light);
    expect(AppPrefs.lang, AppLangChoice.vi);
  });
}
