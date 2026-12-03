import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/asset_preview_repository.dart';
import 'package:freelance_digital_mobile/features/marketplace/presentation/widgets/asset_preview_pages.dart';
import 'package:freelance_digital_mobile/features/marketplace/providers/asset_preview_providers.dart';

import 'support/api_fakes.dart';

Map<String, Object?> _view(
  String id,
  String strategy, {
  int pages = 2,
  bool published = true,
  String? status,
}) => {
  'id': id,
  'strategy': strategy,
  'labels': 'names',
  'watermark': true,
  'published_at': published ? '2026-12-04T10:00:00Z' : null,
  'status': ?status,
  'pages': [
    for (var n = 1; n <= pages; n++) {'n': n, 'w': 1600, 'h': 900},
  ],
};

class _FakePreviews implements AssetPreviewRepository {
  _FakePreviews(this.list);
  final List<PublishedPreview> list;
  int sessions = 0;

  @override
  Future<List<PublishedPreview>> published(String assetId) async => list;

  @override
  Future<String> session(String assetId, String previewId) async {
    sessions++;
    return 'k$sessions';
  }

  @override
  String pageUrl(String assetId, String previewId, int n, String key) =>
      'https://x.app/p/$previewId/$n?s=$key';
}

PublishedPreview _p(String id, PreviewKind kind, int pages) => PublishedPreview(
  id: id,
  kind: kind,
  pages: [for (var n = 1; n <= pages; n++) (n: n, w: 1600, h: 900)],
);

Widget _host(AssetPreviewRepository repo) => ProviderScope(
  overrides: [assetPreviewRepositoryProvider.overrideWithValue(repo)],
  child: const MaterialApp(
    home: Scaffold(
      body: SingleChildScrollView(child: AssetPreviewPages(assetId: 'a1')),
    ),
  ),
);

void main() {
  group('ApiAssetPreviewRepository', () {
    test(
      'keeps only published page previews (images, pdf, office), images first',
      () async {
        final (api, _) = client(
          (_) => json(
            200,
            ok({
              'previews': [
                _view('doc', 'office'),
                _view('flow', 'workflow', pages: 0),
                _view('draft', 'pdf', published: false),
                _view('failed', 'pdf', status: 'FAILED'),
                _view('empty', 'images', pages: 0),
                _view('pdf', 'pdf', pages: 3),
                _view('img', 'images'),
              ],
            }),
          ),
          FakeTokens('t'),
        );
        final got = await ApiAssetPreviewRepository(api).published('a1');
        expect(got.map((p) => p.id), ['img', 'pdf', 'doc']);
        expect(got[1].kind, PreviewKind.pdf);
        expect(got[1].pages.length, 3);
        expect(got[2].kind, PreviewKind.office);
      },
    );

    test('previews switched off (404) is no preview, not an error', () async {
      final (api, _) = client(
        (_) => json(404, failure('NOT_FOUND')),
        FakeTokens('t'),
      );
      expect(await ApiAssetPreviewRepository(api).published('a1'), isEmpty);
    });

    test('a session posts the preview id and pages carry the key', () async {
      final (api, adapter) = client(
        (_) => json(
          201,
          ok({'token': 'key 1', 'expires_at': '2026-12-04T10:15:00Z'}),
        ),
        FakeTokens('t'),
      );
      final repo = ApiAssetPreviewRepository(api);
      expect(await repo.session('a1', 'p1'), 'key 1');
      expect(adapter.requests.single.path, '/assets/a1/preview-sessions');
      expect(adapter.requests.single.data, {'preview_id': 'p1'});
      expect(
        repo.pageUrl('a1', 'p1', 2, 'key 1'),
        'https://x.app/api/v1/assets/a1/previews/p1/pages/2/lg?s=key%201',
      );
    });
  });

  group('AssetPreviewPages', () {
    testWidgets('nothing at all when no preview is published', (tester) async {
      await tester.pumpWidget(_host(_FakePreviews(const [])));
      await tester.pumpAndSettle();
      expect(find.textContaining('đóng dấu'), findsNothing);
      expect(find.byType(PageView), findsNothing);
    });

    testWidgets('each published document is named, paged and carries its notes', (
      tester,
    ) async {
      final repo = _FakePreviews([
        _p('pdf', PreviewKind.pdf, 2),
        _p('doc', PreviewKind.office, 3),
      ]);
      await tester.pumpWidget(_host(repo));
      await tester.pumpAndSettle();
      expect(find.text('Tài liệu PDF'), findsOneWidget);
      expect(find.text('Tài liệu văn phòng (đã chuyển đổi)'), findsOneWidget);
      expect(find.text('1 / 2'), findsOneWidget);
      expect(find.text('1 / 3'), findsOneWidget);
      expect(
        find.text(
          'Prova đã chuyển tài liệu này sang PDF để xem trước. Font và bố cục có thể khác bản gốc.',
        ),
        findsOneWidget,
      );
      expect(
        find.text(
          'Bản xem trước có đóng dấu. Dấu chìm và giới hạn tải không ngăn được chụp hoặc quay màn hình.',
        ),
        findsOneWidget,
      );
      expect(repo.sessions, 2); // one 15-minute key per preview

      await tester.drag(find.byType(PageView).first, const Offset(-600, 0));
      await tester.pumpAndSettle();
      expect(find.text('2 / 2'), findsOneWidget);
    });

    testWidgets('a refused page offers to keep viewing with a new key', (
      tester,
    ) async {
      final repo = _FakePreviews([_p('img', PreviewKind.images, 1)]);
      await tester.pumpWidget(_host(repo));
      await tester.pumpAndSettle(); // the fake URL fails to load in tests
      expect(find.text('Xem tiếp'), findsOneWidget);
      await tester.tap(find.text('Xem tiếp'));
      await tester.pumpAndSettle();
      expect(repo.sessions, 2);
    });
  });
}
