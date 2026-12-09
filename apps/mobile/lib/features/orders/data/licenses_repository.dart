import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/providers/core_providers.dart';

Map<String, Object?> _map(Object? v) =>
    v is Map ? v.cast<String, Object?>() : const {};
String _s(Object? v) => v is String ? v : '';
DateTime? _t(Object? v) => v is String ? DateTime.tryParse(v)?.toLocal() : null;

/// A license certificate, or what a public lookup of its code shows. The
/// lookup never carries buyer, seller, price or order data.
class IssuedLicense {
  const IssuedLicense({
    required this.code,
    required this.assetTitle,
    required this.assetVersion,
    required this.tier,
    required this.issuedAt,
    this.orderId = '',
    this.assetId = '',
    this.exclusive = false,
    this.projectName,
    this.attributionRequired = false,
    this.termsVersion,
    this.contentHash = '',
    this.revokedAt,
    this.status = '',
  });

  factory IssuedLicense.fromApi(Map<String, Object?> j) => IssuedLicense(
    code: _s(j['code']),
    orderId: _s(j['order_id']),
    assetId: _s(j['asset_id']),
    assetTitle: _s(j['asset_title']),
    assetVersion: (j['asset_version'] as num?)?.toInt() ?? 1,
    tier: _s(j['tier']),
    exclusive: j['exclusive'] == true,
    projectName: _s(j['project_name']).isEmpty ? null : _s(j['project_name']),
    attributionRequired: j['attribution_required'] == true,
    termsVersion: _s(j['terms_version']).isEmpty
        ? null
        : _s(j['terms_version']),
    contentHash: _s(j['content_hash']),
    issuedAt: _t(j['issued_at']) ?? DateTime.fromMillisecondsSinceEpoch(0),
    revokedAt: _t(j['revoked_at']),
    status: _s(j['status']),
  );

  final String code, orderId, assetId, assetTitle, tier, contentHash, status;
  final int assetVersion;
  final bool exclusive, attributionRequired;
  final String? projectName, termsVersion;
  final DateTime issuedAt;
  final DateTime? revokedAt;

  bool get active => status.isEmpty ? revokedAt == null : status == 'ACTIVE';
}

abstract interface class LicensesRepository {
  Future<List<IssuedLicense>> mine();
  Future<IssuedLicense> verify(String code);
}

class ApiLicensesRepository implements LicensesRepository {
  const ApiLicensesRepository(this._api);
  final ApiClient _api;

  @override
  Future<List<IssuedLicense>> mine() => _api.get(
    '/me/licenses',
    query: {'role': 'buyer'},
    decode: (d) => [
      for (final l in _map(d)['items'] as List? ?? const [])
        IssuedLicense.fromApi(_map(l)),
    ],
  );

  @override
  Future<IssuedLicense> verify(String code) => _api.get(
    '/licenses/${Uri.encodeComponent(code.trim())}',
    decode: (d) => IssuedLicense.fromApi(_map(d)),
  );
}

class PreviewLicensesRepository implements LicensesRepository {
  static final _sample = IssuedLicense(
    code: 'PRV-DEMO-0001',
    orderId: 'o3',
    assetId: 'a1',
    assetTitle: 'Bộ mã nguồn website bán hàng', // vi-only: preview demo data
    assetVersion: 1,
    tier: 'commercial',
    projectName: 'Cửa hàng mẫu', // vi-only: preview demo data
    termsVersion: '2026-11',
    issuedAt: DateTime(2026, 11, 2),
  );

  @override
  Future<List<IssuedLicense>> mine() async => [_sample];

  @override
  Future<IssuedLicense> verify(String code) async => code.trim() == _sample.code
      ? _sample
      : throw ApiException.of(404, 'NOT_FOUND');
}

final licensesRepositoryProvider = Provider<LicensesRepository>(
  (ref) => ref.watch(appConfigProvider).apiConfigured
      ? ApiLicensesRepository(ref.watch(apiClientProvider))
      : PreviewLicensesRepository(),
);

final myLicensesProvider = FutureProvider.autoDispose<List<IssuedLicense>>((
  ref,
) {
  watchAccount(ref);
  return ref.watch(licensesRepositoryProvider).mine();
});
