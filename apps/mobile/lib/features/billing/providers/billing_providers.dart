import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

import '../../../core/providers/core_providers.dart';
import '../../marketplace/providers/market_providers.dart';
import '../data/billing_repository.dart';

part 'billing_providers.g.dart';

@Riverpod(keepAlive: true)
BillingRepository billingRepository(Ref ref) =>
    ref.watch(appConfigProvider).apiConfigured
    ? ApiBillingRepository(ref.watch(apiClientProvider))
    : PreviewBillingRepository();

final billingMeProvider = FutureProvider.autoDispose<BillingMe>((ref) {
  watchAccount(ref);
  return ref.watch(billingRepositoryProvider).me();
});

final aiPricesProvider = FutureProvider.autoDispose<List<AiPrice>>(
  (ref) => ref.watch(billingRepositoryProvider).aiPrices(),
);

@riverpod
class CreditHistory extends _$CreditHistory {
  @override
  Future<PagedList<CreditTx>> build() async {
    watchAccount(ref);
    return PagedList.first(
      await ref.watch(billingRepositoryProvider).creditTransactions(1),
    );
  }

  Future<void> loadMore({bool retry = false}) => loadNextPage(
    ref,
    read: () => state.value,
    emit: (list) => state = AsyncData(list),
    fetch: (cursor) => ref
        .read(billingRepositoryProvider)
        .creditTransactions(int.parse(cursor)),
    id: (tx) => tx.id,
    retry: retry,
  );
}
