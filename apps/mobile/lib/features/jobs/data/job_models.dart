import 'package:freezed_annotation/freezed_annotation.dart';
import '../../../core/config/app_prefs.dart';

part 'job_models.freezed.dart';

/// The six categories job-service accepts (X7).
enum JobCategory {
  design('Thiết kế', 'Design'),
  programming('Lập trình', 'Programming'),
  blockchain('Blockchain'),
  writing('Viết lách', 'Writing'),
  marketing('Marketing'),
  music('Âm nhạc', 'Music');

  const JobCategory(this._label, [this._labelEn]);
  final String _label;
  final String? _labelEn;
  String get label => _labelEn == null ? _label : tr(_label, _labelEn);

  static JobCategory? of(Object? v) =>
      values.where((c) => c.name == v).firstOrNull;
}

enum JobLevel {
  beginner('Cơ bản', 'Entry'),
  intermediate('Trung bình', 'Intermediate'),
  expert('Chuyên gia', 'Expert');

  const JobLevel(this._label, [this._labelEn]);
  final String _label;
  final String? _labelEn;
  String get label => _labelEn == null ? _label : tr(_label, _labelEn);

  static JobLevel? of(Object? v) =>
      values.where((c) => c.name == v).firstOrNull;
}

enum ProjectType {
  oneTime('one_time', 'Một lần', 'One-time'),
  longTerm('long_term', 'Dài hạn', 'Ongoing');

  const ProjectType(this.api, this._label, [this._labelEn]);
  final String api, _label;
  final String? _labelEn;
  String get label => _labelEn == null ? _label : tr(_label, _labelEn);

  static ProjectType? of(Object? v) =>
      values.where((c) => c.api == v).firstOrNull;
}

enum JobVisibility {
  public('Công khai', 'Public'),
  anonymous('Ẩn danh', 'Anonymous'),
  nda('NDA');

  const JobVisibility(this._label, [this._labelEn]);
  final String _label;
  final String? _labelEn;
  String get label => _labelEn == null ? _label : tr(_label, _labelEn);

  static JobVisibility of(Object? v) =>
      values.where((c) => c.name == v).firstOrNull ?? public;
}

enum JobStatus {
  draft('Nháp', 'Draft'),
  open('Đang mở', 'Open'),
  closed('Đã đóng', 'Closed');

  const JobStatus(this._label, [this._labelEn]);
  final String _label;
  final String? _labelEn;
  String get label => _labelEn == null ? _label : tr(_label, _labelEn);

  static JobStatus of(Object? v) =>
      values.where((c) => c.name == v).firstOrNull ?? closed;
}

/// job-service limits, as web `lib/jobs.ts`.
abstract final class JobLimits {
  static const minVnd = 100000, maxVnd = 2000000000, maxDays = 365;
  static const minLetter = 50, maxLetter = 1000;
  static const maxSummary = 300, maxInviteMessage = 500, maxInvites = 20;
  static const maxAttachments = 10, maxAttachmentBytes = 50 << 20;
}

String? _text(Object? v) => v is String && v.isNotEmpty ? v : null;
int _int(Object? v) => v is num ? v.toInt() : int.tryParse('$v') ?? 0;
DateTime? _time(Object? v) => v is String ? DateTime.tryParse(v) : null;
List<String> _strings(Object? v) => [
  if (v is List)
    for (final s in v)
      if (s is String) s,
];
List<Map<String, Object?>> _maps(Object? v) => [
  if (v is List)
    for (final m in v)
      if (m is Map) m.cast<String, Object?>(),
];

@freezed
abstract class Job with _$Job {
  const Job._();

