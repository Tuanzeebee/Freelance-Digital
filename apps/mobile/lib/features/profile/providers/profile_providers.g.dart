// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'profile_providers.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The Gateway when configured, otherwise the demo's sample profiles.

@ProviderFor(profileRepository)
const profileRepositoryProvider = ProfileRepositoryProvider._();

/// The Gateway when configured, otherwise the demo's sample profiles.

final class ProfileRepositoryProvider
    extends
        $FunctionalProvider<
          ProfileRepository,
          ProfileRepository,
          ProfileRepository
        >
    with $Provider<ProfileRepository> {
  /// The Gateway when configured, otherwise the demo's sample profiles.
  const ProfileRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'profileRepositoryProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$profileRepositoryHash();

  @$internal
  @override
  $ProviderElement<ProfileRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  ProfileRepository create(Ref ref) {
    return profileRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(ProfileRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<ProfileRepository>(value),
    );
  }
}

String _$profileRepositoryHash() => r'20cb19bfa0b76a18b37d14d0f2f8467d7aaa18ce';

/// The signed-in user's own profile; reloads when the account changes.

@ProviderFor(MyProfile)
const myProfileProvider = MyProfileProvider._();

/// The signed-in user's own profile; reloads when the account changes.
final class MyProfileProvider
    extends $AsyncNotifierProvider<MyProfile, Profile> {
  /// The signed-in user's own profile; reloads when the account changes.
  const MyProfileProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'myProfileProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$myProfileHash();

  @$internal
  @override
  MyProfile create() => MyProfile();
}

String _$myProfileHash() => r'7e90d9100a8b497f53c288dadcb424a59b08764e';

/// The signed-in user's own profile; reloads when the account changes.

abstract class _$MyProfile extends $AsyncNotifier<Profile> {
  FutureOr<Profile> build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref = this.ref as $Ref<AsyncValue<Profile>, Profile>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<AsyncValue<Profile>, Profile>,
              AsyncValue<Profile>,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}

/// Statistics and the activity feed, extended page by page.

@ProviderFor(MyOverview)
const myOverviewProvider = MyOverviewProvider._();

/// Statistics and the activity feed, extended page by page.
final class MyOverviewProvider
    extends $AsyncNotifierProvider<MyOverview, ProfileOverview> {
  /// Statistics and the activity feed, extended page by page.
  const MyOverviewProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'myOverviewProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$myOverviewHash();

  @$internal
  @override
  MyOverview create() => MyOverview();
}

String _$myOverviewHash() => r'e1bca1e9c416be3af231a8486bcebfb5b91e04be';

/// Statistics and the activity feed, extended page by page.

abstract class _$MyOverview extends $AsyncNotifier<ProfileOverview> {
  FutureOr<ProfileOverview> build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref = this.ref as $Ref<AsyncValue<ProfileOverview>, ProfileOverview>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<AsyncValue<ProfileOverview>, ProfileOverview>,
              AsyncValue<ProfileOverview>,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}

@ProviderFor(publicProfile)
const publicProfileProvider = PublicProfileFamily._();

