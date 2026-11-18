import 'package:riverpod_annotation/riverpod_annotation.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../orders/providers/orders_providers.dart';
import '../../../core/providers/core_providers.dart';
import '../data/cases_repository.dart';

part 'cases_providers.g.dart';

/// dispute-service when configured, otherwise the demo dispute.
@Riverpod(keepAlive: true)
CasesRepository casesRepository(Ref ref) =>
    ref.watch(appConfigProvider).apiConfigured
    ? ApiCasesRepository(ref.watch(apiClientProvider))
    : PreviewCasesRepository();

/// What a ruling gave back on a post-release claim. The case API does not
/// carry it for the parties, the buyer's order does (null for the seller).
final claimApprovedProvider = FutureProvider.autoDispose.family<int?, String>((
  ref,
  orderId,
) async {
  try {
    final order = await ref.read(ordersStoreProvider).load(orderId);
    return order.postRelease?.claim?.approvedVnd;
  } on Object {
    return null;
  }
});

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
