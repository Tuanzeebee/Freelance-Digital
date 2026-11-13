// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'payout_providers.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(payoutRepository)
const payoutRepositoryProvider = PayoutRepositoryProvider._();

final class PayoutRepositoryProvider
    extends
        $FunctionalProvider<
          PayoutRepository,
          PayoutRepository,
          PayoutRepository
        >
    with $Provider<PayoutRepository> {
  const PayoutRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'payoutRepositoryProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$payoutRepositoryHash();

  @$internal
  @override
  $ProviderElement<PayoutRepository> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  PayoutRepository create(Ref ref) {
    return payoutRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(PayoutRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<PayoutRepository>(value),
    );
  }
}

String _$payoutRepositoryHash() => r'ccbd93a06a211dca093fdff132575b43bb777257';

@ProviderFor(payoutBank)
const payoutBankProvider = PayoutBankProvider._();

final class PayoutBankProvider
    extends
        $FunctionalProvider<
          AsyncValue<PayoutAccount?>,
          PayoutAccount?,
          FutureOr<PayoutAccount?>
        >
    with $FutureModifier<PayoutAccount?>, $FutureProvider<PayoutAccount?> {
  const PayoutBankProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'payoutBankProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$payoutBankHash();

  @$internal
  @override
  $FutureProviderElement<PayoutAccount?> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<PayoutAccount?> create(Ref ref) {
    return payoutBank(ref);
  }
}

String _$payoutBankHash() => r'44adebb88b878be2f2caacc4b921089fe6b702b2';
