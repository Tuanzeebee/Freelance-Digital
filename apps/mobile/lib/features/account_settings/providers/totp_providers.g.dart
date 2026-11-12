// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'totp_providers.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(totpRepository)
const totpRepositoryProvider = TotpRepositoryProvider._();

final class TotpRepositoryProvider
    extends $FunctionalProvider<TotpRepository, TotpRepository, TotpRepository>
    with $Provider<TotpRepository> {
  const TotpRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'totpRepositoryProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$totpRepositoryHash();

  @$internal
  @override
  $ProviderElement<TotpRepository> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  TotpRepository create(Ref ref) {
    return totpRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(TotpRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<TotpRepository>(value),
    );
  }
}

String _$totpRepositoryHash() => r'aadae63f3d655e546911cbd2ba24652d619fbd9d';

@ProviderFor(totpStatus)
const totpStatusProvider = TotpStatusProvider._();

final class TotpStatusProvider
    extends
        $FunctionalProvider<
          AsyncValue<TotpStatus>,
          TotpStatus,
          FutureOr<TotpStatus>
        >
    with $FutureModifier<TotpStatus>, $FutureProvider<TotpStatus> {
  const TotpStatusProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'totpStatusProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$totpStatusHash();

  @$internal
  @override
  $FutureProviderElement<TotpStatus> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<TotpStatus> create(Ref ref) {
    return totpStatus(ref);
  }
}

String _$totpStatusHash() => r'bd1805add7d77efc303fcf698b2b3f41bc49a56f';

/// One enrolment secret per visit of the 2FA screen: asking again would
/// replace the secret the user may already have scanned.

@ProviderFor(totpSetup)
const totpSetupProvider = TotpSetupProvider._();

/// One enrolment secret per visit of the 2FA screen: asking again would
/// replace the secret the user may already have scanned.

final class TotpSetupProvider
    extends
        $FunctionalProvider<
          AsyncValue<TotpSetup>,
          TotpSetup,
          FutureOr<TotpSetup>
        >
    with $FutureModifier<TotpSetup>, $FutureProvider<TotpSetup> {
  /// One enrolment secret per visit of the 2FA screen: asking again would
  /// replace the secret the user may already have scanned.
  const TotpSetupProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'totpSetupProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$totpSetupHash();

  @$internal
  @override
  $FutureProviderElement<TotpSetup> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<TotpSetup> create(Ref ref) {
    return totpSetup(ref);
  }
}

String _$totpSetupHash() => r'72adb5275cef7d23a8471791c0d217bb45842557';
