import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

import '../../../core/providers/core_providers.dart';
import '../../../shared/widgets/project_limit.dart';
import '../data/seller_repository.dart';
import 'market_providers.dart';

part 'seller_providers.g.dart';

@Riverpod(keepAlive: true)
SellerRepository sellerRepository(Ref ref) =>
    ref.watch(appConfigProvider).apiConfigured
    ? ApiSellerRepository(ref.watch(apiClientProvider))
    : PreviewSellerRepository();

@riverpod
class MyAssets extends _$MyAssets {
  @override
  Future<PagedList<SellerAsset>> build() async {
    watchAccount(ref);
    return PagedList.first(await ref.watch(sellerRepositoryProvider).mine());
  }

  Future<void> loadMore({bool retry = false}) => loadNextPage(
    ref,
    read: () => state.value,
    emit: (list) => state = AsyncData(list),
    fetch: (cursor) => ref.read(sellerRepositoryProvider).mine(cursor: cursor),
    id: (asset) => asset.id,
    retry: retry,
  );
}

@riverpod
Future<Ownership> assetOwnership(Ref ref, String assetId) =>
    ref.watch(sellerRepositoryProvider).ownership(assetId);

final assetLimitProvider = FutureProvider.autoDispose<ProjectLimit>((ref) {
  watchAccount(ref);
  return ref.watch(sellerRepositoryProvider).assetLimit();
});
