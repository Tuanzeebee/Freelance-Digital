// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'seller_providers.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(sellerRepository)
const sellerRepositoryProvider = SellerRepositoryProvider._();

final class SellerRepositoryProvider
    extends
        $FunctionalProvider<
          SellerRepository,
          SellerRepository,
          SellerRepository
        >
    with $Provider<SellerRepository> {
  const SellerRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'sellerRepositoryProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$sellerRepositoryHash();

  @$internal
  @override
  $ProviderElement<SellerRepository> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  SellerRepository create(Ref ref) {
    return sellerRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(SellerRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<SellerRepository>(value),
    );
  }
}

String _$sellerRepositoryHash() => r'552fc416851e2359ab7f340c21afca2dad7121fb';

@ProviderFor(MyAssets)
const myAssetsProvider = MyAssetsProvider._();

final class MyAssetsProvider
    extends $AsyncNotifierProvider<MyAssets, PagedList<SellerAsset>> {
  const MyAssetsProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'myAssetsProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$myAssetsHash();

  @$internal
  @override
  MyAssets create() => MyAssets();
}

String _$myAssetsHash() => r'f9f82a582ffcdef0369fe37f64ba6456da5c6fe5';

abstract class _$MyAssets extends $AsyncNotifier<PagedList<SellerAsset>> {
  FutureOr<PagedList<SellerAsset>> build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref =
        this.ref
            as $Ref<AsyncValue<PagedList<SellerAsset>>, PagedList<SellerAsset>>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<
                AsyncValue<PagedList<SellerAsset>>,
                PagedList<SellerAsset>
              >,
              AsyncValue<PagedList<SellerAsset>>,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}

@ProviderFor(assetOwnership)
const assetOwnershipProvider = AssetOwnershipFamily._();

final class AssetOwnershipProvider
    extends
        $FunctionalProvider<
          AsyncValue<Ownership>,
          Ownership,
          FutureOr<Ownership>
        >
    with $FutureModifier<Ownership>, $FutureProvider<Ownership> {
  const AssetOwnershipProvider._({
    required AssetOwnershipFamily super.from,
    required String super.argument,
  }) : super(
         retry: null,
         name: r'assetOwnershipProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$assetOwnershipHash();

  @override
  String toString() {
    return r'assetOwnershipProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<Ownership> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<Ownership> create(Ref ref) {
    final argument = this.argument as String;
    return assetOwnership(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is AssetOwnershipProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$assetOwnershipHash() => r'090ebb285173fee325b9370a242c62c731151b52';

final class AssetOwnershipFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<Ownership>, String> {
  const AssetOwnershipFamily._()
    : super(
        retry: null,
        name: r'assetOwnershipProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  AssetOwnershipProvider call(String assetId) =>
      AssetOwnershipProvider._(argument: assetId, from: this);

  @override
  String toString() => r'assetOwnershipProvider';
}
