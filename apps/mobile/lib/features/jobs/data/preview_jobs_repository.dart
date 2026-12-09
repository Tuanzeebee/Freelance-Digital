// vi-only-file: preview-mode demo data stands in for user content.
import '../../../shared/widgets/project_limit.dart';
import 'dart:typed_data';

import '../../../core/network/api_exception.dart';
import 'job_models.dart';
import 'jobs_repository.dart';

ApiException _fail(int status, String code) =>
    ApiException.fromResponse(status, {
      'error': {'code': code},
    });

/// The demo build (no `PROVA_API_BASE_URL`): sample jobs, proposals and
/// invitations kept in memory. The demo user both posts and applies.
class PreviewJobsRepository implements JobsRepository {
  PreviewJobsRepository() {
    final now = DateTime.now();
    for (final (i, j) in _samples.indexed) {
      _jobs[j.id] = j.copyWith(
        publishedAt: now.subtract(Duration(days: i * 2 + 1)),
      );
    }
    _mine.addAll(['mine-nft', 'mine-dashboard', 'mine-audit']);
    _proposals.addAll([
      Proposal(
        id: 'p-khoa',
        jobId: 'mine-nft',
        freelancerId: 'khoa',
        priceVnd: 37500000,
        days: 42,
        coverLetter:
            'Chào anh/chị, tôi có kinh nghiệm xây dựng NFT marketplace và tích hợp ví.',
        createdAt: now.subtract(const Duration(days: 1)),
      ),
      Proposal(
        id: 'p-mai',
        jobId: 'mine-nft',
        freelancerId: 'mai',
        priceVnd: 30000000,
        days: 56,
        coverLetter:
            'Tôi từng triển khai ba dự án NFT marketplace và có thể bàn giao theo giai đoạn.',
        createdAt: now.subtract(const Duration(days: 2)),
      ),
    ]);
    _applied.addAll([
      MyProposal(
        proposal: Proposal(
          id: 'my-staking',
          jobId: 'staking',
          freelancerId: 'me',
          priceVnd: 80000000,
          days: 45,
          createdAt: now.subtract(const Duration(days: 2)),
        ),
        jobTitle: _samples[0].title,
        jobStatus: JobStatus.open,
      ),
      MyProposal(
        proposal: Proposal(
          id: 'my-defi',
          jobId: 'defi-ui',
          freelancerId: 'me',
          priceVnd: 25000000,
          days: 21,
          createdAt: now.subtract(const Duration(days: 7)),
        ),
        jobTitle: _samples[3].title,
        jobStatus: JobStatus.open,
        rejected: true,
      ),
    ]);
    _invites.add((
      invitation: Invitation(
        id: 'inv-mobile',
        jobId: 'web3-mobile',
        freelancerId: 'me',
        message: 'Hồ sơ của bạn rất phù hợp với dự án này.',
        createdAt: now.subtract(const Duration(hours: 5)),
      ),
      jobTitle: _samples[2].title,
      jobStatus: JobStatus.open,
    ));
  }

  final _jobs = <String, Job>{};
  final _mine = <String>[];
  final _signed = <String>{};
  final _proposals = <Proposal>[];
  final _applied = <MyProposal>[];
  final _invites = <MyInvitation>[];
  final _sent = <Invitation>[];
  final _attachments = <String, List<Attachment>>{};
  var _next = 0;

  static const _cards = <String, ProfileCard>{
    'khoa': (
      accountId: 'khoa',
      username: 'khoa',
      displayName: 'Nguyễn Minh Khoa',
      headline: 'Blockchain Developer',
      avatarUrl: null,
      ratingAvg: 4.9,
      ratingCount: 128,
      kycVerified: true,
      skills: ['Solidity', 'React', 'Node.js', 'Web3'],
    ),
    'mai': (
      accountId: 'mai',
      username: 'mai',
      displayName: 'Trần Thị Mai',
      headline: 'Fullstack Web3 Developer',
      avatarUrl: null,
      ratingAvg: 4.8,
      ratingCount: 96,
      kycVerified: true,
      skills: ['Web3', 'Next.js', 'Smart Contract', 'UI/UX'],
    ),
  };

