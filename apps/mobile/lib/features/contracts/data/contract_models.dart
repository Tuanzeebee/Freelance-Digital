import '../../jobs/data/job_models.dart';
import '../../../core/config/app_prefs.dart';

/// Contracts of a hired job (job-service ADR-017, Đợt 3; web
/// `lib/contracts.ts` + `lib/deliveries.ts`). Read straight from the JSON:
/// every field the screens need, nothing they don't.

Map<String, Object?> _map(Object? v) =>
    v is Map ? v.cast<String, Object?>() : const {};
List<Map<String, Object?>> _list(Object? v) => [
  for (final m in v is List ? v : const []) _map(m),
];
String _s(Object? v) => v is String ? v : '';
int _i(Object? v) => v is num ? v.toInt() : int.tryParse('$v') ?? 0;
bool _b(Object? v) => v == true;
DateTime? _t(Object? v) => v is String ? DateTime.tryParse(v) : null;

enum ContractStatus {
  draft('Nháp', 'Draft'),
  sent('Chờ ký', 'Awaiting signature'),
  signed('Đã ký', 'Signed'),
  declined('Bị từ chối', 'Rejected'),
  cancelled('Đã huỷ', 'Cancelled'),
  terminated('Đã chấm dứt', 'Terminated'),
  completed('Hoàn tất', 'Completed');

  const ContractStatus(this._label, [this._labelEn]);
  final String _label;
  final String? _labelEn;
  String get label => _labelEn == null ? _label : tr(_label, _labelEn);

  static ContractStatus of(String v) =>
      values.where((s) => s.name == v).firstOrNull ?? draft;
}

enum PartyRole {
  client('Client'),
  freelancer('Freelancer');

  const PartyRole(this.label);
  final String label;

  static PartyRole? of(String v) =>
      values.where((r) => r.name == v).firstOrNull;
}

Map<String, String> get rightsLabels => {
  'assignment': tr('Chuyển nhượng quyền tài sản', 'Transfer of rights'),
  'exclusive_license': tr('License độc quyền', 'Exclusive license'),
  'non_exclusive_license': tr(
    'License không độc quyền',
    'Non-exclusive license',
  ),
};

Map<String, String> get portfolioLabels => {
  'none': tr('Không được đưa vào portfolio', 'Not allowed in portfolio'),
  'after_days': tr(
    'Được đưa vào sau một số ngày',
    'Allowed after a number of days',
  ),
  'allowed': tr('Được đưa vào portfolio', 'Allowed in portfolio'),
};

/// Shown on every contract screen (web `CONTRACT_NOTICES`).
List<String> get contractNotices => [
  tr(
    'Bản demo: Prova chưa thu, giữ hay chi tiền cho hợp đồng này.',
    'Demo: Prova does not collect, hold or pay money for this contract.',
  ),
  tr(
    'Mẫu hợp đồng chưa được luật sư xem.',
    'This contract template has not been reviewed by a lawyer.',
  ),
];

class Milestone {
  const Milestone({
    this.seq = 0,
    required this.title,
    required this.amountVnd,
    required this.dueDate,
    this.reviewDays = 7,
    this.maxRevisions = 2,
  });

  factory Milestone.fromApi(Map<String, Object?> j) => Milestone(
    seq: _i(j['seq']),
    title: _s(j['title']),
    amountVnd: _i(j['amount_vnd']),
    dueDate: _s(j['due_date']),
    reviewDays: _i(j['review_days']),
    maxRevisions: _i(j['max_revisions']),
  );

  final int seq;
  final String title;
  final int amountVnd;

  /// YYYY-MM-DD.
  final String dueDate;
  final int reviewDays, maxRevisions;

  Map<String, Object?> toInput() => {
    'title': title.trim(),
    'amount_vnd': amountVnd,
    'due_date': dueDate,
    'review_days': reviewDays,
    'max_revisions': maxRevisions,
  };
}

typedef BackgroundItem = ({String name, String licenseOrOwner});

class ContractParty {
  const ContractParty({
    required this.role,
    this.legalName = '',
    this.address = '',
    this.background = const [],
  });

  factory ContractParty.fromApi(Map<String, Object?> j) => ContractParty(
    role: PartyRole.of(_s(j['role'])) ?? PartyRole.client,
    legalName: _s(j['legal_name']),
    address: _s(j['address']),
    background: [
      for (final b in _list(j['background']))
        (name: _s(b['name']), licenseOrOwner: _s(b['license_or_owner'])),
    ],
  );

  final PartyRole role;
  final String legalName, address;
  final List<BackgroundItem> background;

