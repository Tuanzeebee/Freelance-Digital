import 'dart:typed_data';

import '../../../core/network/api_exception.dart';
import '../../jobs/data/job_models.dart';
import 'board_models.dart';
import 'contract_models.dart';
import 'contract_rules.dart';
import 'contracts_repository.dart';

/// Demo contracts (no backend configured): the same models and rules, kept
/// in memory. The demo account is the client of one and the freelancer of
/// the others.
class PreviewContractsRepository implements ContractsRepository {
  PreviewContractsRepository({DateTime? now}) {
    final today = vnTodayYmd(now ?? DateTime.now());
    Milestone m(int seq, String title, int amount, int days) => Milestone(
      seq: seq,
      title: title,
      amountVnd: amount,
      dueDate: addDaysYmd(today, days),
    );
    const client = ContractParty(
      role: PartyRole.client,
      legalName: 'Công ty TNHH Prova Demo',
      address: '12 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh',
    );
    _views
      ..['c-draft'] = ContractView(
        contract: const Contract(
          id: 'c-draft',
          jobId: 'mine-nft',
          proposalId: 'p-khoa',
          territory: 'Việt Nam',
          field: 'Phần mềm',
        ),
        hash: 'h-draft-1',
        milestones: [m(1, 'Bàn giao toàn bộ', 37500000, 42)],
        parties: const [client],
        jobTitle: 'Xây dựng marketplace NFT',
        myRole: PartyRole.client,
        docText: _doc,
      )
      ..['c-sent'] = ContractView(
        contract: const Contract(
          id: 'c-sent',
          jobId: 'web3-mobile',
          status: ContractStatus.sent,
          version: 2,
          rightsKind: 'exclusive_license',
          licenseTermMonths: 24,
          territory: 'Toàn cầu',
          field: 'Ứng dụng di động',
        ),
        hash: 'h-sent-2',
        milestones: [
          m(1, 'Thiết kế màn hình', 8000000, 14),
          m(2, 'Ứng dụng hoàn chỉnh', 16000000, 35),
        ],
        parties: const [client],
        signedBy: const {PartyRole.client},
        jobTitle: 'Ứng dụng ví Web3 cho mobile',
        myRole: PartyRole.freelancer,
        docText: _doc,
      )
      ..['c-signed'] = ContractView(
        contract: const Contract(
          id: 'c-signed',
          jobId: 'staking',
          status: ContractStatus.signed,
          version: 1,
          territory: 'Việt Nam',
          field: 'DeFi',
        ),
        hash: 'h-signed-1',
        milestones: [m(1, 'Smart contract staking', 12000000, 10)],
        parties: const [
          client,
          ContractParty(
            role: PartyRole.freelancer,
            legalName: 'Nguyễn Văn Demo',
            address: '45 Lê Lợi, Đà Nẵng',
          ),
        ],
        signedBy: const {PartyRole.client, PartyRole.freelancer},
        jobTitle: 'Dashboard staking',
        myRole: PartyRole.freelancer,
        docText: _doc,
        progress: ProgressView(
          startMin: today,
          startMax: addDaysYmd(today, 10),
          reminders: const [(kind: 'plan_missing', level: 1, milestoneSeq: 0)],
          level: 1,
        ),
        deliveries: const DeliveriesView(
          milestones: [
            MilestoneDelivery(
              seq: 1,
              title: 'Smart contract staking',
              maxRevisions: 2,
            ),
          ],
        ),
      );
  }

  final _views = <String, ContractView>{};
  final _boards = <String, List<BoardColumn>>{};
  var _n = 0;

  static const _doc =
      'HỢP ĐỒNG DỊCH VỤ (bản demo)\n\n'
      'Điều 1. Phạm vi công việc theo job và các milestone bên dưới.\n'
      'Điều 2. Quyền đối với sản phẩm theo điều khoản đã chọn.\n'
      'Điều 3. Nghiệm thu từng milestone trong thời hạn đã thoả thuận.';

