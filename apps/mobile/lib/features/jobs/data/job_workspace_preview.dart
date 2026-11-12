import 'package:flutter/material.dart';

import 'job_preview.dart';

typedef JobBudget = ({int minimum, int maximum});
typedef SuggestedJob = ({
  JobPreview job,
  int score,
  int daysAgo,
  int applicants,
});

String budgetInput(int value) => value.toString().replaceAllMapped(
  RegExp(r'\B(?=(\d{3})+(?!\d))'),
  (_) => ',',
);

enum ManagedJobStatus {
  open('Đang nhận proposal'),
  active('Đang thực hiện'),
  closed('Đã đóng');

  const ManagedJobStatus(this.label);
  final String label;
}

enum ProposalStatus { pending, accepted, declined }

class PreviewProposal {
  const PreviewProposal(
    this.name,
    this.avatar,
    this.price,
    this.days,
    this.rating,
    this.reviews,
    this.skills,
    this.intro,
  );

  final String name, avatar, price, rating, intro;
  final int days, reviews;
  final List<String> skills;
}

class ManagedJob {
  ManagedJob({
    required this.id,
    required this.job,
    required this.postedAt,
    this.deadline,
    this.daysRemaining,
    this.viewedProposals = 0,
    this.proposals = const [],
    this.status = ManagedJobStatus.open,
    this.closedAt,
    this.closeReason,
  }) : selected = proposals.firstOrNull;

  final String id;
  final JobPreview job;
  final DateTime postedAt;
  final DateTime? deadline;
  final int? daysRemaining;
  final int viewedProposals;
  final List<PreviewProposal> proposals;
  final _decisions = <PreviewProposal, ProposalStatus>{};
  PreviewProposal? selected;
  ManagedJobStatus status;
  DateTime? closedAt;
  String? closeReason;

  ProposalStatus decision(PreviewProposal proposal) =>
      _decisions[proposal] ?? ProposalStatus.pending;

  int get acceptedCount => _decisions.values
      .where((value) => value == ProposalStatus.accepted)
      .length;
}

class JobWorkspacePreview extends ChangeNotifier {
  final _jobs = [
    ManagedJob(
      id: 'nft-marketplace',
      job: recommendations[0].job,
      postedAt: DateTime(2025, 4, 10),
      deadline: DateTime(2025, 4, 30),
      daysRemaining: 12,
      viewedProposals: 3,
      proposals: _proposals,
    ),
    ManagedJob(
      id: 'dashboard',
      job: recommendations[1].job,
      postedAt: DateTime(2025, 4, 12),
      status: ManagedJobStatus.active,
    ),
    ManagedJob(
      id: 'contract-audit',
      job: recommendations[2].job,
      postedAt: DateTime(2025, 4, 10),
      status: ManagedJobStatus.closed,
      closedAt: DateTime(2025, 4, 20, 14, 30),
      closeReason: 'Đã hoàn tất đợt tuyển dụng.',
    ),
  ];
  int _nextDraftId = 0;

  Iterable<ManagedJob> withStatus(ManagedJobStatus status) =>
      _jobs.where((job) => job.status == status);

  ManagedJob? find(String? id) =>
      _jobs.where((job) => job.id == id).firstOrNull;

  void publish(JobPreview job) {
    _jobs.insert(
      0,
      ManagedJob(
        id: 'draft-${++_nextDraftId}',
        job: job,
        postedAt: DateTime.now(),
      ),
    );
    notifyListeners();
  }

  void select(ManagedJob job, PreviewProposal proposal) {
    if (job.status != ManagedJobStatus.open ||
        job.decision(proposal) == ProposalStatus.declined) {
      return;
    }
    job.selected = job.selected == proposal ? null : proposal;
    notifyListeners();
  }

