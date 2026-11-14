import 'package:dio/dio.dart';

import '../../../core/network/api_client.dart';

/// VND held for me by escrow-service (`/me/escrow-summary`, VND rows).
typedef EscrowSummary = ({
  int buyerInEscrow,
  int buyerRefunded,
  int sellerInEscrow,
  int sellerHoldback,
  int sellerScheduled,
  int sellerPaidOut,
});

/// Avalanche Fuji C-Chain public RPC: the demo rail only (ADR-011).
const fujiRpc = 'https://api.avax-test.network/ext/bc/C/rpc';

abstract interface class WalletRepository {
  Future<EscrowSummary> summary();

  /// The address's Fuji AVAX balance, e.g. `1.2500`.
  Future<String> fujiBalance(String address);
}

/// `"1500000.00"` → 1500000; amounts are decimal strings.
int _vnd(Object? v) => int.tryParse('${v ?? '0'}'.split('.').first) ?? 0;

/// Wei (hex) → AVAX with 4 decimals, without floating point.
String avaxFromWeiHex(String hex) {
  final wei = BigInt.parse(hex.replaceFirst('0x', ''), radix: 16);
  final unit = BigInt.from(10).pow(18);
  final frac = (wei % unit) * BigInt.from(10000) ~/ unit;
  return '${wei ~/ unit}.${frac.toString().padLeft(4, '0')}';
}

class ApiWalletRepository implements WalletRepository {
  ApiWalletRepository(this._api, {Dio? rpc}) : _rpc = rpc ?? Dio();
  final ApiClient _api;
  final Dio _rpc;

  @override
  Future<EscrowSummary> summary() => _api.get(
    '/me/escrow-summary',
    decode: (d) {
      Map<Object?, Object?> vnd(Object? rows) =>
          [
            for (final r in rows as List? ?? const [])
              if (r is Map && r['currency'] == 'VND') r,
          ].firstOrNull ??
          const {};
      final m = d! as Map;
      final b = vnd(m['as_buyer']), s = vnd(m['as_seller']);
      return (
        buyerInEscrow: _vnd(b['in_escrow']),
        buyerRefunded: _vnd(b['refunded']),
        sellerInEscrow: _vnd(s['in_escrow']),
        sellerHoldback: _vnd(s['holdback_held']),
        sellerScheduled: _vnd(s['payout_scheduled']),
        sellerPaidOut: _vnd(s['paid_out']),
      );
    },
  );

  @override
  Future<String> fujiBalance(String address) async {
    final res = await _rpc.post<Map<String, Object?>>(
      fujiRpc,
      data: {
        'jsonrpc': '2.0',
        'id': 1,
        'method': 'eth_getBalance',
        'params': [address, 'latest'],
      },
    );
    return avaxFromWeiHex('${res.data?['result'] ?? '0x0'}');
  }
}

class PreviewWalletRepository implements WalletRepository {
  @override
  Future<EscrowSummary> summary() async => (
    buyerInEscrow: 1890000,
    buyerRefunded: 0,
    sellerInEscrow: 2850000,
    sellerHoldback: 0,
    sellerScheduled: 5200000,
    sellerPaidOut: 12650000,
  );

  @override
  Future<String> fujiBalance(String address) async => '245.8000';
}