  ContractView _get(String id) =>
      _views[id] ??
      (throw const ApiException(status: 404, code: 'NOT_FOUND', message: ''));

  ContractView _put(ContractView v) => _views[v.contract.id] = v;

  @override
  Future<List<ContractListItem>> mine(PartyRole role) async => [
    for (final v in _views.values)
      if (v.myRole == role &&
          (role == PartyRole.client ||
              v.contract.status != ContractStatus.draft))
        ContractListItem(
          contract: v.contract,
          jobTitle: v.jobTitle,
          myRole: role,
          progressLevel: v.progress?.level ?? 0,
        ),
  ];

  @override
  Future<ContractView> get(String id) async => _get(id);

  @override
  Future<String> create(String jobId, String proposalId) async {
    final id = 'c-new-${++_n}';
    _put(
      ContractView(
        contract: Contract(id: id, jobId: jobId, proposalId: proposalId),
        hash: 'h-$id',
        milestones: [
          Milestone(
            seq: 1,
            title: 'Bàn giao toàn bộ',
            amountVnd: 10000000,
            dueDate: addDaysYmd(vnTodayYmd(DateTime.now()), 30),
          ),
        ],
        jobTitle: 'Job của bạn',
        myRole: PartyRole.client,
        docText: _doc,
      ),
    );
    return id;
  }

  ContractView _revise(
    ContractView v, {
    Contract? contract,
    List<Milestone>? milestones,
    List<ContractParty>? parties,
  }) {
    final c = contract ?? v.contract;
    return _put(
      ContractView(
        contract: _contract(c, version: c.version + 1),
        hash: 'h-${c.id}-${c.version + 1}',
        milestones: milestones ?? v.milestones,
        parties: parties ?? v.parties,
        jobTitle: v.jobTitle,
        myRole: v.myRole,
        docText: v.docText,
      ),
    );
  }

  @override
  Future<ContractView> update(String id, ContractTermsInput t) async {
    final v = _get(id);
    final c = v.contract;
    return _revise(
      v,
      contract: Contract(
        id: c.id,
        jobId: c.jobId,
        proposalId: c.proposalId,
        status: ContractStatus.draft,
        version: c.version,
        rightsKind: t.rightsKind,
        licenseTermMonths: t.licenseTermMonths,
        territory: t.territory,
        field: t.field,
        portfolio: t.portfolio,
        portfolioDays: t.portfolioDays,
      ),
      milestones: [
        for (final (i, m) in t.milestones.indexed)
          Milestone(
            seq: i + 1,
            title: m.title,
            amountVnd: m.amountVnd,
            dueDate: m.dueDate,
            reviewDays: m.reviewDays,
            maxRevisions: m.maxRevisions,
          ),
      ],
    );
  }

  @override
  Future<ContractView> setParty(
    String id,
    String legalName,
    String address, {
    List<BackgroundItem> background = const [],
  }) async {
    final v = _get(id);
    final me = v.myRole!;
    return _revise(
      v,
      parties: [
        for (final p in v.parties)
          if (p.role != me) p,
        ContractParty(
          role: me,
          legalName: legalName,
          address: address,
          background: background,
        ),
      ],
    );
  }

  ContractView _status(
    ContractView v,
    ContractStatus s, {
    Set<PartyRole>? signedBy,
  }) => _put(
    ContractView(
      contract: _contract(v.contract, status: s),
      hash: v.hash,
      milestones: v.milestones,
      parties: v.parties,
      signedBy: signedBy ?? v.signedBy,
      jobTitle: v.jobTitle,
      myRole: v.myRole,
      docText: v.docText,
      termination: v.termination,
      progress: v.progress,
      deliveries: v.deliveries,
    ),
  );

  @override
  Future<ContractView> send(String id) async =>
      _status(_get(id), ContractStatus.sent);

