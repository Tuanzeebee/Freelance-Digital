// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'jobs_providers.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The Gateway when configured, otherwise the demo's sample jobs.

@ProviderFor(jobsRepository)
const jobsRepositoryProvider = JobsRepositoryProvider._();

/// The Gateway when configured, otherwise the demo's sample jobs.

final class JobsRepositoryProvider
    extends $FunctionalProvider<JobsRepository, JobsRepository, JobsRepository>
    with $Provider<JobsRepository> {
  /// The Gateway when configured, otherwise the demo's sample jobs.
  const JobsRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'jobsRepositoryProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$jobsRepositoryHash();

  @$internal
  @override
  $ProviderElement<JobsRepository> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  JobsRepository create(Ref ref) {
    return jobsRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(JobsRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<JobsRepository>(value),
    );
  }
}

String _$jobsRepositoryHash() => r'66e2dc5d9b80b707a80381ccce25998a8f33459f';

/// Open jobs for [query], extended page by page.

@ProviderFor(OpenJobs)
const openJobsProvider = OpenJobsFamily._();

/// Open jobs for [query], extended page by page.
final class OpenJobsProvider extends $AsyncNotifierProvider<OpenJobs, JobPage> {
  /// Open jobs for [query], extended page by page.
  const OpenJobsProvider._({
    required OpenJobsFamily super.from,
    required OpenJobsQuery super.argument,
  }) : super(
         retry: null,
         name: r'openJobsProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$openJobsHash();

  @override
  String toString() {
    return r'openJobsProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  OpenJobs create() => OpenJobs();

  @override
  bool operator ==(Object other) {
    return other is OpenJobsProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$openJobsHash() => r'c8ca15af9624289c44a06ab37367cd4fae7e3a95';

/// Open jobs for [query], extended page by page.

final class OpenJobsFamily extends $Family
    with
        $ClassFamilyOverride<
          OpenJobs,
          AsyncValue<JobPage>,
          JobPage,
          FutureOr<JobPage>,
          OpenJobsQuery
        > {
  const OpenJobsFamily._()
    : super(
        retry: null,
        name: r'openJobsProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// Open jobs for [query], extended page by page.

  OpenJobsProvider call(OpenJobsQuery query) =>
      OpenJobsProvider._(argument: query, from: this);

  @override
  String toString() => r'openJobsProvider';
}

/// Open jobs for [query], extended page by page.

abstract class _$OpenJobs extends $AsyncNotifier<JobPage> {
  late final _$args = ref.$arg as OpenJobsQuery;
  OpenJobsQuery get query => _$args;

  FutureOr<JobPage> build(OpenJobsQuery query);
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build(_$args);
    final ref = this.ref as $Ref<AsyncValue<JobPage>, JobPage>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<AsyncValue<JobPage>, JobPage>,
              AsyncValue<JobPage>,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}

@ProviderFor(jobView)
const jobViewProvider = JobViewFamily._();

final class JobViewProvider
    extends $FunctionalProvider<AsyncValue<JobView>, JobView, FutureOr<JobView>>
    with $FutureModifier<JobView>, $FutureProvider<JobView> {
  const JobViewProvider._({
    required JobViewFamily super.from,
    required String super.argument,
  }) : super(
         retry: null,
         name: r'jobViewProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$jobViewHash();

  @override
  String toString() {
    return r'jobViewProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<JobView> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<JobView> create(Ref ref) {
    final argument = this.argument as String;
    return jobView(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is JobViewProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$jobViewHash() => r'89ae468e3f28f0cabad54cb51c3b13e8547d6836';

final class JobViewFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<JobView>, String> {
  const JobViewFamily._()
    : super(
        retry: null,
        name: r'jobViewProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  JobViewProvider call(String id) =>
      JobViewProvider._(argument: id, from: this);

  @override
  String toString() => r'jobViewProvider';
}

@ProviderFor(myProposals)
const myProposalsProvider = MyProposalsProvider._();

final class MyProposalsProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<MyProposal>>,
          List<MyProposal>,
          FutureOr<List<MyProposal>>
        >
    with $FutureModifier<List<MyProposal>>, $FutureProvider<List<MyProposal>> {
  const MyProposalsProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'myProposalsProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$myProposalsHash();

  @$internal
  @override
  $FutureProviderElement<List<MyProposal>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<MyProposal>> create(Ref ref) {
    return myProposals(ref);
  }
}

String _$myProposalsHash() => r'b078dfbeece065fde3dbd132fd38bbdff0b4e160';

@ProviderFor(myInvitations)
const myInvitationsProvider = MyInvitationsProvider._();

final class MyInvitationsProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<MyInvitation>>,
          List<MyInvitation>,
          FutureOr<List<MyInvitation>>
        >
    with
        $FutureModifier<List<MyInvitation>>,
        $FutureProvider<List<MyInvitation>> {
  const MyInvitationsProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'myInvitationsProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$myInvitationsHash();

  @$internal
  @override
  $FutureProviderElement<List<MyInvitation>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<MyInvitation>> create(Ref ref) {
    return myInvitations(ref);
  }
}

String _$myInvitationsHash() => r'c6c065af542833fe9f22ec61dc623e5b1fb5e95b';

/// The client's jobs in one status, extended page by page.

@ProviderFor(MyJobs)
const myJobsProvider = MyJobsFamily._();

/// The client's jobs in one status, extended page by page.
final class MyJobsProvider extends $AsyncNotifierProvider<MyJobs, JobPage> {
  /// The client's jobs in one status, extended page by page.
  const MyJobsProvider._({
    required MyJobsFamily super.from,
    required JobStatus super.argument,
  }) : super(
         retry: null,
         name: r'myJobsProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$myJobsHash();

  @override
  String toString() {
    return r'myJobsProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  MyJobs create() => MyJobs();

  @override
  bool operator ==(Object other) {
    return other is MyJobsProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$myJobsHash() => r'e8eb4ea14066137c5730eb9b31a11eccc1330923';

/// The client's jobs in one status, extended page by page.

final class MyJobsFamily extends $Family
    with
        $ClassFamilyOverride<
          MyJobs,
          AsyncValue<JobPage>,
          JobPage,
          FutureOr<JobPage>,
          JobStatus
        > {
  const MyJobsFamily._()
    : super(
        retry: null,
        name: r'myJobsProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// The client's jobs in one status, extended page by page.

  MyJobsProvider call(JobStatus status) =>
      MyJobsProvider._(argument: status, from: this);

  @override
  String toString() => r'myJobsProvider';
}

/// The client's jobs in one status, extended page by page.

abstract class _$MyJobs extends $AsyncNotifier<JobPage> {
  late final _$args = ref.$arg as JobStatus;
  JobStatus get status => _$args;

  FutureOr<JobPage> build(JobStatus status);
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build(_$args);
    final ref = this.ref as $Ref<AsyncValue<JobPage>, JobPage>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<AsyncValue<JobPage>, JobPage>,
              AsyncValue<JobPage>,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}

@ProviderFor(jobStats)
const jobStatsProvider = JobStatsProvider._();

final class JobStatsProvider
    extends
        $FunctionalProvider<AsyncValue<JobStats>, JobStats, FutureOr<JobStats>>
    with $FutureModifier<JobStats>, $FutureProvider<JobStats> {
  const JobStatsProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'jobStatsProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$jobStatsHash();

  @$internal
  @override
  $FutureProviderElement<JobStats> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<JobStats> create(Ref ref) {
    return jobStats(ref);
  }
}

String _$jobStatsHash() => r'9fe7b96901cfe070248cd45e82724bdf6b87a858';

@ProviderFor(jobProposals)
const jobProposalsProvider = JobProposalsFamily._();

final class JobProposalsProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<Proposal>>,
          List<Proposal>,
          FutureOr<List<Proposal>>
        >
    with $FutureModifier<List<Proposal>>, $FutureProvider<List<Proposal>> {
  const JobProposalsProvider._({
    required JobProposalsFamily super.from,
    required String super.argument,
  }) : super(
         retry: null,
         name: r'jobProposalsProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$jobProposalsHash();

  @override
  String toString() {
    return r'jobProposalsProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<List<Proposal>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<Proposal>> create(Ref ref) {
    final argument = this.argument as String;
    return jobProposals(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is JobProposalsProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$jobProposalsHash() => r'eb1f3411aa91094a59e2f2a5e2dc38bc0a70317c';

final class JobProposalsFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<List<Proposal>>, String> {
  const JobProposalsFamily._()
    : super(
        retry: null,
        name: r'jobProposalsProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  JobProposalsProvider call(String jobId) =>
      JobProposalsProvider._(argument: jobId, from: this);

  @override
  String toString() => r'jobProposalsProvider';
}

@ProviderFor(jobInvitations)
const jobInvitationsProvider = JobInvitationsFamily._();

final class JobInvitationsProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<Invitation>>,
          List<Invitation>,
          FutureOr<List<Invitation>>
        >
    with $FutureModifier<List<Invitation>>, $FutureProvider<List<Invitation>> {
  const JobInvitationsProvider._({
    required JobInvitationsFamily super.from,
    required String super.argument,
  }) : super(
         retry: null,
         name: r'jobInvitationsProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$jobInvitationsHash();

  @override
  String toString() {
    return r'jobInvitationsProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<List<Invitation>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<Invitation>> create(Ref ref) {
    final argument = this.argument as String;
    return jobInvitations(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is JobInvitationsProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$jobInvitationsHash() => r'8ef8293809ca806a5d34e52ce17009156a8486d2';

final class JobInvitationsFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<List<Invitation>>, String> {
  const JobInvitationsFamily._()
    : super(
        retry: null,
        name: r'jobInvitationsProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  JobInvitationsProvider call(String jobId) =>
      JobInvitationsProvider._(argument: jobId, from: this);

  @override
  String toString() => r'jobInvitationsProvider';
}

@ProviderFor(jobRevisions)
const jobRevisionsProvider = JobRevisionsFamily._();

final class JobRevisionsProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<JobRevision>>,
          List<JobRevision>,
          FutureOr<List<JobRevision>>
        >
    with
        $FutureModifier<List<JobRevision>>,
        $FutureProvider<List<JobRevision>> {
  const JobRevisionsProvider._({
    required JobRevisionsFamily super.from,
    required String super.argument,
  }) : super(
         retry: null,
         name: r'jobRevisionsProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$jobRevisionsHash();

  @override
  String toString() {
    return r'jobRevisionsProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<List<JobRevision>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<JobRevision>> create(Ref ref) {
    final argument = this.argument as String;
    return jobRevisions(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is JobRevisionsProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$jobRevisionsHash() => r'a30413348d37d79470e43900e6dee66a09b37138';

final class JobRevisionsFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<List<JobRevision>>, String> {
  const JobRevisionsFamily._()
    : super(
        retry: null,
        name: r'jobRevisionsProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  JobRevisionsProvider call(String jobId) =>
      JobRevisionsProvider._(argument: jobId, from: this);

  @override
  String toString() => r'jobRevisionsProvider';
}

@ProviderFor(ndaTerms)
const ndaTermsProvider = NdaTermsFamily._();

final class NdaTermsProvider
    extends
        $FunctionalProvider<AsyncValue<NdaTerms>, NdaTerms, FutureOr<NdaTerms>>
    with $FutureModifier<NdaTerms>, $FutureProvider<NdaTerms> {
  const NdaTermsProvider._({
    required NdaTermsFamily super.from,
    required String super.argument,
  }) : super(
         retry: null,
         name: r'ndaTermsProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$ndaTermsHash();

  @override
  String toString() {
    return r'ndaTermsProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<NdaTerms> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<NdaTerms> create(Ref ref) {
    final argument = this.argument as String;
    return ndaTerms(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is NdaTermsProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$ndaTermsHash() => r'1cf1c3a748895e1927cb7bbb3a3430b6e8ead005';

final class NdaTermsFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<NdaTerms>, String> {
  const NdaTermsFamily._()
    : super(
        retry: null,
        name: r'ndaTermsProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  NdaTermsProvider call(String jobId) =>
      NdaTermsProvider._(argument: jobId, from: this);

  @override
  String toString() => r'ndaTermsProvider';
}

@ProviderFor(ndaTemplates)
const ndaTemplatesProvider = NdaTemplatesProvider._();

final class NdaTemplatesProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<NdaTemplate>>,
          List<NdaTemplate>,
          FutureOr<List<NdaTemplate>>
        >
    with
        $FutureModifier<List<NdaTemplate>>,
        $FutureProvider<List<NdaTemplate>> {
  const NdaTemplatesProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'ndaTemplatesProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$ndaTemplatesHash();

  @$internal
  @override
  $FutureProviderElement<List<NdaTemplate>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<NdaTemplate>> create(Ref ref) {
    return ndaTemplates(ref);
  }
}

String _$ndaTemplatesHash() => r'82e0574f692924969684d351c8364c78310f7167';

/// Profile cards for comma-joined account ids (a string, so the key compares).

@ProviderFor(profileCards)
const profileCardsProvider = ProfileCardsFamily._();

/// Profile cards for comma-joined account ids (a string, so the key compares).

final class ProfileCardsProvider
    extends
        $FunctionalProvider<
          AsyncValue<Map<String, ProfileCard>>,
          Map<String, ProfileCard>,
          FutureOr<Map<String, ProfileCard>>
        >
    with
        $FutureModifier<Map<String, ProfileCard>>,
        $FutureProvider<Map<String, ProfileCard>> {
  /// Profile cards for comma-joined account ids (a string, so the key compares).
  const ProfileCardsProvider._({
    required ProfileCardsFamily super.from,
    required String super.argument,
  }) : super(
         retry: null,
         name: r'profileCardsProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$profileCardsHash();

  @override
  String toString() {
    return r'profileCardsProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<Map<String, ProfileCard>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<Map<String, ProfileCard>> create(Ref ref) {
    final argument = this.argument as String;
    return profileCards(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is ProfileCardsProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$profileCardsHash() => r'e33fe8acd9f1493ad04429c0540f4e2b34112c7d';

/// Profile cards for comma-joined account ids (a string, so the key compares).

final class ProfileCardsFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<Map<String, ProfileCard>>, String> {
  const ProfileCardsFamily._()
    : super(
        retry: null,
        name: r'profileCardsProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// Profile cards for comma-joined account ids (a string, so the key compares).

  ProfileCardsProvider call(String ids) =>
      ProfileCardsProvider._(argument: ids, from: this);

  @override
  String toString() => r'profileCardsProvider';
}

/// AI matches for one of my jobs (raw ai-service JSON). No retry: ai-service
/// allows 30 calls a minute, so a failure waits for "Thử lại".

@ProviderFor(jobMatches)
const jobMatchesProvider = JobMatchesFamily._();

/// AI matches for one of my jobs (raw ai-service JSON). No retry: ai-service
/// allows 30 calls a minute, so a failure waits for "Thử lại".

final class JobMatchesProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<MatchedFreelancer>>,
          List<MatchedFreelancer>,
          FutureOr<List<MatchedFreelancer>>
        >
    with
        $FutureModifier<List<MatchedFreelancer>>,
        $FutureProvider<List<MatchedFreelancer>> {
  /// AI matches for one of my jobs (raw ai-service JSON). No retry: ai-service
  /// allows 30 calls a minute, so a failure waits for "Thử lại".
  const JobMatchesProvider._({
    required JobMatchesFamily super.from,
    required String super.argument,
  }) : super(
         retry: _noRetry,
         name: r'jobMatchesProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$jobMatchesHash();

  @override
  String toString() {
    return r'jobMatchesProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<List<MatchedFreelancer>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<MatchedFreelancer>> create(Ref ref) {
    final argument = this.argument as String;
    return jobMatches(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is JobMatchesProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$jobMatchesHash() => r'd8bd77ae4f26ea8d714d9fa98ddd489e820161d0';

/// AI matches for one of my jobs (raw ai-service JSON). No retry: ai-service
/// allows 30 calls a minute, so a failure waits for "Thử lại".

final class JobMatchesFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<List<MatchedFreelancer>>, String> {
  const JobMatchesFamily._()
    : super(
        retry: _noRetry,
        name: r'jobMatchesProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// AI matches for one of my jobs (raw ai-service JSON). No retry: ai-service
  /// allows 30 calls a minute, so a failure waits for "Thử lại".

  JobMatchesProvider call(String jobId) =>
      JobMatchesProvider._(argument: jobId, from: this);

  @override
  String toString() => r'jobMatchesProvider';
}
