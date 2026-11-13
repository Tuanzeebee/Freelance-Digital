import 'package:riverpod_annotation/riverpod_annotation.dart';

import '../../../core/providers/core_providers.dart';
import '../../auth/providers/me_provider.dart';
import '../data/wallet_repository.dart';

part 'wallet_providers.g.dart';

@Riverpod(keepAlive: true)
WalletRepository walletRepository(Ref ref) =>
    ref.watch(appConfigProvider).apiConfigured
    ? ApiWalletRepository(ref.watch(apiClientProvider))
    : PreviewWalletRepository();

@riverpod
Future<EscrowSummary> escrowSummary(Ref ref) {
  watchAccount(ref);
  return ref.watch(walletRepositoryProvider).summary();
}

/// The primary (else first) linked wallet; the demo shows a sample one.
@riverpod
Future<String?> walletAddress(Ref ref) async {
  if (!ref.watch(appConfigProvider).apiConfigured) {
    return '0x3a7f5b1e8c4d2a6f9e0b3c7d1a5e8f2b4c6d9d2c';
  }
  final me = await ref.watch(currentMeProvider.future);
  final wallets = me?.wallets ?? const [];
  return (wallets.where((w) => w.primary).firstOrNull ?? wallets.firstOrNull)
      ?.address;
}

@riverpod
Future<String> fujiBalance(Ref ref, String address) =>
    ref.watch(walletRepositoryProvider).fujiBalance(address);
