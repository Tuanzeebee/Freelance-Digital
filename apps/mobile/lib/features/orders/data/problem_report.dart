import '../../../shared/media/open_file.dart' show PickedFile;
import 'orders_preview.dart';
import 'orders_store.dart';
import '../../../core/config/app_prefs.dart';

/// Rules of the problem report (ADR-053, web `DisputeForm` and `lib/cases.ts`).
List<(String, String)> get disputeCategories => [
  ('not_as_described', tr('Không đúng mô tả', 'Not as described')),
  ('not_working', tr('Không chạy được', 'Does not run')),
  ('missing_files', tr('Thiếu file', 'Missing files')),
  (
    'corrupted_file',
    tr('File hỏng, không mở được', 'Broken file, cannot open'),
  ),
  ('malware', tr('Chứa mã độc', 'Contains malware')),
  ('license_issue', tr('Sai giấy phép sử dụng', 'Wrong license')),
  ('other', tr('Lý do khác về gói đã nhận', 'Other issue with the package')),
];

const reasonMin = 10, reasonMax = 2000;
const maxEvidenceFiles = 10, maxEvidenceBytes = 50 << 20;
const evidenceExtensions = [
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'mp4',
  'webm',
  'mov',
  'pdf',
  'txt',
  'log',
  'zip',
];

/// Characters after trimming, as escrow counts them.
int reasonLength(String text) => text.trim().runes.length;

bool reasonValid(String text) {
  final n = reasonLength(text);
  return n >= reasonMin && n <= reasonMax;
}

enum EvidenceError {
  tooMany(
    'Tối đa $maxEvidenceFiles tệp cho mỗi lần gửi.',
    'At most $maxEvidenceFiles files per submission.',
  ),
  tooBig('Mỗi tệp tối đa 50 MB.', 'Each file at most 50 MB.'),
  type(
    'Chỉ nhận PNG, JPG, GIF, WEBP, MP4, WEBM, MOV, PDF, TXT, LOG, ZIP.',
    'Only PNG, JPG, GIF, WEBP, MP4, WEBM, MOV, PDF, TXT, LOG, ZIP are accepted.',
  );

  const EvidenceError(this._vi, this._en);
  final String _vi, _en;
  String get message => tr(_vi, _en);
}

String fileExtension(String name) =>
    name.contains('.') ? name.split('.').last.toLowerCase() : '';

EvidenceError? checkEvidence(List<PickedFile> files) {
  if (files.length > maxEvidenceFiles) return EvidenceError.tooMany;
  if (files.any((f) => f.bytes.length > maxEvidenceBytes)) {
    return EvidenceError.tooBig;
  }
  if (files.any((f) => !evidenceExtensions.contains(fileExtension(f.name)))) {
    return EvidenceError.type;
  }
  return null;
}

/// The amount typed in the claim form, or null unless it is 1 to [max].
int? parseClaimAmount(String raw, int max) {
  final digits = raw.replaceAll(RegExp(r'[\s.,]'), '');
  if (!RegExp(r'^[1-9]\d*$').hasMatch(digits)) return null;
  final value = int.tryParse(digits);
  return value == null || value > max ? null : value;
}

/// Waits for the case escrow's event opens: [tries] looks, [every] apart.
Future<String?> waitForCase(
  OrdersStore orders,
  Order order,
  String kind, {
  int tries = 20,
  Duration every = const Duration(seconds: 1),
}) async {
  for (var i = 0; i < tries; i++) {
    if (i > 0) await Future<void>.delayed(every);
    try {
      final no = await orders.openCaseNo(order, kind);
      if (no != null && no.isNotEmpty) return no;
    } on Object {
      // The next look may succeed; the report itself is already in.
    }
  }
  return null;
}
