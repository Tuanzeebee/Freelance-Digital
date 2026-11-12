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
    final auth = ref.watch(authControllerProvider);
    final accountId = auth.session?.account.id;
    void onAuth() {
      if (auth.session?.account.id != accountId) ref.invalidateSelf();
    }

    auth.addListener(onAuth);
    ref.onDispose(() => auth.removeListener(onAuth));
    if (accountId == null) return null;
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