  static final _samples = <Job>[
    const Job(
      id: 'staking',
      status: JobStatus.open,
      title: 'Xây dựng dApp staking trên Ethereum',
      category: JobCategory.blockchain,
      projectType: ProjectType.oneTime,
      level: JobLevel.expert,
      skills: ['React', 'Smart Contract', 'Next.js', 'UI/UX'],
      description:
          'Cần xây dựng dApp staking với giao diện hiện đại, bảo mật cao và tích hợp ví Web3.',
      deliverables: ['Smart contract staking', 'Giao diện web'],
      budgetType: 'range',
      budgetMinVnd: 50000000,
      budgetMaxVnd: 120000000,
      durationDays: 60,
    ),
    const Job(
      id: 'nft-market',
      status: JobStatus.open,
      title: 'NFT Marketplace (Frontend + Smart Contract)',
      category: JobCategory.blockchain,
      projectType: ProjectType.oneTime,
      level: JobLevel.intermediate,
      skills: ['React', 'Solidity', 'TypeScript', 'Tailwind CSS'],
      description:
          'Xây dựng NFT marketplace với tính năng mint, trading và tích hợp ví đa chuỗi.',
      deliverables: ['Marketplace', 'Smart contract'],
      budgetType: 'range',
      budgetMinVnd: 35000000,
      budgetMaxVnd: 70000000,
      durationDays: 45,
      visibility: JobVisibility.nda,
      summary: 'Marketplace NFT cho một studio game, chi tiết sau khi ký NDA.',
      ndaPenaltyVnd: 50000000,
    ),
    const Job(
      id: 'web3-mobile',
      status: JobStatus.open,
      title: 'Web3 Mobile App',
      category: JobCategory.programming,
      projectType: ProjectType.longTerm,
      level: JobLevel.intermediate,
      skills: ['React Native', 'Web3', 'Firebase', 'UI/UX'],
      description:
          'Phát triển ứng dụng mobile kết nối ví Web3, quản lý tài sản và staking.',
      deliverables: ['Ứng dụng Android/iOS'],
      budgetType: 'range',
      budgetMinVnd: 70000000,
      budgetMaxVnd: 140000000,
      durationDays: 90,
    ),
    const Job(
      id: 'defi-ui',
      status: JobStatus.open,
      title: 'Thiết kế UI/UX cho DeFi Dashboard',
      category: JobCategory.design,
      projectType: ProjectType.oneTime,
      level: JobLevel.intermediate,
      skills: ['Figma', 'UI/UX', 'DeFi', 'Design System'],
      description:
          'Thiết kế dashboard quản lý tài sản DeFi rõ ràng, trực quan và dễ sử dụng.',
      deliverables: ['File Figma', 'Design system'],
      budgetType: 'range',
      budgetMinVnd: 20000000,
      budgetMaxVnd: 35000000,
      durationDays: 28,
    ),
    const Job(
      id: 'mine-nft',
      status: JobStatus.open,
      title: 'Xây dựng marketplace NFT',
      clientId: 'me',
      category: JobCategory.blockchain,
      projectType: ProjectType.oneTime,
      level: JobLevel.expert,
      skills: ['Solidity', 'React', 'Node.js', 'Web3', 'Smart Contract'],
      description:
          'Xây dựng marketplace NFT hoàn chỉnh với smart contract, ví tích hợp và giao diện hiện đại. Ưu tiên team có kinh nghiệm về Web3.',
      deliverables: ['Smart contract', 'Web app'],
      budgetType: 'range',
      budgetMinVnd: 30000000,
      budgetMaxVnd: 45000000,
      durationDays: 70,
    ),
    const Job(
      id: 'mine-dashboard',
      status: JobStatus.draft,
      title: 'Website DeFi Dashboard',
      clientId: 'me',
      category: JobCategory.programming,
      skills: ['React', 'Next.js', 'TypeScript', 'Web3'],
      description:
          'Phát triển dashboard DeFi với biểu đồ realtime, tích hợp ví và phân tích dữ liệu on-chain.',
      budgetType: 'range',
      budgetMinVnd: 20000000,
      budgetMaxVnd: 30000000,
      durationDays: 56,
    ),
    const Job(
      id: 'mine-audit',
      status: JobStatus.closed,
      title: 'Smart Contract Audit & Optimize',
      clientId: 'me',
      category: JobCategory.blockchain,
      skills: ['Solidity', 'Security', 'Blockchain', 'DeFi'],
      description:
          'Kiểm tra, audit và tối ưu smart contract cho dự án DeFi. Ưu tiên ứng viên có kinh nghiệm bảo mật.',
      budgetType: 'range',
      budgetMinVnd: 25000000,
      budgetMaxVnd: 38000000,
      durationDays: 28,
      closeReason: 'Đã hoàn tất đợt tuyển dụng.',
    ),
  ];

