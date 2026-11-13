// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'open_file.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(openBytes)
const openBytesProvider = OpenBytesProvider._();

final class OpenBytesProvider
    extends $FunctionalProvider<OpenBytes, OpenBytes, OpenBytes>
    with $Provider<OpenBytes> {
  const OpenBytesProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'openBytesProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$openBytesHash();

  @$internal
  @override
  $ProviderElement<OpenBytes> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  OpenBytes create(Ref ref) {
    return openBytes(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(OpenBytes value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<OpenBytes>(value),
    );
  }
}

String _$openBytesHash() => r'c6666f7c505043b2eefda3f7d2997f1e31081188';

@ProviderFor(pickFiles)
const pickFilesProvider = PickFilesProvider._();

final class PickFilesProvider
    extends $FunctionalProvider<PickFiles, PickFiles, PickFiles>
    with $Provider<PickFiles> {
  const PickFilesProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'pickFilesProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$pickFilesHash();

  @$internal
  @override
  $ProviderElement<PickFiles> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  PickFiles create(Ref ref) {
    return pickFiles(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(PickFiles value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<PickFiles>(value),
    );
  }
}

String _$pickFilesHash() => r'4e97b253594f7d546cc61448e89b50f1fabeaa91';
