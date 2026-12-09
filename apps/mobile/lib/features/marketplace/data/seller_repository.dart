import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../../shared/widgets/project_limit.dart';
import 'market_repository.dart';
import '../../../core/config/app_prefs.dart';

/// One license tier of an asset (ADR-050). Every field the server sent is
/// kept so a later PATCH cannot drop what this app does not show.
class SellerLicense {
  const SellerLicense({
    required this.tier,
    required this.priceVnd,
    this.priceAvaxWei = '',
    this.slots,
    this.attributionRequired = false,
    this.priorLicenses,
    this.priorLicensesNote,
  });

  factory SellerLicense.fromApi(Map<String, Object?> j) => SellerLicense(
    tier: '${j['tier'] ?? ''}',
    priceVnd: (j['price_vnd'] as num?)?.toInt() ?? 0,
    priceAvaxWei: '${j['price_avax_wei'] ?? ''}',
    slots: (j['slots'] as num?)?.toInt(),
    attributionRequired: j['attribution_required'] == true,
    priorLicenses: j['prior_licenses'] as String?,
    priorLicensesNote: j['prior_licenses_note'] as String?,
  );

  final String tier, priceAvaxWei;
  final int priceVnd;
  final int? slots;
  final bool attributionRequired;
  final String? priorLicenses, priorLicensesNote;

  SellerLicense withPrice(int vnd) => SellerLicense(
    tier: tier,
    priceVnd: vnd,
    priceAvaxWei: priceAvaxWei,
    slots: slots,
    attributionRequired: attributionRequired,
    priorLicenses: priorLicenses,
    priorLicensesNote: priorLicensesNote,
  );

  Map<String, Object?> toApi() => {
    'tier': tier,
    'price_vnd': priceVnd,
    'price_avax_wei': priceAvaxWei,
    'slots': ?slots,
    'attribution_required': attributionRequired,
    'prior_licenses': ?priorLicenses,
    'prior_licenses_note': ?priorLicensesNote,
  };
}

/// One of my assets (T9), as `/me/assets` returns it.
class SellerAsset {
  const SellerAsset({
    required this.id,
    required this.title,
    required this.status,
    required this.saleStatus,
    required this.updatedAt,
    this.description = '',
    this.priceVnd,
    this.statusReason = '',
    this.licenses = const [],
  });

  factory SellerAsset.fromApi(Map<String, Object?> j) => SellerAsset(
    id: '${j['id']}',
    title: '${j['title'] ?? ''}',
    description: '${j['description'] ?? ''}',
    status: '${j['status'] ?? ''}',
    saleStatus: '${j['sale_status'] ?? ''}',
    priceVnd: (j['price_vnd'] as num?)?.toInt(),
    statusReason: '${j['status_reason'] ?? ''}',
    updatedAt: DateTime.parse('${j['updated_at']}'),
    licenses: [
      for (final l in j['licenses'] as List? ?? const [])
        SellerLicense.fromApi((l as Map).cast()),
    ],
  );

  final String id, title, description, status, saleStatus, statusReason;
  final int? priceVnd;
  final List<SellerLicense> licenses;

  /// Priced per tier: `price_vnd` alone must not be patched (ADR-050).
  bool get hasLicenses => licenses.isNotEmpty;
  final DateTime updatedAt;

  bool get registered => status == 'REGISTERED';
  bool get listed => saleStatus == 'LISTED';

  /// asset-service's ETag is `updated_at` in Unix microseconds.
  String get etag => '"${updatedAt.microsecondsSinceEpoch}"';