  const factory Job({
    required String id,
    required JobStatus status,
    required String title,
    String? clientId,
    JobCategory? category,
    ProjectType? projectType,
    JobLevel? level,
    @Default(<String>[]) List<String> skills,
    @Default('') String description,
    @Default(<String>[]) List<String> deliverables,
    @Default('') String targetAudience,
    @Default('') String figmaUrl,

    /// `fixed`, `range` or '' (a draft without a budget yet).
    @Default('') String budgetType,
    @Default(0) int budgetMinVnd,
    @Default(0) int budgetMaxVnd,
    @Default(0) int durationDays,

    /// The client's work-day estimate (ADR-013), set on web; 0 = not set.
    @Default(0) int effortDays,

    /// `YYYY-MM-DD` (a calendar date, not an instant) or ''.
    @Default('') String deadline,
    @Default(JobVisibility.public) JobVisibility visibility,
    @Default('') String summary,
    @Default(0) int ndaPenaltyVnd,
    @Default('') String ndaTemplate,

    /// `template` or `file` (a PDF uploaded on web); '' when not an NDA job.
    @Default('') String ndaMode,
    String? ndaFileId,

    /// The articles as the client saved them (template mode).
    @Default(<NdaArticle>[]) List<NdaArticle> ndaArticles,
    @Default('') String closeReason,
    DateTime? publishedAt,
    DateTime? closedAt,
    DateTime? createdAt,
  }) = _Job;

  factory Job.fromApi(Map<String, Object?> j) => Job(
    id: j['id']! as String,
    status: JobStatus.of(j['status']),
    title: j['title'] as String? ?? '',
    clientId: _text(j['client_id']),
    category: JobCategory.of(j['category']),
    projectType: ProjectType.of(j['project_type']),
    level: JobLevel.of(j['level']),
    skills: _strings(j['skills']),
    description: j['description'] as String? ?? '',
    deliverables: _strings(j['deliverables']),
    targetAudience: j['target_audience'] as String? ?? '',
    figmaUrl: j['figma_url'] as String? ?? '',
    budgetType: j['budget_type'] as String? ?? '',
    budgetMinVnd: _int(j['budget_min_vnd']),
    budgetMaxVnd: _int(j['budget_max_vnd']),
    durationDays: _int(j['duration_days']),
    effortDays: _int(j['effort_days']),
    deadline: j['deadline'] as String? ?? '',
    visibility: JobVisibility.of(j['visibility']),
    summary: j['summary'] as String? ?? '',
    ndaPenaltyVnd: _int(j['nda_penalty_vnd']),
    ndaTemplate: j['nda_template'] as String? ?? '',
    ndaMode: j['nda_mode'] as String? ?? '',
    ndaFileId: _text(j['nda_file_id']),
    ndaArticles: _articles(j['nda_articles']),
    closeReason: j['close_reason'] as String? ?? '',
    publishedAt: _time(j['published_at']),
    closedAt: _time(j['closed_at']),
    createdAt: _time(j['created_at']),
  );

  bool get isNda => visibility == JobVisibility.nda;

  /// Closed because a contract was signed (`close_reason = hired`).
  bool get hired => status == JobStatus.closed && closeReason == 'hired';
}

/// A brief file, an NDA PDF or the logo (`purpose`). Only `clean` files open.
@freezed
abstract class Attachment with _$Attachment {
  const factory Attachment({
    required String id,
    required String filename,
    @Default(0) int sizeBytes,
    @Default('') String mimeType,

    /// pending, clean or rejected.
    @Default('pending') String scanStatus,
    @Default('') String rejectReason,
    @Default('brief') String purpose,
  }) = _Attachment;

  factory Attachment.fromApi(Map<String, Object?> j) => Attachment(
    id: j['id']! as String,
    filename: j['filename'] as String? ?? '',
    sizeBytes: _int(j['size_bytes']),
    mimeType: j['mime_type'] as String? ?? '',
    scanStatus: j['scan_status'] as String? ?? 'pending',
    rejectReason: j['reject_reason'] as String? ?? '',
    purpose: _text(j['purpose']) ?? 'brief',
  );
}

@freezed
abstract class JobView with _$JobView {
  const JobView._();

