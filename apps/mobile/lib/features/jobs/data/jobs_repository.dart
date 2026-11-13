import 'dart:typed_data';

import 'package:crypto/crypto.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import 'job_models.dart';

/// Jobs, proposals, invitations and AI help (job-service + ai-service),
/// as web `lib/jobs.ts`.
abstract interface class JobsRepository {
  Future<JobPage> openJobs({
    JobCategory? category,
    String? q,
    List<String>? skills,
    String? cursor,
  });
  Future<JobView> job(String id);
  Future<JobPage> myJobs({JobStatus? status, String? cursor});
  Future<JobStats> stats();

  /// [input] is the POST/PUT /jobs body (`JobDraft.toInput`).
  Future<Job> create(Map<String, Object?> input);
  Future<Job> update(String id, Map<String, Object?> input);
  Future<Job> publish(String id, {String? ndaHash});
  Future<Job> close(String id, String reason);
  Future<Job> reopen(String id, String deadline);
  Future<void> delete(String id);
  Future<List<JobRevision>> revisions(String id);
  Future<NdaTerms> nda(String id);
  Future<List<NdaTemplate>> ndaTemplates();
  Future<void> acceptNda(String id, String ndaHash);

  Future<Proposal> apply(String jobId, int priceVnd, int days, String letter);
  Future<List<MyProposal>> myProposals();
  Future<void> withdraw(String proposalId);
  Future<void> reconfirm(String proposalId, int revision, int price, int days);
  Future<List<Proposal>> proposals(String jobId);
  Future<void> setClientStatus(String jobId, String pid, ClientStatus status);
  Future<void> createContract(String jobId, String proposalId);

  Future<InviteResult> invite(String jobId, List<String> ids, String message);
  Future<List<Invitation>> invitations(String jobId);
  Future<List<MyInvitation>> myInvitations();
  Future<void> declineInvitation(String invitationId);

  /// Cards keyed by account id; a private or unknown id is absent.
  Future<Map<String, ProfileCard>> profileCards(List<String> ids);
  Future<List<MatchedFreelancer>> match(Job job, {int topK = 10});
  Future<BudgetSuggestion> budget({
    required JobCategory category,
    JobLevel? level,
    String? title,
    List<String> skills,
    int? effortDays,
  });

  Future<Attachment> uploadAttachment(
    String jobId,
    String filename,
    Uint8List bytes, {
    String purpose,
  });
  Future<void> deleteAttachment(String jobId, String attachmentId);
  Future<Uint8List> attachmentBytes(String jobId, String attachmentId);
}

/// user-service caps one /profile-cards call at this many ids.
const _maxCards = 50;

/// The scan slot can be busy: `complete` is retried after these waits.
const scanRetry = [
  Duration(seconds: 2),
  Duration(seconds: 4),
  Duration(seconds: 8),
];

String _id(String v) => Uri.encodeComponent(v);
List<Map<String, Object?>> _items(Object? d) => [
  for (final m in ((d! as Map)['items'] as List?) ?? const [])
    (m as Map).cast<String, Object?>(),
];
Job _job(Object? d) => Job.fromApi((d! as Map).cast());

class ApiJobsRepository implements JobsRepository {
  ApiJobsRepository(this._api, {this.sleep = Future.delayed});
  final ApiClient _api;

  /// Injectable for tests of the scan retry.
  final Future<void> Function(Duration) sleep;

  @override
  Future<JobPage> openJobs({
    JobCategory? category,
    String? q,
    List<String>? skills,
    String? cursor,
  }) => _api.get(
    '/jobs',
    query: {
      'category': category?.name,
      if (q != null && q.trim().isNotEmpty) 'q': q.trim(),
      if (skills != null && skills.isNotEmpty) 'skills': skills.join(','),
      'cursor': cursor,
    },
    decode: jobPageFromApi,
  );

  @override
  Future<JobView> job(String id) => _api.get(
    '/jobs/${_id(id)}',
    decode: (d) => JobView.fromApi((d! as Map).cast()),
  );

  @override
  Future<JobPage> myJobs({JobStatus? status, String? cursor}) => _api.get(
    '/me/jobs',
    query: {'status': status?.name, 'cursor': cursor},
    decode: jobPageFromApi,
  );

  @override
  Future<JobStats> stats() => _api.get(
    '/me/jobs/stats',
    decode: (d) {
      final m = (d! as Map).cast<String, Object?>();
      int n(String k) => (m[k] as num?)?.toInt() ?? 0;
      return (
        draft: n('draft'),
        open: n('open'),
        closed: n('closed'),
        newApplicants: n('new_applicants'),
        pendingInvitations: n('pending_invitations'),
      );
    },
  );

