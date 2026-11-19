import 'package:riverpod_annotation/riverpod_annotation.dart';

import '../../../core/providers/core_providers.dart';
import '../data/me.dart';
import '../data/me_repository.dart';

part 'me_provider.g.dart';

@Riverpod(keepAlive: true)
MeRepository meRepository(Ref ref) =>
    MeRepository(ref.watch(apiClientProvider));

/// The signed-in account; null when signed out. Reloads when the account
/// behind the session changes.
@Riverpod(keepAlive: true)
class CurrentMe extends _$CurrentMe {
  @override
  Future<Me?> build() async {
    if (watchAccount(ref) == null) return null;
    return ref.watch(meRepositoryProvider).fetch();
  }

  /// Fetches again; returns the account, or null when it could not load.
  /// Fetches directly: awaiting [future] would wait out Riverpod's retries.
  Future<Me?> reload() async {
    if (ref.read(authControllerProvider).session == null) {
      state = const AsyncData(null);
    } else {
      state = await AsyncValue.guard(ref.read(meRepositoryProvider).fetch);
    }
    return state.value;
  }

  void tourSeen(String id) {
    if (state.value case final me? when !me.toursSeen.contains(id)) {
      state = AsyncData(me.copyWith(toursSeen: [...me.toursSeen, id]));
    }
  }

  void termsAccepted(String version) {
    if (state.value case final me?) {
      state = AsyncData(me.copyWith(termsAcceptedVersion: version));
    }
  }
}

/// Onboarding answers chosen before sign-in, sent once the session exists.
@Riverpod(keepAlive: true)
class PendingOnboarding extends _$PendingOnboarding {
  @override
  Map<String, Object>? build() => null;

  void hold(Map<String, Object> body) => state = body;

  Map<String, Object>? take() {
    final body = state;
    state = null;
    return body;
  }
}
