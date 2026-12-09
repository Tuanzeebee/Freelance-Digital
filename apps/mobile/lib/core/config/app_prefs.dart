import 'package:flutter/widgets.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Display mode picked in Settings; light by default (owner, 08/12/2026).
enum AppThemeChoice { light, dark, system }

/// App language picked in Settings; Vietnamese by default.
enum AppLangChoice { vi, en }

abstract interface class PrefsStore {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
}

/// Not secret, but flutter_secure_storage is the storage the app already has
/// (no shared_preferences dependency).
class SecurePrefsStore implements PrefsStore {
  const SecurePrefsStore();
  static const _storage = FlutterSecureStorage(
    aOptions: AndroidOptions(storageNamespace: 'prova_prefs'),
  );
  @override
  Future<String?> read(String key) => _storage.read(key: key);
  @override
  Future<void> write(String key, String value) =>
      _storage.write(key: key, value: value);
}

/// Language and display mode for the whole app (ADR-066).
///
/// App-wide on purpose: [tr] and the neutral `AppColors` read [english] and
/// [dark] without a BuildContext, and `ProvaApp` rebuilds every widget when
/// [changes] fires.
abstract final class AppPrefs {
  static PrefsStore store = const SecurePrefsStore();

  /// The phone's brightness, for [AppThemeChoice.system].
  static Brightness Function() platformBrightness = _phoneBrightness;
  static Brightness _phoneBrightness() =>
      WidgetsBinding.instance.platformDispatcher.platformBrightness;

  static final _changes = _Changes();
  static Listenable get changes => _changes;

  static AppThemeChoice _theme = AppThemeChoice.light;
  static AppLangChoice _lang = AppLangChoice.vi;
  static AppThemeChoice get theme => _theme;
  static AppLangChoice get lang => _lang;

  /// Resolved values, cached: `AppColors` reads [dark] on every colour.
  static bool dark = false;
  static bool english = false;

  static Future<void> load() async {
    try {
      _theme = _parse(AppThemeChoice.values, await store.read('theme'), _theme);
      _lang = _parse(AppLangChoice.values, await store.read('lang'), _lang);
    } on Object {
      // Unreadable storage keeps the defaults.
    }
    refresh();
  }

  static Future<void> setTheme(AppThemeChoice value) async {
    _theme = value;
    refresh();
    await _save('theme', value.name);
  }

  static Future<void> setLang(AppLangChoice value) async {
    _lang = value;
    refresh();
    await _save('lang', value.name);
  }

  /// Re-resolves [dark]/[english]; also called when the phone's brightness
  /// changes.
  static void refresh() {
    final nextDark = switch (_theme) {
      AppThemeChoice.light => false,
      AppThemeChoice.dark => true,
      AppThemeChoice.system => platformBrightness() == Brightness.dark,
    };
    final nextEnglish = _lang == AppLangChoice.en;
    if (nextDark == dark && nextEnglish == english) return;
    dark = nextDark;
    english = nextEnglish;
    _changes.fire();
  }

  static Future<void> _save(String key, String value) async {
    try {
      await store.write(key, value);
    } on Object {
      // Not saved: the choice still holds until the app closes.
    }
  }

  static T _parse<T extends Enum>(List<T> values, String? raw, T fallback) =>
      values.where((v) => v.name == raw).firstOrNull ?? fallback;

  @visibleForTesting
  static void debugReset({PrefsStore store = const SecurePrefsStore()}) {
    AppPrefs.store = store;
    platformBrightness = _phoneBrightness;
    _theme = AppThemeChoice.light;
    _lang = AppLangChoice.vi;
    dark = false;
    english = false;
  }
}

class _Changes extends ChangeNotifier {
  void fire() => notifyListeners();
}

/// Vietnamese or English text for the current language.
String tr(String vi, String en) => AppPrefs.english ? en : vi;
