import 'package:dio/dio.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/config/app_prefs.dart';

/// Bump together with user-service `entity.KYCConsentVersion` (and web
/// `KYC_CONSENT_VERSION`) whenever the consent text changes.
const kycConsentVersion = '2026-10-30';

/// The `doc_type` values user-service accepts (X17).
enum KycDocType {
  // vi-only-begin: labels are translated by the label getters below.
  cccd('CCCD', r'^\d{12}$', 'Số CCCD gồm 12 chữ số.'),
  cmnd('CMND', r'^(\d{9}|\d{12})$', 'Số CMND gồm 9 hoặc 12 chữ số.'),
  passport(
    'Hộ chiếu',
    r'^[A-Z0-9]{6,12}$',
    'Số hộ chiếu gồm 6–12 chữ hoặc số.',
  );

  // vi-only-end
  const KycDocType(this._label, this._pattern, this._numberHint);
  final String _label, _pattern, _numberHint;

  String get label => this == passport ? tr(_label, 'Passport') : _label;
  String get numberHint => tr(_numberHint, switch (this) {
    cccd => 'A CCCD number has 12 digits.',
    cmnd => 'A CMND number has 9 or 12 digits.',
    passport => 'A passport number has 6–12 letters or digits.',
  });

  /// A passport has no back side.
  bool get needsBack => this != passport;

  /// The server's normalizeDocNumber, so a wrong length shows while typing.
  bool validNumber(String number) =>
      RegExp(_pattern).hasMatch(cleanDocNumber(number));
}

String cleanDocNumber(String number) =>
    number.replaceAll(RegExp(r'\s'), '').toUpperCase();

/// `GET /profiles/me/kyc`. `status`: pending, ai_passed, ai_flagged,
/// approved, rejected.
typedef KycSubmission = ({
  String status,
  DateTime submittedAt,
  String? rejectCode,
  String? rejectReason,
  String? verifiedName,
  DateTime? cooldownUntil,
});

typedef KycChallenge = ({String id, String code, DateTime expiresAt});

class KycSubmitRequest {
  const KycSubmitRequest({
    required this.doc,
    required this.name,
    required this.dob,
    required this.number,
    required this.expiry,
    required this.challengeId,
    required this.front,
    this.back,
  });

  final KycDocType doc;
  final String name, number, challengeId;
  final DateTime dob;

  /// Null: the document never expires.
  final DateTime? expiry;
  final List<int> front;
  final List<int>? back;
}

/// What the reviewer's reject code means (web `ProfileKycPanel` REJECTIONS).
Map<String, String> get kycRejections => {
  'blurry': tr(
    'Ảnh bị mờ hoặc không đọc được.',
    'The photo is blurry or unreadable.',
  ),
  'doc_expired': tr('Giấy tờ đã hết hạn.', 'The ID has expired.'),
  'doc_invalid': tr(
    'Giấy tờ không hợp lệ hoặc không đúng loại đã chọn.',
    'The ID is not valid or not the chosen type.',
  ),
  'selfie_mismatch': tr(
    'Ảnh chân dung không khớp với giấy tờ.',
    'The portrait does not match the ID.',
  ),
  'suspected_fake': tr(
    'Không thể xác thực giấy tờ này.',
    'This ID cannot be verified.',
  ),
  'doc_in_use': tr(
    'Giấy tờ này đã được dùng để xác minh một tài khoản khác, và mỗi người chỉ xác minh một tài khoản. Nếu đây là nhầm lẫn, hãy gửi lại bằng giấy tờ của chính bạn hoặc liên hệ hỗ trợ.',
    'This ID was already used to verify another account, and each person verifies only one account. If this is a mistake, submit again with your own ID or contact support.',
  ),
  'expired': tr(
    'Hồ sơ chưa được duyệt kịp nên ảnh đã bị xóa. Đây không phải lỗi của bạn.',
    'The submission was not reviewed in time, so the photos were deleted. This is not your fault.',
  ),
};

/// Identity verification (T12), as web `lib/kyc.ts`.
abstract interface class KycRepository {
  /// Null when the account never submitted.
  Future<KycSubmission?> own();
  Future<KycChallenge> startChallenge();
  Future<void> uploadSelfie(String challengeId, List<int> bytes);
  Future<void> submit(KycSubmitRequest request);
}

String _day(DateTime d) =>
    '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

class ApiKycRepository implements KycRepository {
  const ApiKycRepository(this._api);
  final ApiClient _api;

  @override
  Future<KycSubmission?> own() async {
    try {
      return await _api.get(
        '/profiles/me/kyc',
        decode: (d) {
          final m = d! as Map;
          String? text(String k) =>
              m[k] is String && (m[k] as String).isNotEmpty
              ? m[k] as String
              : null;
          return (
            status: m['status'] as String,
            submittedAt: DateTime.parse(m['submitted_at'] as String),
            rejectCode: text('reject_code'),
            rejectReason: text('reject_reason'),
            verifiedName: text('verified_name'),
            cooldownUntil: DateTime.tryParse(text('cooldown_until') ?? ''),
          );
        },
      );
    } on ApiException catch (e) {
      if (e.code == 'KYC_NOT_FOUND') return null;
      rethrow;
    }
  }

  @override
  Future<KycChallenge> startChallenge() => _api.post(
    '/profiles/me/kyc/challenge',
    body: {'consent_version': kycConsentVersion},
    decode: (d) {
      final m = d! as Map;
      return (
        id: m['challenge_id'] as String,
        code: m['code'] as String,
        expiresAt: DateTime.parse(m['expires_at'] as String),
      );
    },
  );

  @override
  Future<void> uploadSelfie(String challengeId, List<int> bytes) => _api.upload(
    '/profiles/me/kyc/challenge/${Uri.encodeComponent(challengeId)}/selfie',
    () => FormData.fromMap({
      'selfie': MultipartFile.fromBytes(bytes, filename: 'selfie.jpg'),
    }),
    decode: (_) {},
  );

  @override
  Future<void> submit(KycSubmitRequest r) => _api.upload(
    '/profiles/me/kyc',
    () => FormData.fromMap({
      'doc_type': r.doc.name,
      'declared_name': r.name.trim(),
      'declared_dob': _day(r.dob),
      'declared_number': cleanDocNumber(r.number),
      if (r.expiry != null)
        'declared_expiry': _day(r.expiry!)
      else
        'declared_no_expiry': 'true',
      'challenge_id': r.challengeId,
      'front': MultipartFile.fromBytes(r.front, filename: 'front.jpg'),
      if (r.back != null)
        'back': MultipartFile.fromBytes(r.back!, filename: 'back.jpg'),
    }),
    decode: (_) {},
  );
}

/// The demo: accepts the sample photos and stays pending.
class PreviewKycRepository implements KycRepository {
  KycSubmission? _current;

  @override
  Future<KycSubmission?> own() async => _current;

  @override
  Future<KycChallenge> startChallenge() async => (
    id: 'demo-challenge',
    code: 'DEMO42',
    expiresAt: DateTime.now().add(const Duration(minutes: 10)),
  );

  @override
  Future<void> uploadSelfie(String challengeId, List<int> bytes) async {}

  @override
  Future<void> submit(KycSubmitRequest request) async => _current = (
    status: 'pending',
    submittedAt: DateTime.now(),
    rejectCode: null,
    rejectReason: null,
    verifiedName: null,
    cooldownUntil: null,
  );
}
