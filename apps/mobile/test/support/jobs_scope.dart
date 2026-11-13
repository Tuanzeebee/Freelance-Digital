import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/features/jobs/data/job_models.dart';
import 'package:freelance_digital_mobile/features/jobs/data/preview_jobs_repository.dart';
import 'package:freelance_digital_mobile/features/jobs/providers/jobs_providers.dart';
import 'package:freelance_digital_mobile/features/profile/providers/profile_providers.dart';
import 'package:freelance_digital_mobile/shared/media/open_file.dart';

import 'profile_fakes.dart';

/// The demo repository with [calls] recorded and [pages] served for open
/// jobs (by cursor; null = first page) when set.
class RecordingJobs extends PreviewJobsRepository {
  final calls = <String>[];
  Map<String?, JobPage>? pages;
  final views = <String, JobView>{};

  @override
  Future<JobPage> openJobs({
    JobCategory? category,
    String? q,
    List<String>? skills,
    String? cursor,
  }) async {
    calls.add(
      'open category=${category?.name} q=${q ?? ''} skills=${skills?.join(',') ?? ''} cursor=$cursor',
    );
    return pages?[cursor] ??
        super.openJobs(category: category, q: q, skills: skills);
  }

  @override
  Future<JobView> job(String id) async {
    calls.add('job $id');
    return views[id] ?? super.job(id);
  }

  @override
  Future<void> acceptNda(String id, String ndaHash) async {
    calls.add('accept $id $ndaHash');
    if (views[id] case final v?) {
      views[id] = v.copyWith(access: 'full');
    }
    await super.acceptNda(id, ndaHash);
  }

  final _applied = <String>{};

  @override
  Future<NdaTerms> nda(String id) async => (
    version: 1,
    text: 'Bên nhận không tiết lộ thông tin của job $id.',
    penaltyVnd: 50000000,
    ndaHash: 'hash-$id',
    accepted: false,
  );

  @override
  Future<Proposal> apply(
    String jobId,
    int priceVnd,
    int days,
    String letter,
  ) async {
    calls.add('apply $jobId $priceVnd $days');
    if (!_applied.add(jobId)) {
      throw ApiException.fromResponse(409, {
        'error': {'code': 'ALREADY_APPLIED'},
      });
    }
    return Proposal(
      id: 'p-$jobId',
      jobId: jobId,
      freelancerId: 'me',
      priceVnd: priceVnd,
      days: days,
    );
  }

  /// Served by [myProposals] / [myInvitations] / [revisions] when set.
  List<MyProposal>? mine;
  List<MyInvitation>? invites;
  final revisionsOf = <String, List<JobRevision>>{};

  @override
  Future<List<MyProposal>> myProposals() async {
    calls.add('my proposals');
    return mine ?? super.myProposals();
  }

  @override
  Future<List<MyInvitation>> myInvitations() async {
    calls.add('my invitations');
    return invites ?? super.myInvitations();
  }

  @override
  Future<List<JobRevision>> revisions(String id) async {
    calls.add('revisions $id');
    return revisionsOf[id] ?? const [];
  }

  @override
  Future<void> withdraw(String proposalId) async {
    calls.add('withdraw $proposalId');
    mine = [
      for (final m in mine ?? const <MyProposal>[])
        m.proposal.id == proposalId
            ? m.copyWith(proposal: m.proposal.copyWith(status: 'withdrawn'))
            : m,
    ];
  }

  @override
  Future<void> reconfirm(
    String proposalId,
    int revision,
    int price,
    int days,
  ) async {
    calls.add('reconfirm $proposalId $revision $price $days');
    mine = [
      for (final m in mine ?? const <MyProposal>[])
        m.proposal.id == proposalId
            ? m.copyWith(
                proposal: m.proposal.copyWith(
                  reconfirmRevision: null,
                  priceVnd: price,
                  days: days,
                ),
              )
            : m,
    ];
  }

  @override
  Future<void> declineInvitation(String invitationId) async {
    calls.add('decline $invitationId');
    invites = [
      for (final i in invites ?? const <MyInvitation>[])
        i.invitation.id == invitationId
            ? (
                invitation: i.invitation.copyWith(status: 'declined'),
                jobTitle: i.jobTitle,
                jobStatus: i.jobStatus,
              )
            : i,
    ];
  }

  final invitationsOf = <String, List<Invitation>>{};

  /// Served by [match] when set; [skip] ids come back skipped by [invite].
  List<MatchedFreelancer>? matches;
  Object? matchError;
  final skip = <String, String>{};

  @override
  Future<List<MatchedFreelancer>> match(Job job, {int topK = 10}) async {
    calls.add('match ${job.id}');
    if (matchError case final e?) throw e;
    return matches ?? super.match(job, topK: topK);
  }