  bool get complete => legalName.trim().isNotEmpty && address.trim().isNotEmpty;
}

class Contract {
  const Contract({
    required this.id,
    this.jobId = '',
    this.proposalId = '',
    this.clientId = '',
    this.freelancerId = '',
    this.status = ContractStatus.draft,
    this.version = 1,
    this.rightsKind = 'assignment',
    this.licenseTermMonths = 0,
    this.territory = '',
    this.field = '',
    this.portfolio = 'allowed',
    this.portfolioDays = 0,
    this.declineReason = '',
    this.cancelReason = '',
    this.terminatedBy,
    this.terminationReason = '',
    this.sentAt,
    this.signedAt,
    this.closedAt,
    this.createdAt,
  });

  factory Contract.fromApi(Map<String, Object?> j) => Contract(
    id: _s(j['id']),
    jobId: _s(j['job_id']),
    proposalId: _s(j['proposal_id']),
    clientId: _s(j['client_id']),
    freelancerId: _s(j['freelancer_id']),
    status: ContractStatus.of(_s(j['status'])),
    version: _i(j['version']),
    rightsKind: _s(j['rights_kind']),
    licenseTermMonths: _i(j['license_term_months']),
    territory: _s(j['territory']),
    field: _s(j['field']),
    portfolio: _s(j['portfolio']),
    portfolioDays: _i(j['portfolio_days']),
    declineReason: _s(j['decline_reason']),
    cancelReason: _s(j['cancel_reason']),
    terminatedBy: PartyRole.of(_s(j['terminated_by'])),
    terminationReason: _s(j['termination_reason']),
    sentAt: _t(j['sent_at']),
    signedAt: _t(j['signed_at']),
    closedAt: _t(j['closed_at']),
    createdAt: _t(j['created_at']),
  );

  final String id, jobId, proposalId, clientId, freelancerId;
  final ContractStatus status;
  final int version;
  final String rightsKind;
  final int licenseTermMonths;
  final String territory, field, portfolio;
  final int portfolioDays;
  final String declineReason, cancelReason;
  final PartyRole? terminatedBy;
  final String terminationReason;
  final DateTime? sentAt, signedAt, closedAt, createdAt;
}

/// What the client edits (PUT /contracts/:id).
class ContractTermsInput {
  const ContractTermsInput({
    required this.rightsKind,
    required this.licenseTermMonths,
    required this.territory,
    required this.field,
    required this.portfolio,
    required this.portfolioDays,
    required this.milestones,
  });

  factory ContractTermsInput.of(ContractView v) => ContractTermsInput(
    rightsKind: v.contract.rightsKind,
    licenseTermMonths: v.contract.licenseTermMonths,
    territory: v.contract.territory,
    field: v.contract.field,
    portfolio: v.contract.portfolio,
    portfolioDays: v.contract.portfolioDays,
    milestones: v.milestones,
  );

  final String rightsKind;
  final int licenseTermMonths;
  final String territory, field, portfolio;
  final int portfolioDays;
  final List<Milestone> milestones;

  Map<String, Object?> toInput() => {
    'rights_kind': rightsKind,
    'license_term_months': rightsKind == 'assignment' ? 0 : licenseTermMonths,
    'territory': territory.trim(),
    'field': field.trim(),
    'portfolio': portfolio,
    'portfolio_days': portfolio == 'after_days' ? portfolioDays : 0,
    'milestones': [for (final m in milestones) m.toInput()],
  };
}

class TerminationView {
  const TerminationView({
    required this.byRole,
    required this.reasonCode,
    required this.explanation,
    this.at,
    this.response,
  });

  factory TerminationView.fromApi(Map<String, Object?> j) {
    final r = j['response'];
    return TerminationView(
      byRole: PartyRole.of(_s(j['by_role'])) ?? PartyRole.client,
      reasonCode: _s(j['reason_code']),
      explanation: _s(j['explanation']),
      at: _t(j['at']),
      response: r is Map
          ? (
              role: PartyRole.of(_s(r['role'])) ?? PartyRole.client,
              text: _s(r['text']),
              at: _t(r['at']),
            )
          : null,
    );
  }

  final PartyRole byRole;
  final String reasonCode, explanation;
  final DateTime? at;
  final ({PartyRole role, String text, DateTime? at})? response;
}

typedef StartPlan = ({String startDate, String note, DateTime? at});
typedef ProgressUpdate = ({
  String note,
  String? expectedDate,
  List<String> links,
  DateTime? at,
});
typedef ContractReminder = ({String kind, int level, int milestoneSeq});

