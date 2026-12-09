// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'asset_preview_providers.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The Gateway when configured, otherwise no previews (demo).

@ProviderFor(assetPreviewRepository)
const assetPreviewRepositoryProvider = AssetPreviewRepositoryProvider._();

/// The Gateway when configured, otherwise no previews (demo).

final class AssetPreviewRepositoryProvider
    extends
        $FunctionalProvider<
          AssetPreviewRepository,
          AssetPreviewRepository,
          AssetPreviewRepository
        >
    with $Provider<AssetPreviewRepository> {
  /// The Gateway when configured, otherwise no previews (demo).
  const AssetPreviewRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'assetPreviewRepositoryProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$assetPreviewRepositoryHash();

  @$internal
  @override
  $ProviderElement<AssetPreviewRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  AssetPreviewRepository create(Ref ref) {
    return assetPreviewRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(AssetPreviewRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<AssetPreviewRepository>(value),
    );
  }
}

String _$assetPreviewRepositoryHash() =>
    r'a544f858582742eff239a7a4c0fbb386378bea2d';

@ProviderFor(assetPreviews)
const assetPreviewsProvider = AssetPreviewsFamily._();

final class AssetPreviewsProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<PublishedPreview>>,
          List<PublishedPreview>,
          FutureOr<List<PublishedPreview>>
        >
    with
        $FutureModifier<List<PublishedPreview>>,
        $FutureProvider<List<PublishedPreview>> {
  const AssetPreviewsProvider._({
    required AssetPreviewsFamily super.from,
    required String super.argument,
  }) : super(
         retry: null,
         name: r'assetPreviewsProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$assetPreviewsHash();

  @override
  String toString() {
    return r'assetPreviewsProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<List<PublishedPreview>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<PublishedPreview>> create(Ref ref) {
    final argument = this.argument as String;
    return assetPreviews(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is AssetPreviewsProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$assetPreviewsHash() => r'2c85a02b53473eeaaed12c7cb5e3b7ff8320f865';

final class AssetPreviewsFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<List<PublishedPreview>>, String> {
  const AssetPreviewsFamily._()
    : super(
        retry: null,
        name: r'assetPreviewsProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  AssetPreviewsProvider call(String assetId) =>
      AssetPreviewsProvider._(argument: assetId, from: this);

  @override
  String toString() => r'assetPreviewsProvider';
}

/// A page key lives while its viewer is on screen; a closed viewer keeps none.

@ProviderFor(previewKey)
const previewKeyProvider = PreviewKeyFamily._();

/// A page key lives while its viewer is on screen; a closed viewer keeps none.

final class PreviewKeyProvider
    extends $FunctionalProvider<AsyncValue<String>, String, FutureOr<String>>
    with $FutureModifier<String>, $FutureProvider<String> {
  /// A page key lives while its viewer is on screen; a closed viewer keeps none.
  const PreviewKeyProvider._({
    required PreviewKeyFamily super.from,
    required (String, String) super.argument,
  }) : super(
         retry: null,
         name: r'previewKeyProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$previewKeyHash();

  @override
  String toString() {
    return r'previewKeyProvider'
        ''
        '$argument';
  }

  @$internal
  @override
  $FutureProviderElement<String> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<String> create(Ref ref) {
    final argument = this.argument as (String, String);
    return previewKey(ref, argument.$1, argument.$2);
  }

  @override
  bool operator ==(Object other) {
    return other is PreviewKeyProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$previewKeyHash() => r'815cc2acac1d696cae3f4fa6735a7cf502f91ddd';

/// A page key lives while its viewer is on screen; a closed viewer keeps none.

final class PreviewKeyFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<String>, (String, String)> {
  const PreviewKeyFamily._()
    : super(
        retry: null,
        name: r'previewKeyProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// A page key lives while its viewer is on screen; a closed viewer keeps none.

  PreviewKeyProvider call(String assetId, String previewId) =>
      PreviewKeyProvider._(argument: (assetId, previewId), from: this);

  @override
  String toString() => r'previewKeyProvider';
}