  const factory JobView({
    required Job job,
    @Default(<Attachment>[]) List<Attachment> attachments,
    @Default(0) int applicantsCount,

    /// `summary`: an NDA job its reader has not signed (no description,
    /// deliverables, audience, Figma or files).
    @Default('full') String access,
  }) = _JobView;

  factory JobView.fromApi(Map<String, Object?> j) => JobView(
    job: Job.fromApi((j['job']! as Map).cast()),
    attachments: [
      for (final a in _maps(j['attachments'])) Attachment.fromApi(a),
    ],
    applicantsCount: _int(j['applicants_count']),
    access: j['access'] as String? ?? 'full',
  );

  bool get summaryOnly => access == 'summary';
}

typedef JobPage = ({List<JobView> items, String? nextCursor});

JobPage jobPageFromApi(Object? d) {
  final m = (d! as Map).cast<String, Object?>();
  return (
    items: [for (final v in _maps(m['items'])) JobView.fromApi(v)],
    nextCursor: _text(m['next_cursor']),
  );
}

/// The client's triage of a proposal; the freelancer only learns `rejected`.
enum ClientStatus {
  newly('new'),
  viewed('viewed'),
  shortlisted('shortlisted'),
  rejected('rejected');

  const ClientStatus(this.api);
  final String api;

  static ClientStatus of(Object? v) =>
      values.where((c) => c.api == v).firstOrNull ?? newly;
}

@freezed
abstract class Proposal with _$Proposal {
  const factory Proposal({
    required String id,
    required String jobId,
    required String freelancerId,
    required int priceVnd,
    required int days,
    @Default('') String coverLetter,

    /// submitted or withdrawn.
    @Default('submitted') String status,
    @Default(ClientStatus.newly) ClientStatus clientStatus,

    /// Set while the job's edit waits for this proposal's reconfirmation.
    int? reconfirmRevision,
    DateTime? createdAt,
    DateTime? reconfirmedAt,
  }) = _Proposal;

  factory Proposal.fromApi(Map<String, Object?> j) => Proposal(
    id: j['id']! as String,
    jobId: j['job_id'] as String? ?? '',
    freelancerId: j['freelancer_id'] as String? ?? '',
    priceVnd: _int(j['price_vnd']),
    days: _int(j['days']),
    coverLetter: j['cover_letter'] as String? ?? '',
    status: j['status'] as String? ?? 'submitted',
    clientStatus: ClientStatus.of(j['client_status']),
    reconfirmRevision: j['reconfirm_revision'] is num
        ? _int(j['reconfirm_revision'])
        : null,
    createdAt: _time(j['created_at']),
    reconfirmedAt: _time(j['reconfirmed_at']),
  );
}

/// What a freelancer sees of their proposal (X9).
enum ProposalState {
  sent('Đã gửi', 'Sent'),
  reconfirm('Cần xác nhận lại', 'Needs reconfirming'),
  rejected('Đã từ chối', 'Declined'),
  withdrawn('Đã rút', 'Withdrawn'),
  contract('Có hợp đồng', 'Contracted');

  const ProposalState(this._label, [this._labelEn]);
  final String _label;
  final String? _labelEn;
  String get label => _labelEn == null ? _label : tr(_label, _labelEn);
}

@freezed
abstract class MyProposal with _$MyProposal {
  const MyProposal._();

  const factory MyProposal({
    required Proposal proposal,
    required String jobTitle,
    required JobStatus jobStatus,
    @Default(false) bool rejected,

    /// Withdrawn because its contract was terminated (ADR-019), not by me.
    @Default(false) bool endedByTermination,

    /// A sent, signed or completed contract was made from it.
    @Default(false) bool hasContract,
  }) = _MyProposal;

  factory MyProposal.fromApi(Map<String, Object?> j) => MyProposal(
    proposal: Proposal.fromApi((j['proposal']! as Map).cast()),
    jobTitle: j['job_title'] as String? ?? '',
    jobStatus: JobStatus.of(j['job_status']),
    rejected: j['rejected'] == true,
    endedByTermination: j['ended_by_termination'] == true,
  );