class ProgressView {
  const ProgressView({
    this.plans = const [],
    this.updates = const [],
    this.reminders = const [],
    this.level = 0,
    this.startMin = '',
    this.startMax = '',
  });

  factory ProgressView.fromApi(Map<String, Object?> j) => ProgressView(
    plans: [
      for (final p in _list(j['plans']))
        (startDate: _s(p['start_date']), note: _s(p['note']), at: _t(p['at'])),
    ],
    updates: [
      for (final u in _list(j['updates']))
        (
          note: _s(u['note']),
          expectedDate: u['expected_date'] is String
              ? u['expected_date']! as String
              : null,
          links: [for (final l in u['links'] as List? ?? const []) '$l'],
          at: _t(u['at']),
        ),
    ],
    reminders: [
      for (final r in _list(j['reminders']))
        (
          kind: _s(r['kind']),
          level: _i(r['level']),
          milestoneSeq: _i(r['milestone_seq']),
        ),
    ],
    level: _i(j['level']),
    startMin: _s(j['start_min']),
    startMax: _s(j['start_max']),
  );

  /// Newest first.
  final List<StartPlan> plans;
  final List<ProgressUpdate> updates;
  final List<ContractReminder> reminders;

  /// The highest unanswered reminder level, 0–3; 2 and 3 are overdue.
  final int level;

  /// The range a start date may take (YYYY-MM-DD).
  final String startMin, startMax;
}

enum MilestoneState {
  open('Chưa nộp', 'Not submitted'),
  inReview('Chờ nghiệm thu', 'Awaiting review'),
  revisionRequested('Yêu cầu sửa', 'Request changes'),
  accepted('Đã nghiệm thu', 'Accepted'),
  autoAccepted('Tự nghiệm thu (hết hạn)', 'Auto-accepted (review expired)');

  const MilestoneState(this._label, [this._labelEn]);
  final String _label;
  final String? _labelEn;
  String get label => _labelEn == null ? _label : tr(_label, _labelEn);

  static MilestoneState of(String v) => switch (v) {
    'in_review' => inReview,
    'revision_requested' => revisionRequested,
    'accepted' => accepted,
    'auto_accepted' => autoAccepted,
    _ => open,
  };
}

class DeliveryFile {
  const DeliveryFile({
    required this.file,
    this.milestoneSeq = 0,
    this.expired = false,
    this.moderation = '',
  });

  factory DeliveryFile.fromApi(Map<String, Object?> j) => DeliveryFile(
    file: Attachment.fromApi(j),
    milestoneSeq: _i(j['milestone_seq']),
    expired: _b(j['expired']),
    moderation: _s(j['moderation']),
  );

  final Attachment file;
  final int milestoneSeq;
  final bool expired;

  /// Images only: pending, approved or rejected.
  final String moderation;

  /// Clean, and an image passed moderation: it may go into a delivery.
  bool get ready =>
      file.scanStatus == 'clean' &&
      (moderation.isEmpty || moderation == 'approved');
  bool get rejected =>
      file.scanStatus == 'rejected' || moderation == 'rejected';
}

typedef DeliveryReview = ({String decision, String reason, DateTime? at});

class Delivery {
  const Delivery({
    required this.id,
    required this.version,
    this.note = '',
    this.links = const [],
    this.files = const [],
    this.review,
    this.at,
  });

  factory Delivery.fromApi(Map<String, Object?> j) {
    final r = j['review'];
    return Delivery(
      id: _s(j['id']),
      version: _i(j['version']),
      note: _s(j['note']),
      links: [for (final l in j['links'] as List? ?? const []) '$l'],
      files: [for (final f in _list(j['files'])) DeliveryFile.fromApi(f)],
      review: r is Map
          ? (
              decision: _s(r['decision']),
              reason: _s(r['reason']),
              at: _t(r['at']),
            )
          : null,
      at: _t(j['at']),
    );
  }

  final String id;
  final int version;
  final String note;
  final List<String> links;
  final List<DeliveryFile> files;
  final DeliveryReview? review;
  final DateTime? at;
}

class MilestoneDelivery {
  const MilestoneDelivery({
    required this.seq,
    required this.title,
    this.state = MilestoneState.open,
    this.revisionsUsed = 0,
    this.maxRevisions = 0,
    this.reviewDueAt,
    this.reviewOpen = false,
    this.reviewOverdue = false,
    this.late = false,
    this.contractEnded = false,
    this.deliveries = const [],
  });

