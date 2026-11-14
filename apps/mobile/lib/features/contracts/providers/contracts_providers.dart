import 'package:riverpod_annotation/riverpod_annotation.dart';

import '../../../core/providers/core_providers.dart';
import '../../jobs/providers/jobs_providers.dart';
import '../data/board_models.dart';
import '../data/contract_models.dart';
import '../data/contracts_repository.dart';
import '../data/preview_contracts_repository.dart';

part 'contracts_providers.g.dart';

/// The Gateway when configured, otherwise the demo contracts.
@Riverpod(keepAlive: true)
ContractsRepository contractsRepository(Ref ref) =>
    ref.watch(appConfigProvider).apiConfigured
    ? ApiContractsRepository(ref.watch(apiClientProvider))
    : PreviewContractsRepository();

@riverpod
Future<List<ContractListItem>> myContracts(Ref ref, PartyRole role) {
  watchAccount(ref);
  return ref.watch(contractsRepositoryProvider).mine(role);
}

/// One contract; every write puts the view the server returns in place and
/// refreshes the lists (and the jobs: signing closes the job as hired).
@riverpod
class ContractDetail extends _$ContractDetail {
  @override
  Future<ContractView> build(String id) {
    watchAccount(ref);
    return ref.watch(contractsRepositoryProvider).get(id);
  }

  Future<void> run(
    Future<ContractView> Function(ContractsRepository repo) write,
  ) async {
    try {
      state = AsyncData(await write(ref.read(contractsRepositoryProvider)));
    } finally {
      ref
        ..invalidate(myContractsProvider)
        ..invalidate(myJobsProvider)
        ..invalidate(myProposalsProvider);
    }
  }

  /// After a write that returns no view (file upload or removal).
  Future<void> reload() async {
    state = AsyncData(await ref.read(contractsRepositoryProvider).get(id));
  }
}

/// A contract's task board; writes put the returned board in place.
@riverpod
class ContractBoard extends _$ContractBoard {
  @override
  Future<BoardView> build(String id) {
    watchAccount(ref);
    return ref.watch(contractsRepositoryProvider).board(id);
  }

  Future<void> run(
    Future<BoardView> Function(ContractsRepository r) write,
  ) async {
    state = AsyncData(await write(ref.read(contractsRepositoryProvider)));
    ref.invalidate(myContractsProvider);
  }
}
