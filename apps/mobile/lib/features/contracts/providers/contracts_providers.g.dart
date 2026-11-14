// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'contracts_providers.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The Gateway when configured, otherwise the demo contracts.

@ProviderFor(contractsRepository)
const contractsRepositoryProvider = ContractsRepositoryProvider._();

/// The Gateway when configured, otherwise the demo contracts.

final class ContractsRepositoryProvider
    extends
        $FunctionalProvider<
          ContractsRepository,
          ContractsRepository,
          ContractsRepository
        >
    with $Provider<ContractsRepository> {
  /// The Gateway when configured, otherwise the demo contracts.
  const ContractsRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'contractsRepositoryProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$contractsRepositoryHash();

  @$internal
  @override
  $ProviderElement<ContractsRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  ContractsRepository create(Ref ref) {
    return contractsRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(ContractsRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<ContractsRepository>(value),
    );
  }
}

String _$contractsRepositoryHash() =>
    r'03fed3155e600eb7e06ac7b1ff7bee404aa716bd';

@ProviderFor(myContracts)
const myContractsProvider = MyContractsFamily._();

final class MyContractsProvider
    extends
        $FunctionalProvider<
          AsyncValue<List<ContractListItem>>,
          List<ContractListItem>,
          FutureOr<List<ContractListItem>>
        >
    with
        $FutureModifier<List<ContractListItem>>,
        $FutureProvider<List<ContractListItem>> {
  const MyContractsProvider._({
    required MyContractsFamily super.from,
    required PartyRole super.argument,
  }) : super(
         retry: null,
         name: r'myContractsProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$myContractsHash();

  @override
  String toString() {
    return r'myContractsProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<List<ContractListItem>> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<List<ContractListItem>> create(Ref ref) {
    final argument = this.argument as PartyRole;
    return myContracts(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is MyContractsProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$myContractsHash() => r'22e73c978fcca7049dcfb6b4907463fc69ce123b';

final class MyContractsFamily extends $Family
    with
        $FunctionalFamilyOverride<FutureOr<List<ContractListItem>>, PartyRole> {
  const MyContractsFamily._()
    : super(
        retry: null,
        name: r'myContractsProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  MyContractsProvider call(PartyRole role) =>
      MyContractsProvider._(argument: role, from: this);

  @override
  String toString() => r'myContractsProvider';
}

/// One contract; every write puts the view the server returns in place and
/// refreshes the lists (and the jobs: signing closes the job as hired).

@ProviderFor(ContractDetail)
const contractDetailProvider = ContractDetailFamily._();

/// One contract; every write puts the view the server returns in place and
/// refreshes the lists (and the jobs: signing closes the job as hired).
final class ContractDetailProvider
    extends $AsyncNotifierProvider<ContractDetail, ContractView> {
  /// One contract; every write puts the view the server returns in place and
  /// refreshes the lists (and the jobs: signing closes the job as hired).
  const ContractDetailProvider._({
    required ContractDetailFamily super.from,
    required String super.argument,
  }) : super(
         retry: null,
         name: r'contractDetailProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$contractDetailHash();

  @override
  String toString() {
    return r'contractDetailProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  ContractDetail create() => ContractDetail();

  @override
  bool operator ==(Object other) {
    return other is ContractDetailProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$contractDetailHash() => r'e4c497ae4a6c16384b07fccceb059200b413a77e';

/// One contract; every write puts the view the server returns in place and
/// refreshes the lists (and the jobs: signing closes the job as hired).

final class ContractDetailFamily extends $Family
    with
        $ClassFamilyOverride<
          ContractDetail,
          AsyncValue<ContractView>,
          ContractView,
          FutureOr<ContractView>,
          String
        > {
  const ContractDetailFamily._()
    : super(
        retry: null,
        name: r'contractDetailProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// One contract; every write puts the view the server returns in place and
  /// refreshes the lists (and the jobs: signing closes the job as hired).

  ContractDetailProvider call(String id) =>
      ContractDetailProvider._(argument: id, from: this);

  @override
  String toString() => r'contractDetailProvider';
}

/// One contract; every write puts the view the server returns in place and
/// refreshes the lists (and the jobs: signing closes the job as hired).

abstract class _$ContractDetail extends $AsyncNotifier<ContractView> {
  late final _$args = ref.$arg as String;
  String get id => _$args;

  FutureOr<ContractView> build(String id);
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build(_$args);
    final ref = this.ref as $Ref<AsyncValue<ContractView>, ContractView>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<AsyncValue<ContractView>, ContractView>,
              AsyncValue<ContractView>,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}

/// A contract's task board; writes put the returned board in place.

@ProviderFor(ContractBoard)
const contractBoardProvider = ContractBoardFamily._();

/// A contract's task board; writes put the returned board in place.
final class ContractBoardProvider
    extends $AsyncNotifierProvider<ContractBoard, BoardView> {
  /// A contract's task board; writes put the returned board in place.
  const ContractBoardProvider._({
    required ContractBoardFamily super.from,
    required String super.argument,
  }) : super(
         retry: null,
         name: r'contractBoardProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$contractBoardHash();

  @override
  String toString() {
    return r'contractBoardProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  ContractBoard create() => ContractBoard();

  @override
  bool operator ==(Object other) {
    return other is ContractBoardProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$contractBoardHash() => r'f9083a6aa10cbc5e92cd0089bd4160a4cb17b370';

/// A contract's task board; writes put the returned board in place.

final class ContractBoardFamily extends $Family
    with
        $ClassFamilyOverride<
          ContractBoard,
          AsyncValue<BoardView>,
          BoardView,
          FutureOr<BoardView>,
          String
        > {
  const ContractBoardFamily._()
    : super(
        retry: null,
        name: r'contractBoardProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// A contract's task board; writes put the returned board in place.

  ContractBoardProvider call(String id) =>
      ContractBoardProvider._(argument: id, from: this);

  @override
  String toString() => r'contractBoardProvider';
}

/// A contract's task board; writes put the returned board in place.

abstract class _$ContractBoard extends $AsyncNotifier<BoardView> {
  late final _$args = ref.$arg as String;
  String get id => _$args;

  FutureOr<BoardView> build(String id);
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build(_$args);
    final ref = this.ref as $Ref<AsyncValue<BoardView>, BoardView>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<AsyncValue<BoardView>, BoardView>,
              AsyncValue<BoardView>,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}