  @override
  Future<ContractView> sign(String id, int version, String hash) async {
    final v = _get(id);
    if (v.contract.version != version || v.hash != hash) {
      throw const ApiException(
        status: 409,
        code: 'CONTRACT_CHANGED',
        message: '',
      );
    }
    if (v.mine?.complete != true) {
      throw const ApiException(
        status: 400,
        code: 'PARTY_INFO_REQUIRED',
        message: '',
      );
    }
    final signed = {...v.signedBy, v.myRole!};
    if (signed.length < 2) {
      return _status(v, ContractStatus.sent, signedBy: signed);
    }
    final today = vnTodayYmd(DateTime.now());
    return _put(
      ContractView(
        contract: _contract(v.contract, status: ContractStatus.signed),
        hash: v.hash,
        milestones: v.milestones,
        parties: v.parties,
        signedBy: signed,
        jobTitle: v.jobTitle,
        myRole: v.myRole,
        docText: v.docText,
        progress: ProgressView(
          startMin: today,
          startMax: v.milestones.firstOrNull?.dueDate ?? today,
        ),
        deliveries: DeliveriesView(
          milestones: [
            for (final m in v.milestones)
              MilestoneDelivery(
                seq: m.seq,
                title: m.title,
                maxRevisions: m.maxRevisions,
              ),
          ],
        ),
      ),
    );
  }

  @override
  Future<ContractView> decline(String id, String reason) async =>
      _status(_get(id), ContractStatus.declined);

  @override
  Future<ContractView> cancel(String id, String reason) async =>
      _status(_get(id), ContractStatus.cancelled);

  ContractView _with(
    ContractView v, {
    ContractStatus? status,
    TerminationView? termination,
    ProgressView? progress,
    DeliveriesView? deliveries,
  }) => _put(
    ContractView(
      contract: status == null
          ? v.contract
          : _contract(v.contract, status: status),
      hash: v.hash,
      milestones: v.milestones,
      parties: v.parties,
      signedBy: v.signedBy,
      jobTitle: v.jobTitle,
      myRole: v.myRole,
      docText: v.docText,
      termination: termination ?? v.termination,
      progress: progress ?? v.progress,
      deliveries: deliveries ?? v.deliveries,
    ),
  );

  @override
  Future<ContractView> terminate(
    String id,
    String code,
    String explanation,
  ) async {
    final v = _get(id);
    return _with(
      v,
      status: ContractStatus.terminated,
      termination: TerminationView(
        byRole: v.myRole!,
        reasonCode: code,
        explanation: explanation,
        at: DateTime.now(),
      ),
    );
  }

  @override
  Future<ContractView> respond(String id, String text) async {
    final v = _get(id);
    final t = v.termination!;
    return _with(
      v,
      termination: TerminationView(
        byRole: t.byRole,
        reasonCode: t.reasonCode,
        explanation: t.explanation,
        at: t.at,
        response: (role: v.myRole!, text: text, at: DateTime.now()),
      ),
    );
  }

  ProgressView _progress(
    ProgressView p, {
    List<StartPlan>? plans,
    List<ProgressUpdate>? updates,
  }) => ProgressView(
    plans: plans ?? p.plans,
    updates: updates ?? p.updates,
    startMin: p.startMin,
    startMax: p.startMax,
  );

  @override
  Future<ContractView> startPlan(String id, String date, String note) async {
    final v = _get(id);
    final p = v.progress!;
    return _with(
      v,
      progress: _progress(
        p,
        plans: [(startDate: date, note: note, at: DateTime.now()), ...p.plans],
      ),
    );
  }

  @override
  Future<ContractView> progress(
    String id,
    String note, {
    String? expectedDate,
    List<String> links = const [],
  }) async {
    final v = _get(id);
    final p = v.progress!;
    return _with(
      v,
      progress: _progress(
        p,
        updates: [
          (
            note: note,
            expectedDate: expectedDate,
            links: links,
            at: DateTime.now(),
          ),
          ...p.updates,
        ],
      ),
    );
  }

