import 'package:riverpod_annotation/riverpod_annotation.dart';

import '../../../core/providers/core_providers.dart';
import '../data/preview_profile_repository.dart';
import '../data/profile_models.dart';
import '../data/profile_repository.dart';

part 'profile_providers.g.dart';

/// The Gateway when configured, otherwise the demo's sample profiles.
@Riverpod(keepAlive: true)
ProfileRepository profileRepository(Ref ref) =>
    ref.watch(appConfigProvider).apiConfigured
    ? ApiProfileRepository(ref.watch(apiClientProvider))
    : PreviewProfileRepository();

/// The signed-in user's own profile; reloads when the account changes.
@Riverpod(keepAlive: true)
class MyProfile extends _$MyProfile {
  @override
  Future<Profile> build() {
    watchAccount(ref);
    return ref.watch(profileRepositoryProvider).me();
  }

  /// Fetches directly: awaiting [future] would wait out Riverpod's retries.
  Future<void> reload() async =>
      state = await AsyncValue.guard(ref.read(profileRepositoryProvider).me);

  void set(Profile profile) => state = AsyncData(profile);
}

/// Statistics and the activity feed, extended page by page.
@riverpod
class MyOverview extends _$MyOverview {
  @override
  Future<ProfileOverview> build() {
    watchAccount(ref);
    return ref.watch(profileRepositoryProvider).overview();
  }

  Future<void> loadMore() async {
    final current = state.value;
    final cursor = current?.nextCursor;
    if (current == null || cursor == null) return;
    final next = await ref
        .read(profileRepositoryProvider)
        .overview(cursor: cursor);
    state = AsyncData(
      next.copyWith(activities: [...current.activities, ...next.activities]),
    );
  }
}

@riverpod
Future<Profile> publicProfile(Ref ref, String username) =>
    ref.watch(profileRepositoryProvider).public(username);

@riverpod
Future<PortfolioPage> portfolio(
  Ref ref,
  String username,
  PortfolioKind? kind,
) => ref.watch(profileRepositoryProvider).portfolio(username, kind: kind);

/// The first page of reviews [username] received.
@riverpod
Future<List<ProfileReview>> profileReviews(Ref ref, String username) =>
    ref.watch(profileRepositoryProvider).reviews(username);

@riverpod
Future<List<ReviewEligibility>> reviewEligibility(Ref ref) {
  watchAccount(ref);
  return ref.watch(profileRepositoryProvider).eligibility();
}

@riverpod
Future<List<CatalogSkill>> skillCatalog(Ref ref) =>
    ref.watch(profileRepositoryProvider).catalog();