  void decide(ManagedJob job, PreviewProposal proposal, ProposalStatus status) {
    if (job.status != ManagedJobStatus.open) return;
    if (status == ProposalStatus.accepted) {
      job._decisions.removeWhere(
        (_, value) => value == ProposalStatus.accepted,
      );
      job.selected = proposal;
    } else if (status == ProposalStatus.declined && job.selected == proposal) {
      job.selected = null;
    }
    job._decisions[proposal] = status;
    notifyListeners();
  }

  void close(ManagedJob job, String reason) {
    if (job.status == ManagedJobStatus.closed) return;
    job.status = ManagedJobStatus.closed;
    job.closedAt = DateTime.now();
    job.closeReason = reason;
    notifyListeners();
  }

  void delete(ManagedJob job) {
    if (_jobs.remove(job)) notifyListeners();
  }

  static const recommendations = <SuggestedJob>[
    (
      job: JobPreview(
        title: 'Xây dựng marketplace NFT',
        company: 'MetaVerse Labs',
        budget: '30–45 triệu ₫',
        minimumVnd: 30000000,
        duration: '6–10 tuần',
        skills: ['Solidity', 'React', 'Node.js', 'Web3', 'Smart Contract'],
        description:
            'Xây dựng marketplace NFT hoàn chỉnh với smart contract, '
            'ví tích hợp và giao diện hiện đại. Ưu tiên team có kinh nghiệm về Web3.',
        icon: Icons.token_outlined,
        matched: true,
      ),
      score: 96,
      daysAgo: 3,
      applicants: 12,
    ),
    (
      job: JobPreview(
        title: 'Website DeFi Dashboard',
        company: 'BlockFin',
        budget: '20–30 triệu ₫',
        minimumVnd: 20000000,
        duration: '4–8 tuần',
        skills: ['React', 'Next.js', 'TypeScript', 'Web3', 'Chart.js'],
        description:
            'Phát triển dashboard DeFi với biểu đồ realtime, tích hợp ví '
            'và phân tích dữ liệu on-chain.',
        category: 'Frontend',
        icon: Icons.dashboard_outlined,
        color: Color(0xFF07113A),
        matched: true,
      ),
      score: 92,
      daysAgo: 1,
      applicants: 8,
    ),
    (
      job: JobPreview(
        title: 'Smart Contract Audit & Optimize',
        company: 'ChainSafe',
        budget: '25–38 triệu ₫',
        minimumVnd: 25000000,
        duration: '2–4 tuần',
        skills: ['Solidity', 'Security', 'Blockchain', 'DeFi'],
        description:
            'Kiểm tra, audit và tối ưu smart contract cho dự án DeFi. '
            'Ưu tiên ứng viên có kinh nghiệm bảo mật.',
        category: 'Blockchain',
        icon: Icons.verified_user_outlined,
        color: Color(0xFF1D4ED8),
        matched: true,
      ),
      score: 88,
      daysAgo: 2,
      applicants: 6,
    ),
  ];

  static const _proposals = [
    PreviewProposal(
      'Nguyễn Minh Khoa',
      'khoa',
      '37,5 triệu ₫',
      20,
      '4.9',
      42,
      ['Solidity', 'React', 'Node.js', 'Web3'],
      'Chào anh/chị, tôi có kinh nghiệm xây dựng NFT marketplace và tích hợp ví.',
    ),
    PreviewProposal(
      'Trần Thị Mai',
      'mai',
      '30 triệu ₫',
      18,
      '4.8',
      28,
      ['Web3', 'Next.js', 'Smart Contract', 'UI/UX'],
      'Tôi từng triển khai ba dự án NFT marketplace và có thể bàn giao theo giai đoạn.',
    ),
    PreviewProposal(
      'Lê Hoàng Nam',
      'nam',
      '45 triệu ₫',
      25,
      '4.7',
      36,
      ['Solidity', 'Blockchain', 'React', 'AWS'],
      'Đề xuất giải pháp full-stack với bảo mật và khả năng mở rộng.',
    ),
  ];
}