  JobView _view(Job j) {
    final summary = j.isNda && j.clientId != 'me' && !_signed.contains(j.id);
    return JobView(
      job: summary
          ? Job(
              id: j.id,
              status: j.status,
              title: j.title,
              category: j.category,
              skills: j.skills,
              budgetType: j.budgetType,
              budgetMinVnd: j.budgetMinVnd,
              budgetMaxVnd: j.budgetMaxVnd,
              durationDays: j.durationDays,
              visibility: j.visibility,
              summary: j.summary,
              ndaPenaltyVnd: j.ndaPenaltyVnd,
              publishedAt: j.publishedAt,
            )
          : j,
      attachments: summary ? const [] : _attachments[j.id] ?? const [],
      applicantsCount: _proposals.where((p) => p.jobId == j.id).length,
      access: summary ? 'summary' : 'full',
    );
  }

  Job _get(String id) => _jobs[id] ?? (throw _fail(404, 'NOT_FOUND'));

  @override
  Future<JobPage> openJobs({
    JobCategory? category,
    String? q,
    List<String>? skills,
    String? cursor,
  }) async {
    final query = q?.trim().toLowerCase() ?? '';
    final wanted = {
      for (final s in skills ?? const <String>[]) s.toLowerCase(),
    };
    return (
      items: [
        for (final j in _jobs.values)
          if (j.status == JobStatus.open &&
              j.clientId != 'me' &&
              (category == null || j.category == category) &&
              (query.isEmpty ||
                  '${j.title} ${j.skills.join(' ')}'.toLowerCase().contains(
                    query,
                  )) &&
              (wanted.isEmpty ||
                  j.skills.any((s) => wanted.contains(s.toLowerCase()))))
            _view(j),
      ],
      nextCursor: null,
    );
  }

  @override
  Future<JobView> job(String id) async => _view(_get(id));

  @override
  Future<ProjectLimit> jobLimit() async => ProjectLimit(
    active: _mine.where((id) => _jobs[id]?.status == JobStatus.open).length,
    limit: 7,
  );

  @override
  Future<JobPage> myJobs({JobStatus? status, String? cursor}) async => (
    items: [
      for (final id in _mine)
        if (status == null || _jobs[id]?.status == status) _view(_jobs[id]!),
    ],
    nextCursor: null,
  );

  @override
  Future<JobStats> stats() async {
    int n(JobStatus s) => _mine.where((id) => _jobs[id]?.status == s).length;
    return (
      draft: n(JobStatus.draft),
      open: n(JobStatus.open),
      closed: n(JobStatus.closed),
      newApplicants: _proposals
          .where((p) => p.clientStatus == ClientStatus.newly)
          .length,
      pendingInvitations: _sent.where((i) => i.status == 'invited').length,
    );
  }