  @override
  Future<Job> create(Map<String, Object?> input) =>
      _api.post('/jobs', body: input, decode: _job);

  @override
  Future<Job> update(String id, Map<String, Object?> input) =>
      _api.put('/jobs/${_id(id)}', body: input, decode: _job);

  @override
  Future<Job> publish(String id, {String? ndaHash}) => _api.post(
    '/jobs/${_id(id)}/publish',
    body: ndaHash == null ? null : {'nda_confirmed_hash': ndaHash},
    decode: _job,
  );

  @override
  Future<Job> close(String id, String reason) => _api.post(
    '/jobs/${_id(id)}/close',
    body: {'reason': reason},
    decode: _job,
  );

  @override
  Future<Job> reopen(String id, String deadline) => _api.post(
    '/jobs/${_id(id)}/reopen',
    body: {'deadline': deadline},
    decode: _job,
  );

  @override
  Future<void> delete(String id) =>
      _api.delete('/jobs/${_id(id)}', decode: (_) {});

  @override
  Future<List<JobRevision>> revisions(String id) => _api.get(
    '/jobs/${_id(id)}/revisions',
    decode: (d) => [for (final r in _items(d)) jobRevisionFromApi(r)],
  );

  @override
  Future<NdaTerms> nda(String id) =>
      _api.get('/jobs/${_id(id)}/nda', decode: ndaTermsFromApi);

  @override
  Future<List<NdaTemplate>> ndaTemplates() => _api.get(
    '/jobs/nda-templates',
    decode: (d) => [
      for (final t in (d as List? ?? const []))
        ndaTemplateFromApi((t as Map).cast()),
    ],
  );

  @override
  Future<void> acceptNda(String id, String ndaHash) => _api.post(
    '/jobs/${_id(id)}/nda/accept',
    body: {'nda_hash': ndaHash},
    decode: (_) {},
  );

  @override
  Future<Proposal> apply(String jobId, int priceVnd, int days, String letter) =>
      _api.post(
        '/jobs/${_id(jobId)}/proposals',
        body: {'price_vnd': priceVnd, 'days': days, 'cover_letter': letter},
        decode: (d) => Proposal.fromApi((d! as Map).cast()),
      );

  /// Proposals plus whether a contract was made from each (X9 "Có hợp
  /// đồng"): drafts are never shown to the freelancer, and a declined or
  /// cancelled contract leaves the proposal as it was. The contracts call is
  /// best effort: when it fails the proposals still show, without the badge.
  @override
  Future<List<MyProposal>> myProposals() async {
    final (mine, withContract) = await (
      _api.get(
        '/me/proposals',
        decode: (d) => [for (final m in _items(d)) MyProposal.fromApi(m)],
      ),
      _api
          .get(
            '/me/contracts',
            query: {'role': 'freelancer'},
            decode: (d) => {
              for (final c in _items(d))
                if (c['contract'] case final Map k
                    when const {
                      'sent',
                      'signed',
                      'completed',
                    }.contains(k['status']))
                  k['proposal_id'],
            },
          )
          .catchError((Object _) => <Object?>{}),
    ).wait;
    return [
      for (final m in mine)
        withContract.contains(m.proposal.id)
            ? m.copyWith(hasContract: true)
            : m,
    ];
  }

  @override
  Future<void> withdraw(String proposalId) =>
      _api.post('/me/proposals/${_id(proposalId)}/withdraw', decode: (_) {});

  @override
  Future<void> reconfirm(
    String proposalId,
    int revision,
    int price,
    int days,
  ) => _api.post(
    '/me/proposals/${_id(proposalId)}/reconfirm',
    body: {'revision': revision, 'price_vnd': price, 'days': days},
    decode: (_) {},
  );

  @override
  Future<List<Proposal>> proposals(String jobId) => _api.get(
    '/jobs/${_id(jobId)}/proposals',
    decode: (d) => [for (final p in _items(d)) Proposal.fromApi(p)],
  );

  @override
  Future<void> setClientStatus(String jobId, String pid, ClientStatus status) =>
      _api.put(
        '/jobs/${_id(jobId)}/proposals/${_id(pid)}/client-status',
        body: {'status': status.api},
        decode: (_) {},
      );

  @override
  Future<void> createContract(String jobId, String proposalId) => _api.post(
    '/jobs/${_id(jobId)}/contracts',
    body: {'proposal_id': proposalId},
    decode: (_) {},
  );

