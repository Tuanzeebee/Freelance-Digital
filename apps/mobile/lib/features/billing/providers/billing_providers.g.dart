// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'billing_providers.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(billingRepository)
const billingRepositoryProvider = BillingRepositoryProvider._();

final class BillingRepositoryProvider
    extends
        $FunctionalProvider<
          BillingRepository,
          BillingRepository,
          BillingRepository
        >
    with $Provider<BillingRepository> {
  const BillingRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'billingRepositoryProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$billingRepositoryHash();

  @$internal
  @override
  $ProviderElement<BillingRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  BillingRepository create(Ref ref) {
    return billingRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(BillingRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<BillingRepository>(value),
    );
  }
}

String _$billingRepositoryHash() => r'2b9ce8e3573908b61beea5c88786965bbcd2e96a';

@ProviderFor(CreditHistory)
const creditHistoryProvider = CreditHistoryProvider._();

final class CreditHistoryProvider
    extends $AsyncNotifierProvider<CreditHistory, PagedList<CreditTx>> {
  const CreditHistoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'creditHistoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$creditHistoryHash();

  @$internal
  @override
  CreditHistory create() => CreditHistory();
}

String _$creditHistoryHash() => r'638e02ccf86b371f2f5a378b2841a5a2ffc41148';

abstract class _$CreditHistory extends $AsyncNotifier<PagedList<CreditTx>> {
  FutureOr<PagedList<CreditTx>> build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref =
        this.ref as $Ref<AsyncValue<PagedList<CreditTx>>, PagedList<CreditTx>>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<AsyncValue<PagedList<CreditTx>>, PagedList<CreditTx>>,
              AsyncValue<PagedList<CreditTx>>,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}
