import 'package:riverpod_annotation/riverpod_annotation.dart';

import '../../../core/providers/core_providers.dart';
import '../data/market_repository.dart';
import '../data/marketplace_preview.dart';

part 'market_providers.g.dart';

/// The Gateway when configured, otherwise the sample listings.
@Riverpod(keepAlive: true)
MarketRepository marketRepository(Ref ref) =>
    ref.watch(appConfigProvider).apiConfigured
    ? ApiMarketRepository(ref.watch(apiClientProvider))
    : PreviewMarketRepository();

@riverpod
Future<List<MarketAsset>> marketSearch(Ref ref, MarketFilter filter) =>
    ref.watch(marketRepositoryProvider).search(filter);

@riverpod
Future<MarketAsset> marketAsset(Ref ref, String id) =>
    ref.watch(marketRepositoryProvider).asset(id);
