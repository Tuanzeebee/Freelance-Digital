import 'package:riverpod_annotation/riverpod_annotation.dart';

import '../../../core/providers/core_providers.dart';
import '../data/cases_repository.dart';

part 'cases_providers.g.dart';

/// dispute-service when configured, otherwise the demo dispute.
@Riverpod(keepAlive: true)
CasesRepository casesRepository(Ref ref) =>
    ref.watch(appConfigProvider).apiConfigured
    ? ApiCasesRepository(ref.watch(apiClientProvider))
    : PreviewCasesRepository();

@riverpod
Future<List<DisputeCase>> myCases(Ref ref) {
  watchAccount(ref);
  return ref.watch(casesRepositoryProvider).mine();
}

@riverpod
Future<CaseDetail> caseDetail(Ref ref, String caseNo) {
  watchAccount(ref);
  return ref.watch(casesRepositoryProvider).get(caseNo);
}
