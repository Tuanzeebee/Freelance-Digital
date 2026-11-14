// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'cases_providers.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// dispute-service when configured, otherwise the demo dispute.

@ProviderFor(casesRepository)
const casesRepositoryProvider = CasesRepositoryProvider._();

/// dispute-service when configured, otherwise the demo dispute.

final class CasesRepositoryProvider
    extends
        $FunctionalProvider<CasesRepository, CasesRepository, CasesRepository>
    with $Provider<CasesRepository> {
  /// dispute-service when configured, otherwise the demo dispute.
  const CasesRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'casesRepositoryProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$casesRepositoryHash();

  @$internal
  @override
  $ProviderElement<CasesRepository> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  CasesRepository create(Ref ref) {
    return casesRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(CasesRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<CasesRepository>(value),
    );
  }
}

String _$casesRepositoryHash() => r'7847561519e40ba9f70d6c65246bf121ff9307e7';

@ProviderFor(myCases)
const myCasesProvider = MyCasesProvider._();

final class MyCasesProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<DisputeCase>>,
          List<DisputeCase>,
          FutureOr<List<DisputeCase>>
        >
    with
        $FutureModifier<List<DisputeCase>>,
        $FutureProvider<List<DisputeCase>> {
  const MyCasesProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'myCasesProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$myCasesHash();

  @$internal
  @override
  $FutureProviderElement<List<DisputeCase>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<DisputeCase>> create(Ref ref) {
    return myCases(ref);
  }
}

String _$myCasesHash() => r'f75d1f8533ba3c64b89337223f1164d07bd80943';

@ProviderFor(caseDetail)
const caseDetailProvider = CaseDetailFamily._();

final class CaseDetailProvider
    extends
        $FunctionalProvider<
          AsyncValue<CaseDetail>,
          CaseDetail,
          FutureOr<CaseDetail>
        >
    with $FutureModifier<CaseDetail>, $FutureProvider<CaseDetail> {
  const CaseDetailProvider._({
    required CaseDetailFamily super.from,
    required String super.argument,
  }) : super(
         retry: null,
         name: r'caseDetailProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$caseDetailHash();

  @override
  String toString() {
    return r'caseDetailProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<CaseDetail> $createElement($ProviderPointer pointer) =>
      $FutureProviderElement(pointer);

  @override
  FutureOr<CaseDetail> create(Ref ref) {
    final argument = this.argument as String;
    return caseDetail(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is CaseDetailProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$caseDetailHash() => r'd3d7d6994989d5d97b60f0dfd789e4c9b61b39bd';

final class CaseDetailFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<CaseDetail>, String> {
  const CaseDetailFamily._()
    : super(
        retry: null,
        name: r'caseDetailProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  CaseDetailProvider call(String caseNo) =>
      CaseDetailProvider._(argument: caseNo, from: this);

  @override
  String toString() => r'caseDetailProvider';
}