  DeliveriesView _deliveries(
    ContractView v, {
    MilestoneDelivery Function(MilestoneDelivery m)? milestone,
    List<DeliveryFile>? pending,
  }) {
    final d = v.deliveries!;
    return DeliveriesView(
      milestones: [for (final m in d.milestones) milestone?.call(m) ?? m],
      pendingFiles: pending ?? d.pendingFiles,
    );
  }

  @override
  Future<DeliveryFile> uploadDeliveryFile(
    String id,
    int seq,
    String filename,
    Uint8List bytes,
  ) async {
    final v = _get(id);
    final f = DeliveryFile(
      file: Attachment(
        id: 'f-${++_n}',
        filename: filename,
        sizeBytes: bytes.length,
        scanStatus: 'clean',
        purpose: 'delivery',
      ),
      milestoneSeq: seq,
    );
    _with(
      v,
      deliveries: _deliveries(v, pending: [...v.deliveries!.pendingFiles, f]),
    );
    return f;
  }

  @override
  Future<void> removeDeliveryFile(String id, int seq, String fileId) async {
    final v = _get(id);
    _with(
      v,
      deliveries: _deliveries(
        v,
        pending: [
          for (final f in v.deliveries!.pendingFiles)
            if (f.file.id != fileId) f,
        ],
      ),
    );
  }

  @override
  Future<Uint8List> deliveryFileBytes(
    String id,
    int seq,
    String fileId,
  ) async => Uint8List.fromList('Prova demo file'.codeUnits);

  MilestoneDelivery _milestone(
    MilestoneDelivery m, {
    required MilestoneState state,
    List<Delivery>? deliveries,
    int? revisionsUsed,
  }) => MilestoneDelivery(
    seq: m.seq,
    title: m.title,
    state: state,
    revisionsUsed: revisionsUsed ?? m.revisionsUsed,
    maxRevisions: m.maxRevisions,
    reviewOpen: state == MilestoneState.inReview,
    reviewDueAt: state == MilestoneState.inReview
        ? DateTime.now().add(const Duration(days: 7))
        : null,
    deliveries: deliveries ?? m.deliveries,
  );

  @override
  Future<ContractView> deliver(
    String id,
    int seq,
    String note,
    List<String> links,
    List<String> fileIds,
  ) async {
    final v = _get(id);
    final files = [
      for (final f in v.deliveries!.pendingFiles)
        if (fileIds.contains(f.file.id)) f,
    ];
    return _with(
      v,
      deliveries: _deliveries(
        v,
        pending: [
          for (final f in v.deliveries!.pendingFiles)
            if (!fileIds.contains(f.file.id)) f,
        ],
        milestone: (m) => m.seq != seq
            ? m
            : _milestone(
                m,
                state: MilestoneState.inReview,
                deliveries: [
                  Delivery(
                    id: 'd-${++_n}',
                    version: m.deliveries.length + 1,
                    note: note,
                    links: links,
                    files: files,
                    at: DateTime.now(),
                  ),
                  ...m.deliveries,
                ],
              ),
      ),
    );
  }

  ContractView _review(
    String id,
    String deliveryId,
    String decision,
    String reason,
  ) {
    final v = _get(id);
    final view = _with(
      v,
      deliveries: _deliveries(
        v,
        milestone: (m) {
          final d = m.deliveries.where((x) => x.id == deliveryId).firstOrNull;
          if (d == null) return m;
          final reviewed = Delivery(
            id: d.id,
            version: d.version,
            note: d.note,
            links: d.links,
            files: d.files,
            at: d.at,
            review: (decision: decision, reason: reason, at: DateTime.now()),
          );
          return _milestone(
            m,
            state: decision == 'accepted'
                ? MilestoneState.accepted
                : MilestoneState.revisionRequested,
            revisionsUsed: decision == 'accepted'
                ? m.revisionsUsed
                : m.revisionsUsed + 1,
            deliveries: [
              for (final x in m.deliveries) x.id == deliveryId ? reviewed : x,
            ],
          );
        },
      ),
    );
    final done = view.deliveries!.milestones.every(
      (m) => m.state == MilestoneState.accepted,
    );
    return done ? _with(view, status: ContractStatus.completed) : view;
  }

