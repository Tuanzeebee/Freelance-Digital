import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/utils/formatters.dart';
import '../../../core/config/app_prefs.dart';

/// The bank account sales are paid into; the server keeps only the last 4
/// digits readable.
typedef PayoutAccount = ({
  String id,
  String bankBin,
  String last4,
  String accountName,
});

/// NAPAS account names are upper-case ASCII.
String napasName(String name) =>
    foldVietnamese(name.trim()).toUpperCase().replaceAll(RegExp(r'\s+'), ' ');

/// Mirrors escrow-service's checks so the form answers before the server.
String? validatePayout(String bin, String number, String name) {
  if (!RegExp(r'^[0-9]{6}$').hasMatch(bin)) {
    return tr('Chọn ngân hàng.', 'Pick a bank.');
  }
  if (!RegExp(r'^[0-9]{6,19}$').hasMatch(number.replaceAll(' ', ''))) {
    return tr(
      'Số tài khoản gồm 6–19 chữ số.',
      'An account number has 6–19 digits.',
    );
  }
  if (!RegExp(r'^[A-Z0-9 .-]{2,70}$').hasMatch(napasName(name))) {
    return tr(
      'Tên chủ tài khoản viết như trên thẻ, không ký tự đặc biệt.',
      'Write the holder name as on the card, without special characters.',
    );
  }
  return null;
}

/// escrow-service `/me/payout-accounts` (T10). Only the bank kind: the
/// crypto rail is a Fuji demo (ADR-011).
abstract interface class PayoutRepository {
  Future<PayoutAccount?> bank();

  /// Replaces the current bank account; needs a fresh OTP sign-in.
  Future<PayoutAccount> setBank(String bin, String number, String name);
  Future<void> delete(String id);
}

PayoutAccount _account(Map<String, Object?> m) => (
  id: '${m['id']}',
  bankBin: '${m['bank_bin'] ?? ''}',
  last4: '${m['account_number_last4'] ?? ''}',
  accountName: '${m['account_name'] ?? ''}',
);

class ApiPayoutRepository implements PayoutRepository {
  const ApiPayoutRepository(this._api);
  final ApiClient _api;

  @override
  Future<PayoutAccount?> bank() => _api.get(
    '/me/payout-accounts',
    decode: (d) {
      for (final a in ((d! as Map)['items'] as List? ?? const [])) {
        final m = (a as Map).cast<String, Object?>();
        if (m['kind'] == 'BANK') return _account(m);
      }
      return null;
    },
  );

  @override
  Future<PayoutAccount> setBank(String bin, String number, String name) =>
      _api.post(
        '/me/payout-accounts',
        body: {
          'kind': 'BANK',
          'bank_bin': bin,
          'account_number': number.replaceAll(' ', ''),
          'account_name': napasName(name),
        },
        decode: (d) => _account((d! as Map).cast()),
      );

  @override
  Future<void> delete(String id) => _api.delete(
    '/me/payout-accounts/${Uri.encodeComponent(id)}',
    decode: (_) {},
  );
}

class PreviewPayoutRepository implements PayoutRepository {
  PayoutAccount? _bank;

  @override
  Future<PayoutAccount?> bank() async => _bank;

  @override
  Future<PayoutAccount> setBank(String bin, String number, String name) async {
    final error = validatePayout(bin, number, name);
    if (error != null) throw ApiException.of(400, 'VALIDATION_ERROR');
    final n = number.replaceAll(' ', '');
    return _bank = (
      id: 'pa-demo',
      bankBin: bin,
      last4: n.substring(n.length - 4),
      accountName: napasName(name),
    );
  }

  @override
  Future<void> delete(String id) async => _bank = null;
}
