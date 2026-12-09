import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Claims the product cannot back (docs/planning/verified-marketplace/03-claims-audit.md):
/// no screen may print them. Mirrors apps/web/lib/claims.test.ts.
final _banned = <RegExp, String>{
  RegExp(r'detection_?level', caseSensitive: false):
      'the similarity band is not a safety level',
  RegExp('kiểm tra trùng', caseSensitive: false):
      'code is compared with a reference, not with Prova assets',
  RegExp('người bán đã xác minh', caseSensitive: false):
      'sellers are not verified as a condition to list',
  RegExp(r"'Đã xác minh'\s*:"): 'an on-chain record is not a verification',
  RegExp(r"'An toàn'"): 'no scan can call a file safe',
  RegExp(r"giao dịch an toàn|làm việc an toàn|An toàn hơn|'an toàn cho"):
      'safety is not guaranteed',
  RegExp(r'Icons\.verified_rounded,\s*size: 15'):
      'an on-chain record is not a verified badge',
};

void main() {
  final files = Directory('lib')
      .listSync(recursive: true)
      .whereType<File>()
      .where((f) => f.path.endsWith('.dart'))
      .toList();

  test('claims_guard_readsTheApp', () {
    expect(files.length, greaterThan(100));
  });

  for (final MapEntry(key: pattern, value: why) in _banned.entries) {
    test('claims_neverSay ${pattern.pattern}', () {
      final hits = [
        for (final f in files)
          if (pattern.hasMatch(f.readAsStringSync())) f.path,
      ];
      expect(hits, isEmpty, reason: why);
    });
  }
}
