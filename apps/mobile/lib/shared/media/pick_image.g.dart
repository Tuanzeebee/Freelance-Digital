// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'pick_image.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// Photos are downscaled on the device so a request stays under the
/// Gateway's 4 MB (web `prepareKycImage` uses the same 2000 px / 85 %).

@ProviderFor(pickImage)
const pickImageProvider = PickImageProvider._();

/// Photos are downscaled on the device so a request stays under the
/// Gateway's 4 MB (web `prepareKycImage` uses the same 2000 px / 85 %).

final class PickImageProvider
    extends $FunctionalProvider<PickImage, PickImage, PickImage>
    with $Provider<PickImage> {
  /// Photos are downscaled on the device so a request stays under the
  /// Gateway's 4 MB (web `prepareKycImage` uses the same 2000 px / 85 %).
  const PickImageProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'pickImageProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$pickImageHash();

  @$internal
  @override
  $ProviderElement<PickImage> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  PickImage create(Ref ref) {
    return pickImage(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(PickImage value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<PickImage>(value),
    );
  }
}

String _$pickImageHash() => r'3b124c092c1032c88f88d7e55039e1b94254349b';
