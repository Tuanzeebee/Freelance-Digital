import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../jobs/data/jobs_repository.dart';
import 'marketplace_preview.dart';

/// One page of a cursor-paged list; no [nextCursor] means it was the last.
class MarketPage<T> {
  const MarketPage(this.items, {this.nextCursor});
  final List<T> items;
  final String? nextCursor;
}

/// Listed assets (asset-service), as web `lib/assets.ts`.
abstract interface class MarketRepository {
  /// Server search, or the newest listings when search is down or empty.
  Future<List<MarketAsset>> search(MarketFilter filter);

  /// [search] as a page. Only the plain listing has further pages: search
  /// answers with one page, as on web.
  Future<MarketPage<MarketAsset>> browse(MarketFilter filter, {String? cursor});
  Future<MarketAsset> asset(String id);
}

Map<String, Object?> _map(Object? v) =>
    v is Map ? v.cast<String, Object?>() : const {};
String _s(Object? v) => v is String ? v : '';
int _i(Object? v) => v is num ? v.toInt() : int.tryParse('$v') ?? 0;

String _sort(MarketSort s) => switch (s) {
  MarketSort.relevance => 'relevance',
  MarketSort.newest => 'newest',
  MarketSort.popular => 'popular',
  MarketSort.priceAsc => 'price_asc',
  MarketSort.priceDesc => 'price_desc',
};

/// A `PublicAsset` (or the owner's `Asset`) as the screens' model.
MarketAsset marketAssetFromApi(
  Map<String, Object?> j, {
  required String origin,
  String seller = '',
}) {
  final id = _s(j['id']);
  final preview = _map(j['preview']);
  final readme = _map(preview['readme']);
  final images = [
    for (final im in j['images'] as List? ?? const [])
      if (_map(im)['status'] == null || _map(im)['status'] == 'approved')
        '$origin/api/v1/assets/${Uri.encodeComponent(id)}/images/${Uri.encodeComponent(_s(_map(im)['id']))}/lg',
  ];
  return MarketAsset(
    id: id,
    title: _s(j['title']),
    kind: AssetKind.fromApi(_s(j['asset_type'])) ?? AssetKind.sourceCode,
    license:
        AssetLicense.values
            .where((l) => l.name == _s(j['license']))
            .firstOrNull ??
        AssetLicense.personal,
    priceVnd: _i(j['price_vnd']),
    tags: [for (final t in j['tags'] as List? ?? const []) '$t'],
    seller: seller,
    sellerId: _s(j['seller_id']).isNotEmpty
        ? _s(j['seller_id'])
        : _s(j['owner_id']),
    listedAt:
        DateTime.tryParse(_s(j['listed_at'])) ??
        DateTime.tryParse(_s(j['created_at'])) ??
        DateTime.fromMillisecondsSinceEpoch(0),
    description: _s(j['description']).isEmpty ? null : _s(j['description']),
    onchain: _s(j['onchain_asset_id']).isNotEmpty,
    imageUrls: images,
    fileCount: _i(j['file_count']),
    sizeBytes: _i(j['size_bytes']),
    version: _i(j['version']) == 0 ? 1 : _i(j['version']),
    detectionLevel: _s(j['detection_level']),
    files: [
      for (final f in preview['tree'] as List? ?? const [])
        (path: _s(_map(f)['path']), size: _i(_map(f)['size'])),
    ],
    readme: _s(readme['text']).isEmpty ? null : _s(readme['text']),
    languages: {
      for (final e in _map(preview['languages']).entries) e.key: _i(e.value),
    },
    licensePrices: [
      for (final l in j['licenses'] as List? ?? const [])
        _i(_map(l)['price_vnd']),
    ],
  );
}

class ApiMarketRepository implements MarketRepository {
  ApiMarketRepository(this._api);
  final ApiClient _api;

  /// Sandbox listings have only a testnet price and stay off mobile (ADR-054).
  Future<List<MarketAsset>> _named(List<Map<String, Object?>> all) async {
    final raw = [
      for (final a in all)
        if (a['demo'] != true) a,
    ];
    final cards = await fetchProfileCards(_api, [
      for (final a in raw) _s(a['seller_id']),
    ]).catchError((Object _) => <String, Never>{});
    return [
      for (final a in raw)
        marketAssetFromApi(
          a,
          origin: _api.origin,
          seller: switch (cards[_s(a['seller_id'])]) {
            final c? => c.displayName ?? c.username,
            null => '',
          },
        ),
    ];
  }

  @override
  Future<List<MarketAsset>> search(MarketFilter f) async =>
      (await browse(f)).items;

  @override
  Future<MarketPage<MarketAsset>> browse(
    MarketFilter f, {
    String? cursor,
  }) async {
    final type = f.kind?.api;
    final q = f.query.trim();
    final narrowed = q.isNotEmpty || f.band != null;
    if (narrowed && cursor == null) {
      try {
        final hits = await _api.get(
          '/assets/search',
          query: {
            if (q.isNotEmpty) 'q': q,
            'asset_type': ?type,
            if (f.band case final b?) 'min_vnd': b.min,
            if (f.band?.max case final max?) 'max_vnd': max,
            'sort': _sort(f.sort),
          },
          decode: (d) => [
            for (final h in _map(d)['hits'] as List? ?? const []) _map(h),
          ],
        );
        return MarketPage(await _named(hits));
      } on ApiException catch (e) {
        // Search is optional infrastructure: browse when it is down.
        if (e.code != 'SEARCH_UNAVAILABLE' && e.status != 503) rethrow;
      }
    }
    final (items, next) = await _api.get(
      '/assets',
      query: {
        'limit': 24,
        'asset_type': ?type,
        if (f.sort != MarketSort.relevance) 'sort': _sort(f.sort),
        'cursor': ?cursor,
      },
      decode: (d) => (
        [for (final h in _map(d)['items'] as List? ?? const []) _map(h)],
        _s(_map(d)['next_cursor']),
      ),
    );
    final assets = await _named(items);
    // Browse has no text or price filter: apply what search would have.
    return narrowed
        ? MarketPage(f.apply(assets))
        : MarketPage(assets, nextCursor: next.isEmpty ? null : next);
  }

  @override
  Future<MarketAsset> asset(String id) async {
    final raw = await _api.get(
      '/assets/${Uri.encodeComponent(id)}',
      decode: _map,
    );
    return (await _named([raw])).firstOrNull ??
        (throw ApiException.of(404, 'NOT_FOUND'));
  }
}

/// The sample listings (no backend configured).
class PreviewMarketRepository implements MarketRepository {
  @override
  Future<List<MarketAsset>> search(MarketFilter filter) async =>
      filter.apply(MarketplacePreview.assets);

  @override
  Future<MarketPage<MarketAsset>> browse(
    MarketFilter filter, {
    String? cursor,
  }) async => MarketPage(await search(filter));

  @override
  Future<MarketAsset> asset(String id) async =>
      MarketplacePreview.assets.where((a) => a.id == id).firstOrNull ??
      (throw ApiException.of(404, 'NOT_FOUND'));
}
