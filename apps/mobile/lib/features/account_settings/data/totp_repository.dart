import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/config/app_prefs.dart';

typedef TotpStatus = ({
  bool enabled,
  DateTime? enabledAt,
  int recoveryCodesRemaining,
});
typedef TotpSetup = ({String otpauthUrl, String qrPngBase64});

/// Two-factor authentication (`/auth/2fa*`, as web `lib/twofa.ts`).
abstract interface class TotpRepository {
  Future<TotpStatus> status();

  /// Starts enrolment; the backend replaces the pending secret on every call.
  Future<TotpSetup> setup();

  /// Turns 2FA on; the recovery codes are returned only this once.
  Future<List<String>> confirm(String code);
  Future<List<String>> regenerateRecoveryCodes(String code);
  Future<void> disable(String code);
}

/// The secret inside an `otpauth://` URL, for typing it in by hand.
String? totpSecret(String otpauthUrl) =>
    Uri.tryParse(otpauthUrl)?.queryParameters['secret'];

List<String> _codes(Object? data) => [
  for (final c in (data! as Map)['recovery_codes'] as List? ?? const [])
    c as String,
];

class ApiTotpRepository implements TotpRepository {
  const ApiTotpRepository(this._api);
  final ApiClient _api;

  @override
  Future<TotpStatus> status() => _api.get(
    '/auth/2fa',
    decode: (d) {
      final m = d! as Map;
      return (
        enabled: m['enabled'] == true,
        enabledAt: DateTime.tryParse('${m['enabled_at'] ?? ''}'),
        recoveryCodesRemaining:
            (m['recovery_codes_remaining'] as num?)?.toInt() ?? 0,
      );
    },
  );

  @override
  Future<TotpSetup> setup() => _api.post(
    '/auth/2fa/setup',
    decode: (d) {
      final m = d! as Map;
      return (
        otpauthUrl: m['otpauth_url'] as String,
        qrPngBase64: m['qr_png_base64'] as String,
      );
    },
  );

  @override
  Future<List<String>> confirm(String code) =>
      _api.post('/auth/2fa/confirm', body: {'code': code}, decode: _codes);

  @override
  Future<List<String>> regenerateRecoveryCodes(String code) => _api.post(
    '/auth/2fa/recovery-codes',
    body: {'code': code},
    decode: _codes,
  );

  @override
  Future<void> disable(String code) =>
      _api.delete('/auth/2fa', body: {'code': code}, decode: (_) {});
}

/// The demo: code 123456 is always right.
class PreviewTotpRepository implements TotpRepository {
  bool _enabled = false;
  static const demoCode = '123456';

  void _check(String code) {
    if (code != demoCode) {
      throw ApiException(
        status: 400,
        code: 'MFA_INVALID_CODE',
        message: tr('Mã dùng thử không đúng.', 'The demo code is wrong.'),
      );
    }
  }

  @override
  Future<TotpStatus> status() async => (
    enabled: _enabled,
    enabledAt: _enabled ? DateTime.now() : null,
    recoveryCodesRemaining: _enabled ? 8 : 0,
  );

  @override
  Future<TotpSetup> setup() async => (
    otpauthUrl:
        'otpauth://totp/Prova:demo?secret=PROVADEMOTOTPKEY&issuer=Prova',
    qrPngBase64: '',
  );

  @override
  Future<List<String>> confirm(String code) async {
    _check(code);
    _enabled = true;
    return const ['demo-1111', 'demo-2222', 'demo-3333'];
  }

  @override
  Future<List<String>> regenerateRecoveryCodes(String code) async {
    _check(code);
    return const ['demo-4444', 'demo-5555', 'demo-6666'];
  }

  @override
  Future<void> disable(String code) async {
    _check(code);
    _enabled = false;
  }
}