  factory MilestoneDelivery.fromApi(Map<String, Object?> j) =>
      MilestoneDelivery(
        seq: _i(j['seq']),
        title: _s(j['title']),
        state: MilestoneState.of(_s(j['state'])),
        revisionsUsed: _i(j['revisions_used']),
        maxRevisions: _i(j['max_revisions']),
        reviewDueAt: _t(j['review_due_at']),
        reviewOpen: _b(j['review_open']),
        reviewOverdue: _b(j['review_overdue']),
        late: _b(j['late']),
        contractEnded: _b(j['contract_ended']),
        deliveries: [
          for (final d in _list(j['deliveries'])) Delivery.fromApi(d),
        ],
      );

  final int seq;
  final String title;
  final MilestoneState state;
  final int revisionsUsed, maxRevisions;
  final DateTime? reviewDueAt;
  final bool reviewOpen, reviewOverdue, late, contractEnded;

  /// Newest first.
  final List<Delivery> deliveries;

  bool get deliverable =>
      !contractEnded &&
      (state == MilestoneState.open ||
          state == MilestoneState.revisionRequested);
}

class DeliveriesView {
  const DeliveriesView({
    this.milestones = const [],
    this.pendingFiles = const [],
  });

  factory DeliveriesView.fromApi(Map<String, Object?> j) => DeliveriesView(
    milestones: [
      for (final m in _list(j['milestones'])) MilestoneDelivery.fromApi(m),
    ],
    pendingFiles: [
      for (final f in _list(j['pending_files'])) DeliveryFile.fromApi(f),
    ],
  );

  final List<MilestoneDelivery> milestones;

  /// The freelancer's uploaded files not submitted yet.
  final List<DeliveryFile> pendingFiles;
}

class ContractView {
  const ContractView({
    required this.contract,
    this.hash = '',
    this.milestones = const [],
    this.parties = const [],
    this.signedBy = const {},
    this.docText = '',
    this.jobTitle = '',
    this.myRole,
    this.termination,
    this.progress,
    this.deliveries,
  });

  factory ContractView.fromApi(Map<String, Object?> j) {
    final c = Contract.fromApi(_map(j['contract']));
    return ContractView(
      contract: c,
      hash: _s(j['contract_hash']),
      milestones: [
        for (final m in _list(j['milestones'])) Milestone.fromApi(m),
      ],
      parties: [for (final p in _list(j['parties'])) ContractParty.fromApi(p)],
      signedBy: {
        for (final s in _list(j['signatures']))
          if (_i(s['version']) == c.version) ?PartyRole.of(_s(s['role'])),
      },
      docText: _s(j['doc_text']),
      jobTitle: _s(j['job_title']),
      myRole: PartyRole.of(_s(j['my_role'])),
      termination: j['termination'] is Map
          ? TerminationView.fromApi(_map(j['termination']))
          : null,
      progress: j['progress'] is Map
          ? ProgressView.fromApi(_map(j['progress']))
          : null,
      deliveries: j['deliveries'] is Map
          ? DeliveriesView.fromApi(_map(j['deliveries']))
          : null,
    );
  }

  final Contract contract;
  final String hash;
  final List<Milestone> milestones;
  final List<ContractParty> parties;

  /// Who signed the current version.
  final Set<PartyRole> signedBy;
  final String docText, jobTitle;

  /// null for a moderator.
  final PartyRole? myRole;
  final TerminationView? termination;
  final ProgressView? progress;
  final DeliveriesView? deliveries;

  ContractParty? party(PartyRole r) =>
      parties.where((p) => p.role == r).firstOrNull;
  ContractParty? get mine => myRole == null ? null : party(myRole!);
  int get totalVnd => milestones.fold(0, (s, m) => s + m.amountVnd);
}

class ContractListItem {
  const ContractListItem({
    required this.contract,
    required this.jobTitle,
    required this.myRole,
    this.boardPercent,
    this.progressLevel = 0,
  });

  factory ContractListItem.fromApi(Map<String, Object?> j) {
    final board = j['board'];
    return ContractListItem(
      contract: Contract.fromApi(_map(j['contract'])),
      jobTitle: _s(j['job_title']),
      myRole: PartyRole.of(_s(j['my_role'])) ?? PartyRole.client,
      boardPercent: board is Map ? _i(board['percent']) : null,
      progressLevel: _i(j['progress_level']),
    );
  }

  final Contract contract;
  final String jobTitle;
  final PartyRole myRole;
  final int? boardPercent;
  final int progressLevel;
}

/// Termination reasons in form order; late and quality are the client's
/// only (web `TERMINATION_REASONS`, job-service termination.go).
typedef TerminationReason = ({
  String code,
  String label,
  String sample,
  bool clientOnly,
});

