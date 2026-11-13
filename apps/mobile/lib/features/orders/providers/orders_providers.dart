import 'package:riverpod_annotation/riverpod_annotation.dart';

import '../../../core/providers/core_providers.dart';
import '../data/orders_preview.dart';
import '../data/orders_store.dart';

part 'orders_providers.g.dart';

/// escrow-service when configured, otherwise the demo orders. A new
/// account gets a new store (no orders carried over).
@Riverpod(keepAlive: true)
OrdersStore ordersStore(Ref ref) {
  final config = ref.watch(appConfigProvider);
  final account = watchAccount(ref);
  final OrdersStore store = config.apiConfigured
      ? ApiOrdersStore(ref.watch(apiClientProvider), accountId: account ?? '')
      : OrdersPreview();
  ref.onDispose(store.dispose);
  return store;
}
