import 'package:riverpod_annotation/riverpod_annotation.dart';

import '../../../core/providers/core_providers.dart';
import '../data/payout_repository.dart';

part 'payout_providers.g.dart';

@Riverpod(keepAlive: true)
PayoutRepository payoutRepository(Ref ref) =>
    ref.watch(appConfigProvider).apiConfigured
    ? ApiPayoutRepository(ref.watch(apiClientProvider))
    : PreviewPayoutRepository();

@riverpod
Future<PayoutAccount?> payoutBank(Ref ref) {
  watchAccount(ref);
  return ref.watch(payoutRepositoryProvider).bank();
}