  Job _fromInput(String id, JobStatus status, Map<String, Object?> i) => Job(
    id: id,
    status: status,
    clientId: 'me',
    title: i['title'] as String? ?? '',
    category: JobCategory.of(i['category']),
    projectType: ProjectType.of(i['project_type']),
    level: JobLevel.of(i['level']),
    skills: [...?(i['skills'] as List?)?.cast<String>()],
    description: i['description'] as String? ?? '',
    deliverables: [...?(i['deliverables'] as List?)?.cast<String>()],
    targetAudience: i['target_audience'] as String? ?? '',
    figmaUrl: i['figma_url'] as String? ?? '',
    budgetType: i['budget_type'] as String? ?? '',
    budgetMinVnd: i['budget_min_vnd'] as int? ?? 0,
    budgetMaxVnd: i['budget_max_vnd'] as int? ?? 0,
    durationDays: i['duration_days'] as int? ?? 0,
    deadline: i['deadline'] as String? ?? '',
    visibility: JobVisibility.of(i['visibility']),
    summary: i['summary'] as String? ?? '',
    ndaPenaltyVnd: i['nda_penalty_vnd'] as int? ?? 0,
    ndaTemplate: i['nda_template'] as String? ?? '',
    createdAt: DateTime.now(),
  );

  @override
  Future<Job> create(Map<String, Object?> input) async {
    final job = _fromInput('draft-${++_next}', JobStatus.draft, input);
    _jobs[job.id] = job;
    _mine.insert(0, job.id);
    return job;
  }

  @override
  Future<Job> update(String id, Map<String, Object?> input) async =>
      _jobs[id] = _fromInput(
        id,
        _get(id).status,
        input,
      ).copyWith(publishedAt: _get(id).publishedAt);

  @override
  Future<Job> publish(String id, {String? ndaHash}) async => _jobs[id] = _get(
    id,
  ).copyWith(status: JobStatus.open, publishedAt: DateTime.now());

  @override
  Future<Job> close(String id, String reason) async =>
      _jobs[id] = _get(id).copyWith(
        status: JobStatus.closed,
        closeReason: reason,
        closedAt: DateTime.now(),
      );

  @override
  Future<Job> reopen(String id, String deadline) async => _jobs[id] = _get(
    id,
  ).copyWith(status: JobStatus.open, deadline: deadline, closeReason: '');

  @override
  Future<void> delete(String id) async {
    _jobs.remove(id);
    _mine.remove(id);
  }

  @override
  Future<List<JobRevision>> revisions(String id) async => const [];

  @override
  Future<NdaTerms> nda(String id) async {
    final j = _get(id);
    return (
      version: 1,
      text:
          'THỎA THUẬN BẢO MẬT (bản demo)\n\nBên nhận cam kết không tiết lộ thông tin của dự án "${j.title}" cho bên thứ ba.',
      penaltyVnd: j.ndaPenaltyVnd,
      ndaHash: 'demo-${j.id}',
      accepted: _signed.contains(id),
    );
  }

  @override
  Future<List<NdaTemplate>> ndaTemplates() async => const [
    (code: 'nda-v1', name: 'NDA tiêu chuẩn (demo)', articles: []),
  ];

  @override
  Future<void> acceptNda(String id, String ndaHash) async => _signed.add(id);

  @override
  Future<Proposal> apply(
    String jobId,
    int priceVnd,
    int days,
    String letter,
  ) async {
    final job = _get(jobId);
    if (job.clientId == 'me') throw _fail(403, 'OWN_JOB');
    if (_applied.any(
      (m) => m.proposal.jobId == jobId && m.proposal.status == 'submitted',
    )) {
      throw _fail(409, 'ALREADY_APPLIED');
    }
    final p = Proposal(
      id: 'my-${++_next}',
      jobId: jobId,
      freelancerId: 'me',
      priceVnd: priceVnd,
      days: days,
      coverLetter: letter,
      createdAt: DateTime.now(),
    );
    _applied.insert(
      0,
      MyProposal(proposal: p, jobTitle: job.title, jobStatus: job.status),
    );
    return p;
  }

  @override
  Future<List<MyProposal>> myProposals() async => List.of(_applied);

  @override
  Future<void> withdraw(String proposalId) async {
    final i = _applied.indexWhere((m) => m.proposal.id == proposalId);
    if (i < 0) return;
    _applied[i] = _applied[i].copyWith(
      proposal: _applied[i].proposal.copyWith(status: 'withdrawn'),
    );
  }

