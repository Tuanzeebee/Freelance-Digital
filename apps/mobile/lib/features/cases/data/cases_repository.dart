import 'dart:typed_data';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/network/declared_upload.dart';
import '../../../core/config/app_prefs.dart';

/// Order disputes as the buyer or seller sees them (dispute-service,
/// ADR-006; web `lib/cases.ts`). Staff actions stay on web.

Map<String, Object?> _map(Object? v) =>
    v is Map ? v.cast<String, Object?>() : const {};
List<Map<String, Object?>> _list(Object? v) => [
  for (final m in v is List ? v : const []) _map(m),
];
String _s(Object? v) => v is String ? v : '';
DateTime? _t(Object? v) => v is String ? DateTime.tryParse(v)?.toLocal() : null;

Map<String, String> get caseStatusLabels => {
  'AWAITING_SELLER': tr('Chờ người bán trả lời', 'Waiting for the seller'),
  'NEGOTIATING': tr('Đang thương lượng', 'Negotiating'),
  'ANALYZING': tr('Đang phân tích', 'Analyzing'),
  'IN_REVIEW': tr('Đang xét', 'Under review'),
  'AWAITING_APPROVAL': tr('Chờ duyệt', 'Awaiting approval'),
  'AWAITING_INFO': tr('Chờ bổ sung thông tin', 'Waiting for more information'),
  'CONFIRMED': tr('Đã xác nhận', 'Confirmed'),
  'ENFORCED': tr('Đã thi hành', 'Enforced'),
  'REJECTED': tr('Bị bác', 'Dismissed'),
  'WITHDRAWN': tr('Đã rút', 'Withdrawn'),
  'APPEAL_WINDOW': tr('Trong hạn kháng nghị', 'Appeal period'),
  'APPEALED': tr('Đã kháng nghị', 'Appealed'),
  'IN_APPEAL_REVIEW': tr('Đang xét kháng nghị', 'Appeal under review'),
  'CLOSED': tr('Đã đóng', 'Closed'),
  'FINAL': tr('Chung thẩm', 'Final'),
};

Map<String, String> get outcomeLabels => {
  'favor_buyer': tr(
    'Nghiêng về người mua (hoàn tiền)',
    'In favour of the buyer (refund)',
  ),
  'favor_seller': tr('Nghiêng về người bán', 'In favour of the seller'),
  'confirm_violation': tr('Xác nhận vi phạm', 'Violation confirmed'),
  'reject_violation': tr('Bác báo cáo vi phạm', 'Violation report dismissed'),
};

/// The steps a party sees (web `PARTY_STEPS`).
List<(String, List<String>)> get casePartySteps => [
  (
    tr('Người bán trả lời', 'Seller replies'),
    ['AWAITING_SELLER', 'NEGOTIATING'],
  ),
  (
    tr('Xét xử', 'Review'),
    ['ANALYZING', 'IN_REVIEW', 'AWAITING_INFO', 'AWAITING_APPROVAL'],
  ),
  (
    tr('Hạn kháng nghị', 'Appeal deadline'),
    ['APPEAL_WINDOW', 'APPEALED', 'IN_APPEAL_REVIEW'],
  ),
  (
    tr('Kết thúc', 'Ended'),
    ['CLOSED', 'FINAL', 'WITHDRAWN', 'REJECTED', 'ENFORCED', 'CONFIRMED'],
  ),
];

/// A post-release case has no automatic analysis (ADR-053 D5).
List<(String, List<String>)> casePartyStepsFor(String kind) => [
  for (final (label, statuses) in casePartySteps)
    (
      label,
      kind == caseKindPostRelease
          ? [
              for (final s in statuses)
                if (s != 'ANALYZING') s,
            ]
          : statuses,
    ),
];

const caseKindPostRelease = 'post_release';

int? _money(Object? v) => v is String ? int.tryParse(v) : null;

int casePartyStep(String status) {
  final i = casePartySteps.indexWhere((s) => s.$2.contains(status));
  return i < 0 ? 0 : i;
}

