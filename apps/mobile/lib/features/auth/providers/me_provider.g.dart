// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'me_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(meRepository)
const meRepositoryProvider = MeRepositoryProvider._();

final class MeRepositoryProvider
    extends $FunctionalProvider<MeRepository, MeRepository, MeRepository>
    with $Provider<MeRepository> {
  const MeRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'meRepositoryProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$meRepositoryHash();

  @$internal
  @override
  $ProviderElement<MeRepository> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  MeRepository create(Ref ref) {
    return meRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(MeRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<MeRepository>(value),
    );
  }
}

String _$meRepositoryHash() => r'9932ffb0cfe49298b134b17f0ffde2a503531d94';

/// The signed-in account; null when signed out. Reloads when the account
/// behind the session changes.

@ProviderFor(CurrentMe)
const currentMeProvider = CurrentMeProvider._();

/// The signed-in account; null when signed out. Reloads when the account
/// behind the session changes.
final class CurrentMeProvider extends $AsyncNotifierProvider<CurrentMe, Me?> {
  /// The signed-in account; null when signed out. Reloads when the account
  /// behind the session changes.
  const CurrentMeProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'currentMeProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$currentMeHash();

  @$internal
  @override
  CurrentMe create() => CurrentMe();
}

String _$currentMeHash() => r'205cfb0e8463a8e2c6d3bacbccbbd2e5a9e77a8d';

/// The signed-in account; null when signed out. Reloads when the account
/// behind the session changes.

abstract class _$CurrentMe extends $AsyncNotifier<Me?> {
  FutureOr<Me?> build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref = this.ref as $Ref<AsyncValue<Me?>, Me?>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<AsyncValue<Me?>, Me?>,
              AsyncValue<Me?>,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}

/// Onboarding answers chosen before sign-in, sent once the session exists.

@ProviderFor(PendingOnboarding)
const pendingOnboardingProvider = PendingOnboardingProvider._();

/// Onboarding answers chosen before sign-in, sent once the session exists.
final class PendingOnboardingProvider
    extends $NotifierProvider<PendingOnboarding, Map<String, Object>?> {
  /// Onboarding answers chosen before sign-in, sent once the session exists.
  const PendingOnboardingProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'pendingOnboardingProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$pendingOnboardingHash();

  @$internal
  @override
  PendingOnboarding create() => PendingOnboarding();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(Map<String, Object>? value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<Map<String, Object>?>(value),
    );
  }
}

String _$pendingOnboardingHash() => r'09c0866cb3e1387bfbdbf274540b031ccf54e65f';

/// Onboarding answers chosen before sign-in, sent once the session exists.

abstract class _$PendingOnboarding extends $Notifier<Map<String, Object>?> {
  Map<String, Object>? build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref = this.ref as $Ref<Map<String, Object>?, Map<String, Object>?>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<Map<String, Object>?, Map<String, Object>?>,
              Map<String, Object>?,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}