List<TerminationReason> get terminationReasons => [
  (
    code: 'personal',
    label: tr('Lý do cá nhân / quá tải', 'Personal reasons / overload'),
    sample: tr(
      'Vì lý do cá nhân, tôi không thể tiếp tục thực hiện hợp đồng này.',
      'For personal reasons, I cannot continue with this contract.',
    ),
    clientOnly: false,
  ),
  (
    code: 'out_of_scope',
    label: tr('Yêu cầu ngoài phạm vi', 'Out-of-scope requests'),
    sample: tr(
      'Các yêu cầu mới nằm ngoài phạm vi đã thoả thuận trong hợp đồng.',
      'The new requests are outside the scope agreed in the contract.',
    ),
    clientOnly: false,
  ),
  (
    code: 'unreachable',
    label: tr('Không liên lạc được bên kia', 'Cannot reach the other party'),
    sample: tr(
      'Tôi đã nhiều lần liên lạc nhưng không nhận được phản hồi từ bên kia.',
      'I have tried to reach the other party many times without a reply.',
    ),
    clientOnly: false,
  ),
  (
    code: 'late',
    label: tr(
      'Freelancer không bắt đầu hoặc trễ hạn',
      'Freelancer did not start or is late',
    ),
    sample: tr(
      'Freelancer chưa bắt đầu hoặc đã trễ hạn so với kế hoạch đã thoả thuận.',
      'The freelancer has not started or is behind the agreed plan.',
    ),
    clientOnly: true,
  ),
  (
    code: 'quality',
    label: tr(
      'Chất lượng không đạt tiêu chí',
      'Quality does not meet the criteria',
    ),
    sample: tr(
      'Sản phẩm bàn giao chưa đạt tiêu chí nghiệm thu đã thoả thuận.',
      'The deliverables do not meet the agreed acceptance criteria.',
    ),
    clientOnly: true,
  ),
  (
    code: 'other',
    label: tr('Khác', 'Other'),
    sample: tr(
      'Tôi cần chấm dứt hợp đồng vì lý do sau:',
      'I need to end this contract for the following reason:',
    ),
    clientOnly: false,
  ),
];

List<TerminationReason> reasonsFor(PartyRole role) => [
  for (final r in terminationReasons)
    if (role == PartyRole.client || !r.clientOnly) r,
];

String terminationReasonLabel(String code) =>
    terminationReasons.where((r) => r.code == code).firstOrNull?.label ?? code;

/// One line per reminder (web `reminderText`).
String reminderText(ContractReminder r) {
  final n = r.milestoneSeq;
  final text = switch (r.kind) {
    'plan_missing' => tr(
      'Chưa xác nhận ngày bắt đầu',
      'Start date not confirmed',
    ),
    'start_due' => tr(
      'Đã tới ngày bắt đầu mà chưa có cập nhật',
      'Start date reached with no update',
    ),
    'start_overdue' => tr(
      'Quá ngày bắt đầu mà chưa có cập nhật',
      'Past the start date with no update',
    ),
    'start_final' => tr(
      'Vẫn chưa phản hồi sau cảnh báo',
      'Still no reply after the warning',
    ),
    'milestone_due_soon' => tr(
      'Milestone $n sắp đến hạn',
      'Milestone $n is due soon',
    ),
    'milestone_overdue' => tr(
      'Milestone $n đã quá hạn',
      'Milestone $n is overdue',
    ),
    'review_due_soon' => tr(
      'Milestone $n sắp hết hạn nghiệm thu',
      'Milestone $n review period ends soon',
    ),
    'review_overdue' => tr(
      'Milestone $n đã quá hạn nghiệm thu',
      'Milestone $n review period is over',
    ),
    _ => r.kind,
  };
  return tr('$text (cấp ${r.level})', '$text (level ${r.level})');
}

/// Progress note chips (web `PROGRESS_CHIPS`); `late` also proposes an
/// expected date two days out.
List<({String code, String label, String text})> get progressChips => [
  (
    code: 'on_track',
    label: tr('Đúng tiến độ', 'On track'),
    text: tr('Công việc đang đúng tiến độ.', 'Work is on track.'),
  ),
  (
    code: 'late',
    label: tr('Chậm 1–2 ngày', '1–2 days behind'),
    text: tr(
      'Công việc chậm khoảng 1–2 ngày so với kế hoạch.',
      'Work is about 1–2 days behind plan.',
    ),
  ),
  (
    code: 'needs_client',
    label: tr('Cần client phản hồi', 'Need client feedback'),
    text: tr(
      'Tôi cần client phản hồi để tiếp tục.',
      'I need feedback from the client to continue.',
    ),
  ),
];