  /// As web `MyProposalsView.tabOf`, plus the contract state (X9). A
  /// terminated contract stays under "Có hợp đồng".
  ProposalState get state => hasContract || endedByTermination
      ? ProposalState.contract
      : proposal.status == 'withdrawn'
      ? ProposalState.withdrawn
      : rejected
      ? ProposalState.rejected
      : proposal.reconfirmRevision != null && jobStatus == JobStatus.open
      ? ProposalState.reconfirm
      : ProposalState.sent;
}

@freezed
abstract class Invitation with _$Invitation {
  const factory Invitation({
    required String id,
    required String jobId,
    required String freelancerId,
    @Default('') String message,

    /// invited, viewed, applied or declined.
    @Default('invited') String status,
    DateTime? createdAt,
  }) = _Invitation;

  factory Invitation.fromApi(Map<String, Object?> j) => Invitation(
    id: j['id']! as String,
    jobId: j['job_id'] as String? ?? '',
    freelancerId: j['freelancer_id'] as String? ?? '',
    message: j['message'] as String? ?? '',
    status: j['status'] as String? ?? 'invited',
    createdAt: _time(j['created_at']),
  );
}

Map<String, String> get invitationLabels => {
  'invited': tr('Đã mời', 'Invited'),
  'viewed': tr('Đã xem', 'Viewed'),
  'applied': tr('Đã ứng tuyển', 'Applied'),
  'declined': tr('Đã từ chối', 'Declined'),
};

typedef MyInvitation = ({
  Invitation invitation,
  String jobTitle,
  JobStatus jobStatus,
});

MyInvitation myInvitationFromApi(Map<String, Object?> j) => (
  invitation: Invitation.fromApi((j['invitation']! as Map).cast()),
  jobTitle: j['job_title'] as String? ?? '',
  jobStatus: JobStatus.of(j['job_status']),
);

typedef InviteResult = ({
  int invited,
  List<({String freelancerId, String reason})> skipped,
});

Map<String, String> get skipReasons => {
  'already_invited': tr('đã được mời', 'already invited'),
  'already_applied': tr('đã ứng tuyển', 'already applied'),
  'own_account': tr('là tài khoản của bạn', 'is your own account'),
  'former_contractor': tr(
    'từng có hợp đồng bị chấm dứt ở job này',
    'had a terminated contract on this job',
  ),
};

typedef JobStats = ({
  int draft,
  int open,
  int closed,
  int newApplicants,
  int pendingInvitations,
});

/// One edit of a job: field → [old, new].
typedef JobRevision = ({
  int revision,
  Map<String, List<Object?>> changed,
  bool important,
  DateTime? createdAt,
});

JobRevision jobRevisionFromApi(Map<String, Object?> j) => (
  revision: _int(j['revision']),
  changed: {
    if (j['changed'] case final Map m)
      for (final e in m.entries)
        if (e.value is List) '${e.key}': (e.value as List).cast<Object?>(),
  },
  important: j['important'] == true,
  createdAt: _time(j['created_at']),
);

Map<String, String> get jobFieldLabels => {
  'title': tr('tiêu đề', 'title'),
  'category': tr('danh mục', 'category'),
  'project_type': tr('loại dự án', 'project type'),
  'level': tr('cấp độ', 'level'),
  'skills': tr('kỹ năng', 'skills'),
  'description': tr('mô tả', 'description'),
  'deliverables': tr('sản phẩm bàn giao', 'deliverables'),
  'target_audience': tr('đối tượng', 'audience'),
  'figma_url': 'link Figma',
  'budget_type': tr('ngân sách', 'budget'),
  'budget_min_vnd': tr('ngân sách', 'budget'),
  'budget_max_vnd': tr('ngân sách', 'budget'),
  'duration_days': tr('thời gian', 'duration'),
  'deadline': tr('hạn chót', 'deadline'),
  'summary': tr('tóm tắt', 'summary'),
};

typedef NdaArticle = ({String title, String body, bool locked});

