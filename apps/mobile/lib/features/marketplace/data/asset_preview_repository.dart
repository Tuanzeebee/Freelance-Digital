import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';

/// Page previews buyers can see on mobile (PE-1 Part C/D, PE-2): watermarked
/// pages of bundled images, of a PDF, or of an Office document converted to
/// PDF. Workflow diagrams and interactive previews stay on web (D-23 Q8).
enum PreviewKind { images, pdf, office }

typedef PreviewPageSize = ({int n, int w, int h});

class PublishedPreview {
  const PublishedPreview({
    required this.id,
    required this.kind,
    required this.pages,
  });
  final String id;
  final PreviewKind kind;
  final List<PreviewPageSize> pages;
}

abstract interface class AssetPreviewRepository {
  /// Published, ready page previews, images first, then PDF, then Office.
  Future<List<PublishedPreview>> published(String assetId);

  /// A 15-minute key for the pages of one preview.
  Future<String> session(String assetId, String previewId);

  /// The large page [n] of a preview, readable with [key].
  String pageUrl(String assetId, String previewId, int n, String key);
}

Map<String, Object?> _map(Object? v) =>
    v is Map ? v.cast<String, Object?>() : const {};
String _s(Object? v) => v is String ? v : '';
int _i(Object? v) => v is num ? v.toInt() : 0;

class ApiAssetPreviewRepository implements AssetPreviewRepository {
  ApiAssetPreviewRepository(this._api);
  final ApiClient _api;

  @override
  Future<List<PublishedPreview>> published(String assetId) async {
    final List<Map<String, Object?>> raw;
    try {
      raw = await _api.get(
        '/assets/${Uri.encodeComponent(assetId)}/previews',
        decode: (d) => [
          for (final p in _map(d)['previews'] as List? ?? const []) _map(p),
        ],
      );
    } on ApiException catch (e) {
      if (e.status == 404) return const []; // previews are switched off
      rethrow;
    }
    final out = <PublishedPreview>[];
    for (final kind in PreviewKind.values) {
      for (final p in raw) {
        final status = _s(p['status']);
        if (p['strategy'] != kind.name ||
            _s(p['published_at']).isEmpty ||
            p['published'] == false ||
            (status.isNotEmpty && status != 'READY')) {
          continue;
        }
        final pages = [
          for (final g in p['pages'] as List? ?? const [])
            (n: _i(_map(g)['n']), w: _i(_map(g)['w']), h: _i(_map(g)['h'])),
        ];
        if (pages.isEmpty) continue;
        out.add(PublishedPreview(id: _s(p['id']), kind: kind, pages: pages));
        break; // one preview of each kind
      }
    }
    return out;
  }

  @override
  Future<String> session(String assetId, String previewId) => _api.post(
    '/assets/${Uri.encodeComponent(assetId)}/preview-sessions',
    body: {'preview_id': previewId},
    decode: (d) => _s(_map(d)['token']),
  );

  @override
  String pageUrl(String assetId, String previewId, int n, String key) =>
      '${_api.origin}/api/v1/assets/${Uri.encodeComponent(assetId)}'
      '/previews/${Uri.encodeComponent(previewId)}/pages/$n/lg'
      '?s=${Uri.encodeQueryComponent(key).replaceAll('+', '%20')}';
}

/// The demo app (no backend): sample listings have no previews.
class NoAssetPreviews implements AssetPreviewRepository {
  @override
  Future<List<PublishedPreview>> published(String assetId) async => const [];

  @override
  Future<String> session(String assetId, String previewId) =>
      Future.error(ApiException.of(404, 'NOT_FOUND'));

  @override
  String pageUrl(String assetId, String previewId, int n, String key) => '';
}
