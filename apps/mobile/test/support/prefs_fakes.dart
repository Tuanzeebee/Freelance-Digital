import 'package:freelance_digital_mobile/core/config/app_prefs.dart';

class MemoryPrefsStore implements PrefsStore {
  final values = <String, String>{};
  @override
  Future<String?> read(String key) async => values[key];
  @override
  Future<void> write(String key, String value) async => values[key] = value;
}

/// Fresh defaults backed by memory; returns the store.
MemoryPrefsStore useMemoryPrefs() {
  final store = MemoryPrefsStore();
  AppPrefs.debugReset(store: store);
  return store;
}