  @override
  Future<ContractView> accept(String id, String deliveryId) async =>
      _review(id, deliveryId, 'accepted', '');

  @override
  Future<ContractView> requestRevision(
    String id,
    String deliveryId,
    String reason,
  ) async => _review(id, deliveryId, 'revision_requested', reason);

  BoardView _boardOf(String id) {
    final v = _get(id);
    final columns = _boards[id] ?? const <BoardColumn>[];
    final cards = [for (final c in columns) ...c.cards];
    final done = [
      for (final c in columns)
        if (c.isDone) ...c.cards,
    ];
    return BoardView(
      exists: _boards.containsKey(id),
      columns: columns,
      percent: cards.isEmpty ? 0 : done.length * 100 ~/ cards.length,
      locked:
          v.contract.status == ContractStatus.cancelled ||
          v.contract.status == ContractStatus.terminated,
      writer: v.myRole == PartyRole.freelancer,
    );
  }

  @override
  Future<BoardView> board(String id) async => _boardOf(id);

  @override
  Future<BoardView> createBoard(String id, String template) async {
    _boards[id] = [
      for (final (i, name) in [
        'Cần làm',
        'Đang làm',
        'Chờ review',
        'Xong',
      ].indexed)
        BoardColumn(id: '$id-col$i', name: name, isDone: i == 3),
    ];
    return _boardOf(id);
  }

  void _edit(String id, List<BoardColumn> Function(List<BoardColumn>) f) =>
      _boards[id] = f(_boards[id]!);

  BoardColumn _cards(BoardColumn c, List<BoardCard> cards) =>
      BoardColumn(id: c.id, name: c.name, isDone: c.isDone, cards: cards);

  @override
  Future<BoardView> addCard(String id, String columnId, String title) async {
    _edit(
      id,
      (cols) => [
        for (final c in cols)
          c.id != columnId
              ? c
              : _cards(c, [
                  ...c.cards,
                  BoardCard(
                    id: 'card-${++_n}',
                    columnId: columnId,
                    title: title,
                  ),
                ]),
      ],
    );
    return _boardOf(id);
  }

  @override
  Future<BoardView> moveCard(String id, String cardId, String columnId) async {
    final card = [
      for (final c in _boards[id]!) ...c.cards,
    ].firstWhere((x) => x.id == cardId);
    _edit(
      id,
      (cols) => [
        for (final c in cols)
          _cards(c, [
            for (final x in c.cards)
              if (x.id != cardId) x,
            if (c.id == columnId)
              BoardCard(id: card.id, columnId: columnId, title: card.title),
          ]),
      ],
    );
    return _boardOf(id);
  }

  @override
  Future<BoardView> archiveCard(String id, String cardId) async {
    _edit(
      id,
      (cols) => [
        for (final c in cols)
          _cards(c, [
            for (final x in c.cards)
              if (x.id != cardId) x,
          ]),
      ],
    );
    return _boardOf(id);
  }
}

Contract _contract(Contract c, {ContractStatus? status, int? version}) =>
    Contract(
      id: c.id,
      jobId: c.jobId,
      proposalId: c.proposalId,
      clientId: c.clientId,
      freelancerId: c.freelancerId,
      status: status ?? c.status,
      version: version ?? c.version,
      rightsKind: c.rightsKind,
      licenseTermMonths: c.licenseTermMonths,
      territory: c.territory,
      field: c.field,
      portfolio: c.portfolio,
      portfolioDays: c.portfolioDays,
    );
