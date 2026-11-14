// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'market_providers.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The Gateway when configured, otherwise the sample listings.

@ProviderFor(marketRepository)
const marketRepositoryProvider = MarketRepositoryProvider._();

/// The Gateway when configured, otherwise the sample listings.

final class MarketRepositoryProvider
    extends
        $FunctionalProvider<
          MarketRepository,
          MarketRepository,
          MarketRepository
        >
    with $Provider<MarketRepository> {
  /// The Gateway when configured, otherwise the sample listings.
  const MarketRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'marketRepositoryProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$marketRepositoryHash();

  @$internal
  @override
  $ProviderElement<MarketRepository> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  MarketRepository create(Ref ref) {
    return marketRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(MarketRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<MarketRepository>(value),
    );
  }
}

String _$marketRepositoryHash() => r'ecbb92ce36a3c582ed5bfc3fdf6de4e0e1626e02';

@ProviderFor(marketSearch)
const marketSearchProvider = MarketSearchFamily._();

final class MarketSearchProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<MarketAsset>>,
          List<MarketAsset>,
          FutureOr<List<MarketAsset>>
        >
    with
        $FutureModifier<List<MarketAsset>>,
        $FutureProvider<List<MarketAsset>> {
  const MarketSearchProvider._({
    required MarketSearchFamily super.from,
    required MarketFilter super.argument,
  }) : super(
         retry: null,
         name: r'marketSearchProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$marketSearchHash();

  @override
  String toString() {
    return r'marketSearchProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<List<MarketAsset>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<MarketAsset>> create(Ref ref) {
    final argument = this.argument as MarketFilter;
    return marketSearch(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is MarketSearchProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$marketSearchHash() => r'c151d71d7f270ad0c0183659975bbece2ca46dcd';

final class MarketSearchFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<List<MarketAsset>>, MarketFilter> {
  const MarketSearchFamily._()
    : super(
        retry: null,
        name: r'marketSearchProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  MarketSearchProvider call(MarketFilter filter) =>
      MarketSearchProvider._(argument: filter, from: this);

  @override
  String toString() => r'marketSearchProvider';
}

@ProviderFor(marketAsset)
const marketAssetProvider = MarketAssetFamily._();

final class MarketAssetProvider
    extends
        $FunctionalProvider<
          AsyncValue<MarketAsset>,
          MarketAsset,
          FutureOr<MarketAsset>
        >
    with $FutureModifier<MarketAsset>, $FutureProvider<MarketAsset> {
  const MarketAssetProvider._({
    required MarketAssetFamily super.from,
    required String super.argument,
  }) : super(
         retry: null,
         name: r'marketAssetProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$marketAssetHash();

  @override
  String toString() {
    return r'marketAssetProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<MarketAsset> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<MarketAsset> create(Ref ref) {
    final argument = this.argument as String;
    return marketAsset(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is MarketAssetProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$marketAssetHash() => r'b3f3229ac6030f0f33b8e249b234326d28c82b1f';

final class MarketAssetFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<MarketAsset>, String> {
  const MarketAssetFamily._()
    : super(
        retry: null,
        name: r'marketAssetProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  MarketAssetProvider call(String id) =>
      MarketAssetProvider._(argument: id, from: this);

  @override
  String toString() => r'marketAssetProvider';
}