  String get statusLabel => switch (status) {
    'REGISTERED' =>
      listed ? tr('Đang bán', 'On sale') : tr('Tạm ngừng bán', 'Paused'),
    'DRAFT' || 'PENDING' => tr('Đang tải lên', 'Uploading'),
    'DETECTING' => tr('Đang đối chiếu mã nguồn', 'Checking the source code'),
    'PASSED' || 'REGISTERING' => tr(
      'Chờ đăng ký trên blockchain',
      'Waiting for blockchain registration',
    ),
    'HOLD' => tr('Chờ duyệt', 'Awaiting approval'),
    'REJECTED' => tr('Bị từ chối', 'Rejected'),
    'FAILED' || 'UPLOAD_FAILED' => tr('Lỗi xử lý', 'Processing error'),
    'ABANDONED' => tr('Đã huỷ', 'Cancelled'),
    _ => status,
  };
}

/// What the chain says about an asset (`/assets/:id/ownership`).
typedef Ownership = ({
  bool registered,
  int chainId,
  String contract,
  String onchainAssetId,
  String contentHash,
  String ownerWallet,
  String txHash,
  DateTime? registeredAt,
  String explorerTxUrl,
});

/// Seller tools: my assets, VND price, on/off sale, and the NFT proof.
/// Upload stays on web: it needs a SIWE wallet and the on-chain register tx.
abstract interface class SellerRepository {
  Future<MarketPage<SellerAsset>> mine({String? cursor});

  /// Listed assets and the plan's limit.
  Future<ProjectLimit> assetLimit();
  Future<SellerAsset> setPrice(SellerAsset asset, int vnd);

  /// Changes the fields given; null leaves one as it is.
  Future<SellerAsset> setDetails(
    SellerAsset asset, {
    String? title,
    String? description,
  });

  /// Replaces the whole license set; the seller has confirmed the rights.
  Future<SellerAsset> setLicenses(
    SellerAsset asset,
    List<SellerLicense> licenses,
  );
  Future<SellerAsset> setListed(String id, bool listed);
  Future<Ownership> ownership(String assetId);
}

String _s(Object? v) => v is String ? v : '';

class ApiSellerRepository implements SellerRepository {
  const ApiSellerRepository(this._api);
  final ApiClient _api;

  static SellerAsset _one(Object? d) => SellerAsset.fromApi((d! as Map).cast());

  /// A buyer-only account may not sell (403): it simply has no assets.
  @override
  Future<MarketPage<SellerAsset>> mine({String? cursor}) => _api
      .get(
        '/me/assets',
        query: {'limit': 50, 'cursor': ?cursor},
        decode: (d) => MarketPage(
          [
            for (final a in ((d! as Map)['items'] as List? ?? const []))
              SellerAsset.fromApi((a as Map).cast()),
          ],
          nextCursor: switch ((d as Map)['next_cursor']) {
            final String next when next.isNotEmpty => next,
            _ => null,
          },
        ),
      )
      .catchError(
        (Object _) => const MarketPage<SellerAsset>([]),
        test: (e) => e is ApiException && e.status == 403,
      );

  @override
  Future<ProjectLimit> assetLimit() =>
      _api.get('/me/assets/limit', decode: ProjectLimit.fromApi);

  @override
  Future<SellerAsset> setPrice(SellerAsset asset, int vnd) => _api.patch(
    '/assets/${Uri.encodeComponent(asset.id)}',
    body: {'price_vnd': vnd},
    headers: {'If-Match': asset.etag},
    decode: _one,
  );

  @override
  Future<SellerAsset> setDetails(
    SellerAsset asset, {
    String? title,
    String? description,
  }) => _api.patch(
    '/assets/${Uri.encodeComponent(asset.id)}',
    body: {'title': ?title, 'description': ?description},
    headers: {'If-Match': asset.etag},
    decode: _one,
  );

  @override
  Future<SellerAsset> setLicenses(
    SellerAsset asset,
    List<SellerLicense> licenses,
  ) => _api.patch(
    '/assets/${Uri.encodeComponent(asset.id)}',
    body: {
      'licenses': [for (final l in licenses) l.toApi()],
      'rights_warranty': true,
    },
    headers: {'If-Match': asset.etag},
    decode: _one,
  );