bool caseClosed(String s) =>
    const ['CLOSED', 'FINAL', 'WITHDRAWN', 'REJECTED', 'ENFORCED'].contains(s);

class DisputeCase {
  const DisputeCase({
    required this.caseNo,
    required this.status,
    this.kind = 'order_dispute',
    this.orderId,
    this.assetId = '',
    this.deadlineAt,
    this.createdAt,
    this.buyerAccepted = false,
    this.sellerAccepted = false,
    this.amountVnd,
    this.maxAmountVnd,
  });

  factory DisputeCase.fromApi(Map<String, Object?> j) => DisputeCase(
    caseNo: _s(j['case_no']),
    status: _s(j['status']),
    kind: _s(j['kind']),
    orderId: _s(j['order_id']).isEmpty ? null : _s(j['order_id']),
    assetId: _s(j['asset_id']),
    deadlineAt: _t(j['deadline_at']),
    createdAt: _t(j['created_at']),
    buyerAccepted: _s(j['buyer_accepted_at']).isNotEmpty,
    sellerAccepted: _s(j['seller_accepted_at']).isNotEmpty,
    amountVnd: _money(j['amount']),
    maxAmountVnd: _money(j['max_amount']),
  );

  /// post_release: what the buyer asked for, and the ceiling of a ruling.
  final int? amountVnd, maxAmountVnd;

  bool get postRelease => kind == caseKindPostRelease;

  final String caseNo, status, kind;
  final String? orderId;
  final String assetId;
  final DateTime? deadlineAt, createdAt;
  final bool buyerAccepted, sellerAccepted;

  String get statusLabel => caseStatusLabels[status] ?? status;
}

typedef CaseMessage = ({String party, String body, DateTime? at});
typedef CaseEvidence = ({
  String id,
  String party,
  String kind,
  String text,
  String url,
  String filename,
  String scanStatus,
  DateTime? at,
});
typedef CaseDecision = ({
  String stage,
  String outcome,
  String rationale,
  DateTime? at,
});

class CaseDetail {
  const CaseDetail({
    required this.dispute,
    required this.role,
    this.messages = const [],
    this.evidence = const [],
    this.decisions = const [],
  });

  factory CaseDetail.fromApi(Map<String, Object?> j) => CaseDetail(
    dispute: DisputeCase.fromApi(_map(j['case'])),
    role: _s(j['your_role']),
    messages: [
      for (final m in _list(j['messages']))
        (party: _s(m['party']), body: _s(m['body']), at: _t(m['created_at'])),
    ],
    evidence: [
      for (final e in _list(j['evidence']))
        (
          id: _s(e['id']),
          party: _s(e['party']),
          kind: _s(e['kind']),
          text: _s(e['text']),
          url: _s(e['url']),
          filename: _s(e['filename']),
          scanStatus: _s(e['scan_status']),
          at: _t(e['created_at']),
        ),
    ],
    decisions: [
      for (final d in _list(j['decisions']))
        (
          stage: _s(d['stage']),
          outcome: _s(d['outcome']),
          rationale: _s(d['rationale']),
          at: _t(d['created_at']),
        ),
    ],
  );

  final DisputeCase dispute;

  /// buyer, seller (or reporter).
  final String role;
  final List<CaseMessage> messages;
  final List<CaseEvidence> evidence;
  final List<CaseDecision> decisions;

  /// The side the latest ruling went against: it may appeal.
  String? get loser => switch (decisions.lastOrNull?.outcome) {
    'favor_buyer' || 'confirm_violation' => 'seller',
    'favor_seller' => 'buyer',
    _ => null,
  };
  bool get accepted =>
      role == 'buyer' ? dispute.buyerAccepted : dispute.sellerAccepted;

  // What the viewer may do now (web `partyActions`); the server re-checks.
  bool get canWithdraw =>
      role == 'buyer' && dispute.status == 'AWAITING_SELLER';
  bool get canRespond =>
      role == 'seller' && dispute.status == 'AWAITING_SELLER';
  bool get canAnswerOffer => role == 'buyer' && dispute.status == 'NEGOTIATING';
  bool get canAcceptDecision =>
      (role == 'buyer' || role == 'seller') &&
      dispute.status == 'APPEAL_WINDOW' &&
      !accepted;
  bool get canAppeal =>
      dispute.status == 'APPEAL_WINDOW' && loser == role && !accepted;
  bool get open => !caseClosed(dispute.status);
}

