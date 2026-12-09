import '../config/app_prefs.dart';

String _two(int n) => n.toString().padLeft(2, '0');

/// `1490000` → `1.490.000đ`. Money is VND only (ADR-011).
String formatVnd(int amount) =>
    '${amount.toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => '.')}đ'; // vi-only: currency sign

/// `13/11/2026`.
String formatDate(DateTime d) => '${_two(d.day)}/${_two(d.month)}/${d.year}';

/// `13/11 14:05`.
String formatDayTime(DateTime d) =>
    '${_two(d.day)}/${_two(d.month)} ${_two(d.hour)}:${_two(d.minute)}';

/// `13/11/2026 14:05`.
String formatDateTime(DateTime d) =>
    '${formatDate(d)} ${_two(d.hour)}:${_two(d.minute)}';

/// Payment countdown: `14:52`, or `1:04:09` past an hour; never negative.
String formatCountdown(Duration left) {
  final s = left.isNegative ? 0 : left.inSeconds;
  final h = s ~/ 3600, m = (s % 3600) ~/ 60, sec = _two(s % 60);
  return h > 0 ? '$h:${_two(m)}:$sec' : '$m:$sec';
}

/// Coarse time left in words: `4 ngày 20 giờ`, `3 giờ 12 phút`, `8 phút`.
String formatRemaining(Duration left) {
  if (left.inMinutes < 1) return tr('dưới 1 phút', 'under 1 minute');
  final d = left.inDays, h = left.inHours % 24, m = left.inMinutes % 60;
  if (d > 0) {
    return h > 0
        ? tr('$d ngày $h giờ', '$d days $h hours')
        : tr('$d ngày', '$d days');
  }
  if (left.inHours == 0) return tr('$m phút', '$m minutes');
  return m > 0
      ? tr('${left.inHours} giờ $m phút', '${left.inHours} hours $m minutes')
      : tr('${left.inHours} giờ', '${left.inHours} hours');
}

/// `0x9f3c41d27ab08e55c1` → `0x9f3c…55c1`.
String shortHash(String hash) => hash.length <= 12
    ? hash
    : '${hash.substring(0, 6)}…${hash.substring(hash.length - 4)}';

/// Lower case without Vietnamese marks, for search and NAPAS names.
String foldVietnamese(String text) {
  var value = text.toLowerCase();
  // vi-only-begin: Vietnamese letters to fold, not text.
  const accents = [
    'àáảãạăằắẳẵặâầấẩẫậ',
    'èéẻẽẹêềếểễệ',
    'ìíỉĩị',
    'òóỏõọôồốổỗộơờớởỡợ',
    'ùúủũụưừứửữự',
    'ỳýỷỹỵ',
    'đ',
  ];
  // vi-only-end
  const letters = ['a', 'e', 'i', 'o', 'u', 'y', 'd'];
  for (var i = 0; i < accents.length; i++) {
    value = value.replaceAll(RegExp('[${accents[i]}]'), letters[i]);
  }
  return value;
}