  @override
  Future<InviteResult> invite(
    String jobId,
    List<String> ids,
    String message,
  ) async {
    calls.add('invite $jobId ${ids.join(',')} $message');
    final skipped = [
      for (final id in ids)
        if (skip[id] case final reason?) (freelancerId: id, reason: reason),
    ];
    final rest = [
      for (final id in ids)
        if (!skip.containsKey(id)) id,
    ];
    final r = await super.invite(jobId, rest, message);
    return (invited: r.invited, skipped: [...skipped, ...r.skipped]);
  }

  @override
  Future<List<Invitation>> invitations(String jobId) async {
    calls.add('invitations $jobId');
    return invitationsOf[jobId] ?? super.invitations(jobId);
  }

  @override
  Future<void> setClientStatus(
    String jobId,
    String pid,
    ClientStatus status,
  ) async {
    calls.add('status $jobId $pid ${status.api}');
    await super.setClientStatus(jobId, pid, status);
  }

  @override
  Future<String> createContract(String jobId, String proposalId) async {
    calls.add('contract $jobId $proposalId');
    return super.createContract(jobId, proposalId);
  }

  @override
  Future<Job> close(String id, String reason) async {
    calls.add('close $id $reason');
    if (views[id] case final v?) {
      views[id] = v.copyWith(
        job: v.job.copyWith(
          status: JobStatus.closed,
          closeReason: reason,
          closedAt: DateTime.now(),
        ),
      );
      return views[id]!.job;
    }
    return super.close(id, reason);
  }

  @override
  Future<Job> reopen(String id, String deadline) async {
    calls.add('reopen $id $deadline');
    if (views[id] case final v?) {
      views[id] = v.copyWith(
        job: v.job.copyWith(status: JobStatus.open, closeReason: ''),
      );
      return views[id]!.job;
    }
    return super.reopen(id, deadline);
  }

  @override
  Future<void> delete(String id) async {
    calls.add('delete $id');
    views.remove(id);
    await super.delete(id);
  }

  /// The last POST/PUT /jobs body.
  Map<String, Object?>? input;
  Object? budgetError;

  @override
  Future<Job> create(Map<String, Object?> input) async {
    final job = await super.create(input);
    calls.add('create ${job.id}');
    this.input = input;
    return job;
  }

  @override
  Future<Job> update(String id, Map<String, Object?> input) async {
    calls.add('update $id');
    this.input = input;
    return views.containsKey(id)
        ? views[id]!.job.copyWith(title: input['title']! as String)
        : super.update(id, input);
  }

  @override
  Future<Job> publish(String id, {String? ndaHash}) async {
    calls.add('publish $id ${ndaHash ?? '-'}');
    return super.publish(id, ndaHash: ndaHash);
  }

  @override
  Future<Attachment> uploadAttachment(
    String jobId,
    String filename,
    Uint8List bytes, {
    String purpose = 'brief',
  }) async {
    calls.add('upload $jobId $filename');
    return super.uploadAttachment(jobId, filename, bytes, purpose: purpose);
  }

  @override
  Future<BudgetSuggestion> budget({
    required JobCategory category,
    JobLevel? level,
    String? title,
    List<String> skills = const [],
    int? effortDays,
  }) async {
    calls.add(
      'budget ${category.name} ${level?.name} ${skills.join(',')} $effortDays',
    );
    if (budgetError case final e?) throw e;
    return super.budget(
      category: category,
      level: level,
      skills: skills,
      effortDays: effortDays,
    );
  }

  @override
  Future<Uint8List> attachmentBytes(String jobId, String attachmentId) async {
    calls.add('download $jobId $attachmentId');
    return Uint8List.fromList([1, 2]);
  }
}

JobView viewOf(Job job, {String access = 'full', int applicants = 0}) =>
    JobView(job: job, access: access, applicantsCount: applicants);

/// Pumps the app router at [location] with [jobs] and a profile fake.
Future<GoRouter> openJobsApp(
  WidgetTester tester,
  String location, {
  required RecordingJobs jobs,
  FakeProfileRepository? profiles,
  OpenBytes? open,
  List<Override> overrides = const [],
}) async {
  tester.view.physicalSize = const Size(393, 852);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final router = createAppRouter(initialLocation: location);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        jobsRepositoryProvider.overrideWithValue(jobs),
        profileRepositoryProvider.overrideWithValue(
          profiles ?? FakeProfileRepository(),
        ),
        openBytesProvider.overrideWithValue(open ?? (_, _) async => true),
        ...overrides,
      ],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return router;
}

Future<void> tapOn(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

MyProposal mineOf(
  String id, {
  String title = '',
  String status = 'submitted',
  bool rejected = false,
  int? reconfirm,
  bool contract = false,
  JobStatus jobStatus = JobStatus.open,
}) => MyProposal(
  proposal: Proposal(
    id: id,
    jobId: 'job-$id',
    freelancerId: 'me',
    priceVnd: 2500000,
    days: 10,
    status: status,
    reconfirmRevision: reconfirm,
    createdAt: DateTime.utc(2026, 11, 1),
  ),
  jobTitle: title.isEmpty ? 'Job $id' : title,
  jobStatus: jobStatus,
  rejected: rejected,
  hasContract: contract,
);