  @override
  Future<SellerAsset> setListed(String id, bool listed) => _api.post(
    '/assets/${Uri.encodeComponent(id)}/${listed ? 'list' : 'unlist'}',
    decode: _one,
  );

  @override
  Future<Ownership> ownership(String assetId) => _api.get(
    '/assets/${Uri.encodeComponent(assetId)}/ownership',
    decode: (d) {
      final m = (d! as Map).cast<String, Object?>();
      return (
        registered: m['registered'] == true,
        chainId: (m['chain_id'] as num?)?.toInt() ?? 0,
        contract: _s(m['contract']),
        onchainAssetId: _s(m['onchain_asset_id']),
        contentHash: _s(m['content_hash']),
        ownerWallet: _s(m['owner_wallet']),
        txHash: _s(m['tx_hash']),
        registeredAt: DateTime.tryParse(_s(m['registered_at'])),
        explorerTxUrl: _s(m['explorer_tx_url']),
      );
    },
  );
}

class PreviewSellerRepository implements SellerRepository {
  final _assets = <String, SellerAsset>{
    for (final a in [
      SellerAsset(
        id: 'a1',
        title: 'Dashboard Admin React',
        status: 'REGISTERED',
        saleStatus: 'LISTED',
        priceVnd: 890000,
        updatedAt: DateTime(2026, 11, 1),
      ),
      SellerAsset(
        id: 'a2',
        title: 'Bộ icon Fintech', // vi-only: preview demo data
        status: 'DETECTING',
        saleStatus: 'DRAFT',
        updatedAt: DateTime(2026, 11, 10),
      ),
    ])
      a.id: a,
  };

  SellerAsset _get(String id) =>
      _assets[id] ?? (throw ApiException.of(404, 'NOT_FOUND'));

  SellerAsset _with(
    SellerAsset a, {
    int? price,
    String? sale,
    List<SellerLicense>? licenses,
    String? title,
    String? description,
  }) => _assets[a.id] = SellerAsset(
    id: a.id,
    title: title ?? a.title,
    description: description ?? a.description,
    status: a.status,
    saleStatus: sale ?? a.saleStatus,
    priceVnd: price ?? a.priceVnd,
    updatedAt: DateTime.now(),
    licenses: licenses ?? a.licenses,
  );

  @override
  Future<MarketPage<SellerAsset>> mine({String? cursor}) async =>
      MarketPage(_assets.values.toList());

  @override
  Future<ProjectLimit> assetLimit() async => ProjectLimit(
    active: _assets.values.where((a) => a.listed).length,
    limit: 7,
  );

  @override
  Future<SellerAsset> setPrice(SellerAsset asset, int vnd) async =>
      _with(_get(asset.id), price: vnd);

  @override
  Future<SellerAsset> setDetails(
    SellerAsset asset, {
    String? title,
    String? description,
  }) async => _with(_get(asset.id), title: title, description: description);

  @override
  Future<SellerAsset> setLicenses(
    SellerAsset asset,
    List<SellerLicense> licenses,
  ) async => _with(_get(asset.id), licenses: licenses);

  @override
  Future<SellerAsset> setListed(String id, bool listed) async {
    final a = _get(id);
    if (listed && !a.registered) {
      throw ApiException.of(409, 'ASSET_NOT_REGISTERED');
    }
    return _with(a, sale: listed ? 'LISTED' : 'PAUSED');
  }

  @override
  Future<Ownership> ownership(String assetId) async => (
    registered: true,
    chainId: 43113,
    contract: '0x73a3000000000000000000000000000000f8b5',
    onchainAssetId: '0xabc',
    contentHash: '0x9f2c4e7a1b3d5f6e8a0c2e4f6a8b0d2f',
    ownerWallet: '0x51e0000000000000000000000000000000a1c9',
    txHash: '0x7d1e000000000000000000000000000000004b2a',
    registeredAt: DateTime(2026, 11, 1, 9, 30),
    explorerTxUrl: '',
  );
}
