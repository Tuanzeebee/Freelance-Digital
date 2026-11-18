import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

import '../../../core/providers/core_providers.dart';
import '../../../shared/widgets/project_limit.dart';
import '../data/job_models.dart';
import '../data/jobs_repository.dart';
import '../data/preview_jobs_repository.dart';

part 'jobs_providers.g.dart';

/// The Gateway when configured, otherwise the demo's sample jobs.
@Riverpod(keepAlive: true)
JobsRepository jobsRepository(Ref ref) =>
    ref.watch(appConfigProvider).apiConfigured
    ? ApiJobsRepository(ref.watch(apiClientProvider))
    : PreviewJobsRepository();

/// A search of open jobs; [skills] is comma-joined so the family key compares.
typedef OpenJobsQuery = ({JobCategory? category, String q, String skills});

/// Open jobs for [query], extended page by page.
@riverpod
class OpenJobs extends _$OpenJobs {
  @override
  Future<JobPage> build(OpenJobsQuery query) => _page(null);

  Future<JobPage> _page(String? cursor) => ref
      .read(jobsRepositoryProvider)
      .openJobs(
        category: query.category,
        q: query.q,
        skills: query.skills.isEmpty ? null : query.skills.split(','),
        cursor: cursor,
      );

  Future<void> loadMore() async {
    final current = state.value;
    final cursor = current?.nextCursor;
    if (current == null || cursor == null) return;
    final next = await _page(cursor);
    state = AsyncData((
      items: [...current.items, ...next.items],
      nextCursor: next.nextCursor,
    ));
  }
}

@riverpod
Future<JobView> jobView(Ref ref, String id) {
  watchAccount(ref);
  return ref.watch(jobsRepositoryProvider).job(id);
}

@riverpod
Future<List<MyProposal>> myProposals(Ref ref) {
  watchAccount(ref);
  return ref.watch(jobsRepositoryProvider).myProposals();
}

@riverpod
Future<List<MyInvitation>> myInvitations(Ref ref) {
  watchAccount(ref);
  return ref.watch(jobsRepositoryProvider).myInvitations();
}

/// The client's jobs in one status, extended page by page.
@riverpod
class MyJobs extends _$MyJobs {
  @override
  Future<JobPage> build(JobStatus status) {
    watchAccount(ref);
    return ref.watch(jobsRepositoryProvider).myJobs(status: status);
  }

  Future<void> loadMore() async {
    final current = state.value;
    final cursor = current?.nextCursor;
    if (current == null || cursor == null) return;
    final next = await ref
        .read(jobsRepositoryProvider)
        .myJobs(status: status, cursor: cursor);
    state = AsyncData((
      items: [...current.items, ...next.items],
      nextCursor: next.nextCursor,
    ));
  }
}

@riverpod
Future<JobStats> jobStats(Ref ref) {
  watchAccount(ref);
  return ref.watch(jobsRepositoryProvider).stats();
}

@riverpod
Future<List<Proposal>> jobProposals(Ref ref, String jobId) =>
    ref.watch(jobsRepositoryProvider).proposals(jobId);

@riverpod
Future<List<Invitation>> jobInvitations(Ref ref, String jobId) =>
    ref.watch(jobsRepositoryProvider).invitations(jobId);

@riverpod
Future<List<JobRevision>> jobRevisions(Ref ref, String jobId) =>
    ref.watch(jobsRepositoryProvider).revisions(jobId);

@riverpod
Future<NdaTerms> ndaTerms(Ref ref, String jobId) =>
    ref.watch(jobsRepositoryProvider).nda(jobId);

@riverpod
Future<List<NdaTemplate>> ndaTemplates(Ref ref) =>
    ref.watch(jobsRepositoryProvider).ndaTemplates();

/// Profile cards for comma-joined account ids (a string, so the key compares).
@riverpod
Future<Map<String, ProfileCard>> profileCards(Ref ref, String ids) =>
    ids.isEmpty
    ? Future.value(const {})
    : ref.watch(jobsRepositoryProvider).profileCards(ids.split(','));

Duration? _noRetry(int _, Object _) => null;

/// AI matches for one of my jobs (raw ai-service JSON). No retry: ai-service
/// allows 30 calls a minute, so a failure waits for "Thử lại".
@Riverpod(retry: _noRetry)
Future<List<MatchedFreelancer>> jobMatches(Ref ref, String jobId) async {
  final view = await ref.watch(jobViewProvider(jobId).future);
  return ref.read(jobsRepositoryProvider).match(view.job);
}

final jobLimitProvider = FutureProvider.autoDispose<ProjectLimit>((ref) {
  watchAccount(ref);
  return ref.watch(jobsRepositoryProvider).jobLimit();
});