final class PublicProfileProvider
    extends $FunctionalProvider<AsyncValue<Profile>, Profile, FutureOr<Profile>>
    with $FutureModifier<Profile>, $FutureProvider<Profile> {
  const PublicProfileProvider._({
    required PublicProfileFamily super.from,
    required String super.argument,
  }) : super(
         retry: null,
         name: r'publicProfileProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$publicProfileHash();

  @override
  String toString() {
    return r'publicProfileProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<Profile> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<Profile> create(Ref ref) {
    final argument = this.argument as String;
    return publicProfile(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is PublicProfileProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$publicProfileHash() => r'9e7ab3a5e0f7dea35dd51a7f03617831950e32bb';

final class PublicProfileFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<Profile>, String> {
  const PublicProfileFamily._()
    : super(
        retry: null,
        name: r'publicProfileProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  PublicProfileProvider call(String username) =>
      PublicProfileProvider._(argument: username, from: this);

  @override
  String toString() => r'publicProfileProvider';
}

@ProviderFor(portfolio)
const portfolioProvider = PortfolioFamily._();

final class PortfolioProvider
    extends
        $FunctionalProvider<
          AsyncValue<PortfolioPage>,
          PortfolioPage,
          FutureOr<PortfolioPage>
        >
    with $FutureModifier<PortfolioPage>, $FutureProvider<PortfolioPage> {
  const PortfolioProvider._({
    required PortfolioFamily super.from,
    required (String, PortfolioKind?) super.argument,
  }) : super(
         retry: null,
         name: r'portfolioProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$portfolioHash();

  @override
  String toString() {
    return r'portfolioProvider'
        ''
        '$argument';
  }

  @$internal
  @override
  $FutureProviderElement<PortfolioPage> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<PortfolioPage> create(Ref ref) {
    final argument = this.argument as (String, PortfolioKind?);
    return portfolio(ref, argument.$1, argument.$2);
  }

  @override
  bool operator ==(Object other) {
    return other is PortfolioProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$portfolioHash() => r'a6689a854175088d4f929cd1f6f67768546f150a';

final class PortfolioFamily extends $Family
    with
        $FunctionalFamilyOverride<
          FutureOr<PortfolioPage>,
          (String, PortfolioKind?)
        > {
  const PortfolioFamily._()
    : super(
        retry: null,
        name: r'portfolioProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  PortfolioProvider call(String username, PortfolioKind? kind) =>
      PortfolioProvider._(argument: (username, kind), from: this);

  @override
  String toString() => r'portfolioProvider';
}

/// The first page of reviews [username] received.

@ProviderFor(profileReviews)
const profileReviewsProvider = ProfileReviewsFamily._();

/// The first page of reviews [username] received.

final class ProfileReviewsProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<ProfileReview>>,
          List<ProfileReview>,
          FutureOr<List<ProfileReview>>
        >
    with
        $FutureModifier<List<ProfileReview>>,
        $FutureProvider<List<ProfileReview>> {
  /// The first page of reviews [username] received.
  const ProfileReviewsProvider._({
    required ProfileReviewsFamily super.from,
    required String super.argument,
  }) : super(
         retry: null,
         name: r'profileReviewsProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$profileReviewsHash();

  @override
  String toString() {
    return r'profileReviewsProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<List<ProfileReview>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<ProfileReview>> create(Ref ref) {
    final argument = this.argument as String;
    return profileReviews(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is ProfileReviewsProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$profileReviewsHash() => r'e4c26fcd635782a4c3417b69f62f3c87c8bb184f';

/// The first page of reviews [username] received.

final class ProfileReviewsFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<List<ProfileReview>>, String> {
  const ProfileReviewsFamily._()
    : super(
        retry: null,
        name: r'profileReviewsProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// The first page of reviews [username] received.

  ProfileReviewsProvider call(String username) =>
      ProfileReviewsProvider._(argument: username, from: this);

  @override
  String toString() => r'profileReviewsProvider';
}

@ProviderFor(reviewEligibility)
const reviewEligibilityProvider = ReviewEligibilityProvider._();

final class ReviewEligibilityProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<ReviewEligibility>>,
          List<ReviewEligibility>,
          FutureOr<List<ReviewEligibility>>
        >
    with
        $FutureModifier<List<ReviewEligibility>>,
        $FutureProvider<List<ReviewEligibility>> {
  const ReviewEligibilityProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'reviewEligibilityProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$reviewEligibilityHash();

  @$internal
  @override
  $FutureProviderElement<List<ReviewEligibility>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<ReviewEligibility>> create(Ref ref) {
    return reviewEligibility(ref);
  }
}

String _$reviewEligibilityHash() => r'fa25766729864e5861ec01762cb6309fbd5f30c8';

@ProviderFor(skillCatalog)
const skillCatalogProvider = SkillCatalogProvider._();

final class SkillCatalogProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<CatalogSkill>>,
          List<CatalogSkill>,
          FutureOr<List<CatalogSkill>>
        >
    with
        $FutureModifier<List<CatalogSkill>>,
        $FutureProvider<List<CatalogSkill>> {
  const SkillCatalogProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'skillCatalogProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$skillCatalogHash();

  @$internal
  @override
  $FutureProviderElement<List<CatalogSkill>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<CatalogSkill>> create(Ref ref) {
    return skillCatalog(ref);
  }
}

String _$skillCatalogHash() => r'224407289f2a4adfe7ccb9e446264956ffd131fc';
