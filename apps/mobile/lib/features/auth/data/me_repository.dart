import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import 'me.dart';

/// `/me` and wallet linking (user-service), through the Gateway.
class MeRepository {
  const MeRepository(this._api);
  final ApiClient _api;

  Future<Me> fetch() => _api.get(
    '/me',
    decode: (data) => Me.fromApi(data! as Map<String, Object?>),
  );

  /// PUT `/me/onboarding`. A 409 means another device already saved it.
  Future<void> completeOnboarding(Map<String, Object> body) async {
    try {
      await _api.put('/me/onboarding', body: body, decode: (_) {});
    } on ApiException catch (e) {
      if (e.status != 409) rethrow;
    }
  }

  Future<void> acceptTerms(String version) =>
      _api.put('/me/terms', body: {'version': version}, decode: (_) {});

  Future<String> walletLinkNonce(String address, int chainId) => _api.post(
    '/auth/wallets/nonce',
    body: {'address': address, 'chainId': chainId},
    decode: (data) => (data! as Map)['message'] as String,
  );

  Future<void> linkWallet(
    String message,
    String signature,
    String walletType,
  ) => _api.post(
    '/auth/wallets',
    body: {
      'message': message,
      'signature': signature,
      'wallet_type': walletType,
    },
    decode: (_) {},
  );

  Future<void> unlinkWallet(String id) =>
      _api.delete('/auth/wallets/${Uri.encodeComponent(id)}', decode: (_) {});
}