List<NdaArticle> _articles(Object? v) => [
  for (final a in _maps(v))
    (
      title: a['title'] as String? ?? '',
      body: a['body'] as String? ?? '',
      locked: a['locked'] == true,
    ),
];

/// `GET /jobs/:id/nda`: the text to sign and the hash that names it.
typedef NdaTerms = ({
  int version,
  String text,
  int penaltyVnd,
  String ndaHash,
  bool accepted,
});

NdaTerms ndaTermsFromApi(Object? d) {
  final m = (d! as Map).cast<String, Object?>();
  return (
    version: _int(m['version']),
    text: m['text'] as String? ?? '',
    penaltyVnd: _int(m['penalty_vnd']),
    ndaHash: m['nda_hash'] as String? ?? '',
    accepted: m['accepted'] == true,
  );
}

typedef NdaTemplate = ({String code, String name, List<NdaArticle> articles});

NdaTemplate ndaTemplateFromApi(Map<String, Object?> j) => (
  code: j['code'] as String? ?? '',
  name: j['name'] as String? ?? '',
  articles: _articles(j['articles']),
);

/// `GET /profile-cards`: who a proposal or invitation is from.
typedef ProfileCard = ({
  String accountId,
  String username,
  String? displayName,
  String? headline,
  String? avatarUrl,
  double ratingAvg,
  int ratingCount,
  bool kycVerified,
  List<String> skills,
});

ProfileCard profileCardFromApi(Map<String, Object?> j) {
  final urls = j['avatar_urls'];
  return (
    accountId: j['account_id']! as String,
    username: j['username'] as String? ?? '',
    displayName: _text(j['display_name']),
    headline: _text(j['headline']),
    avatarUrl: urls is Map ? _text(urls['md']) ?? _text(urls['sm']) : null,
    ratingAvg: double.tryParse('${j['rating_avg']}') ?? 0,
    ratingCount: _int(j['rating_count']),
    kycVerified: j['kyc_verified'] == true,
    skills: _strings(j['skills']),
  );
}

/// `POST /matching/match` (ai-service JSON, no envelope).
typedef MatchedFreelancer = ({
  String id,
  String username,
  String displayName,
  String? avatarUrl,
  String title,
  List<String> skills,
  double rating,

  /// 0..1.
  double score,
});

MatchedFreelancer matchedFromApi(Map<String, Object?> j) => (
  id: j['id']! as String,
  username: j['username'] as String? ?? '',
  displayName: j['display_name'] as String? ?? '',
  avatarUrl: _text(j['avatar_url']),
  title: j['title'] as String? ?? '',
  skills: _strings(j['skills']),
  rating: (j['rating'] as num?)?.toDouble() ?? 0,
  score: (j['final_score'] as num?)?.toDouble() ?? 0,
);

/// `POST /pricing/job-budget` (ADR-013): VN day rate × work days.
typedef BudgetSuggestion = ({
  int p25,
  int p50,
  int p75,
  int effortDays,
  int dayRateLo,
  int dayRateMid,
  int dayRateHi,

  /// medium or low.
  String confidence,
});

BudgetSuggestion budgetFromApi(Object? d) {
  final m = (d! as Map).cast<String, Object?>();
  final rate = (m['day_rate'] as Map?) ?? const {};
  return (
    p25: _int(m['p25']),
    p50: _int(m['p50']),
    p75: _int(m['p75']),
    effortDays: _int(m['used_effort_days']),
    dayRateLo: _int(rate['lo']),
    dayRateMid: _int(rate['mid']),
    dayRateHi: _int(rate['hi']),
    confidence: m['confidence'] as String? ?? 'low',
  );
}

/// "2030-01-31" → "31/01/2030"; '' → '—'.
String formatDeadline(String ymd) =>
    ymd.isEmpty ? '—' : ymd.split('-').reversed.join('/');

/// A budget the AI pricing screen hands back to the post form (VND).
typedef JobBudget = ({int minimum, int maximum});