  @override
  Future<void> reconfirm(
    String proposalId,
    int revision,
    int price,
    int days,
  ) async {
    final i = _applied.indexWhere((m) => m.proposal.id == proposalId);
    if (i < 0) return;
    _applied[i] = _applied[i].copyWith(
      proposal: _applied[i].proposal.copyWith(
        priceVnd: price,
        days: days,
        reconfirmRevision: null,
      ),
    );
  }

  @override
  Future<List<Proposal>> proposals(String jobId) async => [
    for (final p in _proposals)
      if (p.jobId == jobId && p.clientStatus != ClientStatus.rejected) p,
  ];

  @override
  Future<void> setClientStatus(
    String jobId,
    String pid,
    ClientStatus status,
  ) async {
    final i = _proposals.indexWhere((p) => p.id == pid);
    if (i >= 0) _proposals[i] = _proposals[i].copyWith(clientStatus: status);
  }

  @override
  /// The demo contracts' draft for this job.
  Future<String> createContract(String jobId, String proposalId) async =>
      'c-draft';

  @override
  Future<InviteResult> invite(
    String jobId,
    List<String> ids,
    String message,
  ) async {
    final skipped = <({String freelancerId, String reason})>[];
    var invited = 0;
    for (final id in ids) {
      if (_sent.any((i) => i.jobId == jobId && i.freelancerId == id)) {
        skipped.add((freelancerId: id, reason: 'already_invited'));
        continue;
      }
      invited++;
      _sent.add(
        Invitation(
          id: 'sent-${++_next}',
          jobId: jobId,
          freelancerId: id,
          message: message,
          createdAt: DateTime.now(),
        ),
      );
    }
    return (invited: invited, skipped: skipped);
  }

  @override
  Future<List<Invitation>> invitations(String jobId) async => [
    for (final i in _sent.reversed)
      if (i.jobId == jobId) i,
  ];

  @override
  Future<List<MyInvitation>> myInvitations() async => List.of(_invites);

  @override
  Future<void> declineInvitation(String invitationId) async {
    final i = _invites.indexWhere((m) => m.invitation.id == invitationId);
    if (i < 0) return;
    final m = _invites[i];
    _invites[i] = (
      invitation: m.invitation.copyWith(status: 'declined'),
      jobTitle: m.jobTitle,
      jobStatus: m.jobStatus,
    );
  }

  @override
  Future<Map<String, ProfileCard>> profileCards(List<String> ids) async => {
    for (final id in ids)
      if (_cards[id] case final card?) id: card,
  };

  @override
  Future<List<MatchedFreelancer>> match(Job job, {int topK = 10}) async => [
    for (final (i, c) in _cards.values.indexed)
      (
        id: c.accountId,
        username: c.username,
        displayName: c.displayName ?? c.username,
        avatarUrl: null,
        title: c.headline ?? '',
        skills: c.skills,
        rating: c.ratingAvg,
        score: 0.92 - i * 0.05,
      ),
  ];

  /// Sample numbers for the demo: a day rate × work days, labelled low
  /// confidence.
  @override
  Future<BudgetSuggestion> budget({
    required JobCategory category,
    JobLevel? level,
    String? title,
    List<String> skills = const [],
    int? effortDays,
  }) async {
    final days = effortDays ?? 20;
    const lo = 800000, mid = 1200000, hi = 1800000;
    return (
      p25: lo * days,
      p50: mid * days,
      p75: hi * days,
      effortDays: days,
      dayRateLo: lo,
      dayRateMid: mid,
      dayRateHi: hi,
      confidence: 'low',
    );
  }

  @override
  Future<Attachment> uploadAttachment(
    String jobId,
    String filename,
    Uint8List bytes, {
    String purpose = 'brief',
  }) async {
    final a = Attachment(
      id: 'file-${++_next}',
      filename: filename,
      sizeBytes: bytes.length,
      scanStatus: 'clean',
      purpose: purpose,
    );
    (_attachments[jobId] ??= []).add(a);
    return a;
  }

  @override
  Future<void> deleteAttachment(String jobId, String attachmentId) async =>
      _attachments[jobId]?.removeWhere((a) => a.id == attachmentId);

  @override
  Future<Uint8List> attachmentBytes(String jobId, String attachmentId) async =>
      Uint8List(0);
}