const maxCaseMessage = 4000, minAppeal = 100, maxAppeal = 5000, maxFixDays = 30;

abstract interface class CasesRepository {
  Future<List<DisputeCase>> mine();
  Future<CaseDetail> get(String caseNo);
  Future<void> message(String caseNo, String body);
  Future<String> evidenceText(String caseNo, String text);
  Future<String> evidenceLink(String caseNo, String url);
  Future<String> evidenceFile(String caseNo, String filename, Uint8List bytes);

  /// [action]: accept_refund, offer (a fix by [fixDueAt]) or contest.
  Future<void> sellerRespond(
    String caseNo,
    String action, {
    String message,
    DateTime? fixDueAt,
  });

  /// [decision]: accept or reject the seller's offer.
  Future<void> answerOffer(String caseNo, String decision, {String message});
  Future<void> withdraw(String caseNo);
  Future<void> acceptDecision(String caseNo);
  Future<void> appeal(String caseNo, String reason, List<String> evidenceIds);
}

class ApiCasesRepository implements CasesRepository {
  ApiCasesRepository(this._api, {this.sleep = Future.delayed});
  final ApiClient _api;
  final Future<void> Function(Duration) sleep;

  String _c(String no) => '/cases/${Uri.encodeComponent(no)}';

  Future<void> _post(String path, [Object? body]) =>
      _api.post(path, body: body, decode: (_) {});

  @override
  Future<List<DisputeCase>> mine() => _api.get(
    '/me/cases',
    decode: (d) => [
      for (final c in _list(_map(d)['cases'])) DisputeCase.fromApi(c),
    ],
  );

  @override
  Future<CaseDetail> get(String caseNo) =>
      _api.get(_c(caseNo), decode: (d) => CaseDetail.fromApi(_map(d)));

  @override
  Future<void> message(String caseNo, String body) =>
      _post('${_c(caseNo)}/messages', {'body': body.trim()});

  Future<String> _evidence(String caseNo, Map<String, Object?> body) =>
      _api.post(
        '${_c(caseNo)}/evidence',
        body: body,
        decode: (d) => _s(_map(_map(d)['evidence'])['id']),
      );

  @override
  Future<String> evidenceText(String caseNo, String text) =>
      _evidence(caseNo, {'kind': 'text', 'text': text.trim()});

  @override
  Future<String> evidenceLink(String caseNo, String url) =>
      _evidence(caseNo, {'kind': 'link', 'url': url.trim()});

  @override
  Future<String> evidenceFile(String caseNo, String filename, Uint8List bytes) {
    final lower = filename.toLowerCase();
    final image = ['.png', '.jpg', '.jpeg', '.webp'].any(lower.endsWith);
    return declaredUpload(
      _api,
      '${_c(caseNo)}/evidence',
      filename,
      bytes,
      extra: {'kind': image ? 'screenshot' : 'file'},
      entity: 'evidence',
      decode: (d) => _s(_map(d)['id']),
      sleep: sleep,
    );
  }

  @override
  Future<void> sellerRespond(
    String caseNo,
    String action, {
    String message = '',
    DateTime? fixDueAt,
  }) => _post('${_c(caseNo)}/seller-response', {
    'action': action,
    if (message.trim().isNotEmpty) 'message': message.trim(),
    if (fixDueAt != null) 'fix_due_at': fixDueAt.toUtc().toIso8601String(),
  });

  @override
  Future<void> answerOffer(
    String caseNo,
    String decision, {
    String message = '',
  }) => _post('${_c(caseNo)}/offer-response', {
    'decision': decision,
    if (message.trim().isNotEmpty) 'message': message.trim(),
  });

  @override
  Future<void> withdraw(String caseNo) => _post('${_c(caseNo)}/withdraw');

