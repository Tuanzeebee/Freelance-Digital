// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'orders_providers.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// escrow-service when configured, otherwise the demo orders. A new
/// account gets a new store (no orders carried over).

@ProviderFor(ordersStore)
const ordersStoreProvider = OrdersStoreProvider._();

/// escrow-service when configured, otherwise the demo orders. A new
/// account gets a new store (no orders carried over).

final class OrdersStoreProvider
    extends $FunctionalProvider<OrdersStore, OrdersStore, OrdersStore>
    with $Provider<OrdersStore> {
  /// escrow-service when configured, otherwise the demo orders. A new
  /// account gets a new store (no orders carried over).
  const OrdersStoreProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'ordersStoreProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$ordersStoreHash();

  @$internal
  @override
  $ProviderElement<OrdersStore> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  OrdersStore create(Ref ref) {
    return ordersStore(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(OrdersStore value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<OrdersStore>(value),
    );
  }
}

String _$ordersStoreHash() => r'a39b2b64e648ed5c302a439306d498cd04445f1e';
