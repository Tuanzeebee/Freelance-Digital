// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'kyc_providers.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(kycRepository)
const kycRepositoryProvider = KycRepositoryProvider._();

final class KycRepositoryProvider
    extends $FunctionalProvider<KycRepository, KycRepository, KycRepository>
    with $Provider<KycRepository> {
  const KycRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'kycRepositoryProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$kycRepositoryHash();

  @$internal
  @override
  $ProviderElement<KycRepository> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  KycRepository create(Ref ref) {
    return kycRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(KycRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<KycRepository>(value),
    );
  }
}

String _$kycRepositoryHash() => r'86dfc27574fbdd44614f1cce98e0de42f76a5107';

/// The latest submission; null when there is none.

@ProviderFor(kycStatus)
const kycStatusProvider = KycStatusProvider._();

/// The latest submission; null when there is none.

final class KycStatusProvider
    extends
        $FunctionalProvider<
          AsyncValue<KycSubmission?>,
          KycSubmission?,
          FutureOr<KycSubmission?>
        >
    with $FutureModifier<KycSubmission?>, $FutureProvider<KycSubmission?> {
  /// The latest submission; null when there is none.
  const KycStatusProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'kycStatusProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$kycStatusHash();

  @$internal
  @override
  $FutureProviderElement<KycSubmission?> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<KycSubmission?> create(Ref ref) {
    return kycStatus(ref);
  }
}

String _$kycStatusHash() => r'e9dd043d3f918a7171a8d8bee4d152efebb5127d';
