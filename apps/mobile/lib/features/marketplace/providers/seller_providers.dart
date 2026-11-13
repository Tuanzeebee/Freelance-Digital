import 'package:riverpod_annotation/riverpod_annotation.dart';

import '../../../core/providers/core_providers.dart';
import '../data/seller_repository.dart';

part 'seller_providers.g.dart';

@Riverpod(keepAlive: true)
SellerRepository sellerRepository(Ref ref) =>
    ref.watch(appConfigProvider).apiConfigured
    ? ApiSellerRepository(ref.watch(apiClientProvider))
    : PreviewSellerRepository();

@riverpod
Future<List<SellerAsset>> myAssets(Ref ref) {
  watchAccount(ref);
  return ref.watch(sellerRepositoryProvider).mine();
}

@riverpod
Future<Ownership> assetOwnership(Ref ref, String assetId) =>
    ref.watch(sellerRepositoryProvider).ownership(assetId);