  @override
  Future<InviteResult> invite(String jobId, List<String> ids, String message) =>
      _api.post(
        '/jobs/${_id(jobId)}/invitations',
        body: {'freelancer_ids': ids, 'message': message},
        decode: (d) {
          final m = (d! as Map).cast<String, Object?>();
          return (
            invited: (m['invited'] as List?)?.length ?? 0,
            skipped: [
              for (final s in (m['skipped'] as List?) ?? const [])
                (
                  freelancerId: (s as Map)['freelancer_id'] as String? ?? '',
                  reason: s['reason'] as String? ?? '',
                ),
            ],
          );
        },
      );

  @override
  Future<List<Invitation>> invitations(String jobId) => _api.get(
    '/jobs/${_id(jobId)}/invitations',
    decode: (d) => [for (final i in _items(d)) Invitation.fromApi(i)],
  );

  @override
  Future<List<MyInvitation>> myInvitations() => _api.get(
    '/me/invitations',
    decode: (d) => [for (final i in _items(d)) myInvitationFromApi(i)],
  );

  @override
  Future<void> declineInvitation(String invitationId) =>
      _api.post('/me/invitations/${_id(invitationId)}/decline', decode: (_) {});

  @override
  Future<Map<String, ProfileCard>> profileCards(List<String> ids) async {
    final sorted = {...ids}.toList()..sort();
    final out = <String, ProfileCard>{};
    for (var i = 0; i < sorted.length; i += _maxCards) {
      final batch = sorted.skip(i).take(_maxCards).join(',');
      final cards = await _api.get(
        '/profile-cards',
        query: {'ids': batch},
        decode: (d) => [
          for (final c in ((d! as Map)['cards'] as List?) ?? const [])
            profileCardFromApi((c as Map).cast()),
        ],
      );
      for (final c in cards) {
        out[c.accountId] = c;
      }
    }
    return out;
  }

  @override
  Future<List<MatchedFreelancer>> match(Job job, {int topK = 10}) => _api.post(
    '/matching/match',
    raw: true,
    body: {
      'title': job.title,
      'description': job.description,
      'required_skills': job.skills,
      'top_k': topK,
    },
    decode: (d) => [
      for (final m in ((d! as Map)['matches'] as List?) ?? const [])
        matchedFromApi((m as Map).cast()),
    ],
  );

  /// Only public job fields go out (title, skills), never the description.
  @override
  Future<BudgetSuggestion> budget({
    required JobCategory category,
    JobLevel? level,
    String? title,
    List<String> skills = const [],
    int? effortDays,
  }) {
    final t = title?.trim() ?? '';
    return _api.post(
      '/pricing/job-budget',
      raw: true,
      body: {
        'category': category.name,
        'level': ?level?.name,
        if (t.isNotEmpty) 'title': t.length > 200 ? t.substring(0, 200) : t,
        'skills': [
          for (final s in skills.take(20))
            s.length > 50 ? s.substring(0, 50) : s,
        ],
        'effort_days': ?effortDays,
      },
      decode: budgetFromApi,
    );
  }

  /// Declare (size + sha256) → PUT the bytes to storage → complete (the
  /// server scans), like web `uploadFile`.
  @override
  Future<Attachment> uploadAttachment(
    String jobId,
    String filename,
    Uint8List bytes, {
    String purpose = 'brief',
  }) async {
    final base = '/jobs/${_id(jobId)}/attachments';
    final plan = await _api.post(
      base,
      body: {
        'filename': filename,
        'size': bytes.length,
        'sha256': sha256.convert(bytes).toString(),
        if (purpose != 'brief') 'purpose': purpose,
      },
      decode: (d) {
        final m = (d! as Map).cast<String, Object?>();
        return (
          id: Attachment.fromApi((m['attachment']! as Map).cast()).id,
          url: m['upload_url']! as String,
        );
      },
    );
    await _api.putExternal(plan.url, bytes);
    for (var attempt = 0; ; attempt++) {
      try {
        return await _api.post(
          '$base/${_id(plan.id)}/complete',
          decode: (d) => Attachment.fromApi((d! as Map).cast()),
        );
      } on ApiException catch (e) {
        if (e.code != 'SCAN_UNAVAILABLE' || attempt >= scanRetry.length) {
          rethrow;
        }
        await sleep(scanRetry[attempt]);
      }
    }
  }

  @override
  Future<void> deleteAttachment(String jobId, String attachmentId) =>
      _api.delete(
        '/jobs/${_id(jobId)}/attachments/${_id(attachmentId)}',
        decode: (_) {},
      );

  @override
  Future<Uint8List> attachmentBytes(String jobId, String attachmentId) => _api
      .bytes('/jobs/${_id(jobId)}/attachments/${_id(attachmentId)}/content');
}
