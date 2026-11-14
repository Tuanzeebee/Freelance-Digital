// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'wallet_providers.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(walletRepository)
const walletRepositoryProvider = WalletRepositoryProvider._();

final class WalletRepositoryProvider
    extends
        $FunctionalProvider<
          WalletRepository,
          WalletRepository,
          WalletRepository
        >
    with $Provider<WalletRepository> {
  const WalletRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'walletRepositoryProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$walletRepositoryHash();

  @$internal
  @override
  $ProviderElement<WalletRepository> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  WalletRepository create(Ref ref) {
    return walletRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(WalletRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<WalletRepository>(value),
    );
  }
}

String _$walletRepositoryHash() => r'da73b4251ea5eec57872e7dcdbcc67a52676c5dc';

@ProviderFor(escrowSummary)
const escrowSummaryProvider = EscrowSummaryProvider._();

final class EscrowSummaryProvider
    extends
        $FunctionalProvider<
          AsyncValue<EscrowSummary>,
          EscrowSummary,
          FutureOr<EscrowSummary>
        >
    with $FutureModifier<EscrowSummary>, $FutureProvider<EscrowSummary> {
  const EscrowSummaryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'escrowSummaryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$escrowSummaryHash();

  @$internal
  @override
  $FutureProviderElement<EscrowSummary> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<EscrowSummary> create(Ref ref) {
    return escrowSummary(ref);
  }
}

String _$escrowSummaryHash() => r'1a168df72936700c2f58c820d234fcf6e4c4a9c4';

/// The primary (else first) linked wallet; the demo shows a sample one.

@ProviderFor(walletAddress)
const walletAddressProvider = WalletAddressProvider._();

/// The primary (else first) linked wallet; the demo shows a sample one.

final class WalletAddressProvider
    extends $FunctionalProvider<AsyncValue<String?>, String?, FutureOr<String?>>
    with $FutureModifier<String?>, $FutureProvider<String?> {
  /// The primary (else first) linked wallet; the demo shows a sample one.
  const WalletAddressProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'walletAddressProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$walletAddressHash();

  @$internal
  @override
  $FutureProviderElement<String?> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<String?> create(Ref ref) {
    return walletAddress(ref);
  }
}

String _$walletAddressHash() => r'fcf17ac4bd684cd4c282d957d1515883889fc508';

@ProviderFor(fujiBalance)
const fujiBalanceProvider = FujiBalanceFamily._();

final class FujiBalanceProvider
    extends $FunctionalProvider<AsyncValue<String>, String, FutureOr<String>>
    with $FutureModifier<String>, $FutureProvider<String> {
  const FujiBalanceProvider._({
    required FujiBalanceFamily super.from,
    required String super.argument,
  }) : super(
         retry: null,
         name: r'fujiBalanceProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$fujiBalanceHash();

  @override
  String toString() {
    return r'fujiBalanceProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<String> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<String> create(Ref ref) {
    final argument = this.argument as String;
    return fujiBalance(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is FujiBalanceProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$fujiBalanceHash() => r'25bea917bae3ce2d87e848b345bcc44421291d2c';

final class FujiBalanceFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<String>, String> {
  const FujiBalanceFamily._()
    : super(
        retry: null,
        name: r'fujiBalanceProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  FujiBalanceProvider call(String address) =>
      FujiBalanceProvider._(argument: address, from: this);

  @override
  String toString() => r'fujiBalanceProvider';
}