  @override
  Future<void> acceptDecision(String caseNo) =>
      _post('${_c(caseNo)}/accept-decision');

  @override
  Future<void> appeal(String caseNo, String reason, List<String> evidenceIds) =>
      _post('${_c(caseNo)}/appeals', {
        'reason': reason.trim(),
        'evidence_ids': evidenceIds,
      });
}

/// The demo's one dispute, in memory.
class PreviewCasesRepository implements CasesRepository {
  final _cases = <String, CaseDetail>{
    'DSP-E5PL7': CaseDetail(
      dispute: DisputeCase(
        caseNo: 'DSP-E5PL7',
        status: 'AWAITING_SELLER',
        orderId: 'o3',
        deadlineAt: DateTime.now().add(const Duration(days: 2)),
        createdAt: DateTime.now().subtract(const Duration(hours: 5)),
      ),
      role: 'buyer',
      messages: [
        (
          party: 'buyer',
          body:
              'Gói tải về thiếu thư mục backend như mô tả.', // vi-only: preview demo data
          at: DateTime.now().subtract(const Duration(hours: 5)),
        ),
      ],
    ),
  };
  var _n = 0;

  CaseDetail _get(String no) =>
      _cases[no] ?? (throw ApiException.of(404, 'NOT_FOUND'));

  void _put(
    String no, {
    String? status,
    List<CaseMessage>? messages,
    List<CaseEvidence>? evidence,
  }) {
    final c = _get(no);
    final d = c.dispute;
    _cases[no] = CaseDetail(
      dispute: DisputeCase(
        caseNo: d.caseNo,
        status: status ?? d.status,
        orderId: d.orderId,
        deadlineAt: d.deadlineAt,
        createdAt: d.createdAt,
      ),
      role: c.role,
      messages: messages ?? c.messages,
      evidence: evidence ?? c.evidence,
      decisions: c.decisions,
    );
  }

  @override
  Future<List<DisputeCase>> mine() async => [
    for (final c in _cases.values) c.dispute,
  ];

  @override
  Future<CaseDetail> get(String caseNo) async => _get(caseNo);

  @override
  Future<void> message(String caseNo, String body) async => _put(
    caseNo,
    messages: [
      ..._get(caseNo).messages,
      (party: _get(caseNo).role, body: body, at: DateTime.now()),
    ],
  );

  Future<String> _add(
    String no,
    String kind, {
    String text = '',
    String url = '',
    String filename = '',
  }) async {
    final id = 'ev-${++_n}';
    _put(
      no,
      evidence: [
        ..._get(no).evidence,
        (
          id: id,
          party: _get(no).role,
          kind: kind,
          text: text,
          url: url,
          filename: filename,
          scanStatus: 'clean',
          at: DateTime.now(),
        ),
      ],
    );
    return id;
  }

  @override
  Future<String> evidenceText(String caseNo, String text) =>
      _add(caseNo, 'text', text: text);

  @override
  Future<String> evidenceLink(String caseNo, String url) =>
      _add(caseNo, 'link', url: url);

  @override
  Future<String> evidenceFile(
    String caseNo,
    String filename,
    Uint8List bytes,
  ) => _add(caseNo, 'file', filename: filename);

  @override
  Future<void> sellerRespond(
    String caseNo,
    String action, {
    String message = '',
    DateTime? fixDueAt,
  }) async =>
      _put(caseNo, status: action == 'offer' ? 'NEGOTIATING' : 'IN_REVIEW');

  @override
  Future<void> answerOffer(
    String caseNo,
    String decision, {
    String message = '',
  }) async =>
      _put(caseNo, status: decision == 'accept' ? 'CLOSED' : 'IN_REVIEW');

  @override
  Future<void> withdraw(String caseNo) async =>
      _put(caseNo, status: 'WITHDRAWN');

  @override
  Future<void> acceptDecision(String caseNo) async =>
      _put(caseNo, status: 'CLOSED');

  @override
  Future<void> appeal(
    String caseNo,
    String reason,
    List<String> evidenceIds,
  ) async => _put(caseNo, status: 'APPEALED');
}
