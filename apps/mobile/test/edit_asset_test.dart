import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/market_repository.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/seller_repository.dart';
import 'package:freelance_digital_mobile/features/marketplace/providers/seller_providers.dart';

import 'support/api_fakes.dart';

final _asset = SellerAsset.fromApi({
  'id': 'a1',
  'title': 'Bộ giao diện',
  'description': 'Mô tả cũ',
  'status': 'REGISTERED',
  'sale_status': 'LISTED',
  'price_vnd': 500000,
  'updated_at': '2026-11-13T10:00:00.123456Z',
});

class _Seller extends PreviewSellerRepository {
  (String?, String?)? saved;
  Object? failure;

  @override
  Future<MarketPage<SellerAsset>> mine({String? cursor}) async =>
      MarketPage([_asset]);

  @override
  Future<SellerAsset> setDetails(
    SellerAsset asset, {
    String? title,
    String? description,
  }) async {
    if (failure case final f?) throw f;
    saved = (title, description);
    return asset;
  }
}

final _title = find.byKey(const Key('asset-title'));
final _description = find.byKey(const Key('asset-description'));
final _save = find.text('Lưu thông tin');

Future<_Seller> _open(
  WidgetTester tester, {
  Size size = const Size(393, 852),
  double text = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final repo = _Seller();
  final router = createAppRouter(initialLocation: RouteNames.myAssets);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [sellerRepositoryProvider.overrideWithValue(repo)],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  await tester.tap(find.text('Sửa thông tin'));
  await tester.pumpAndSettle();
  return repo;
}

Future<void> _type(WidgetTester tester, Finder field, String text) async {
  await tester.enterText(field, text);
  await tester.pumpAndSettle();
}

Future<void> _submit(WidgetTester tester) async {
  await tester.tap(_save);
  await tester.pumpAndSettle();
}

void main() {
  test('only what changed is sent, with If-Match', () async {
    final (api, adapter) = client(
      (_) => json(
        200,
        ok({
          'id': 'a1',
          'status': 'REGISTERED',
          'updated_at': '2026-11-13T10:00:01Z',
        }),
      ),
      FakeTokens('t'),
    );
    await ApiSellerRepository(api).setDetails(_asset, title: 'Tên mới hơn');
    final patch = adapter.requests.single;
    expect((patch.method, patch.path), ('PATCH', '/assets/a1'));
    expect(patch.headers['If-Match'], _asset.etag);
    expect(patch.data, {'title': 'Tên mới hơn'});
  });

  testWidgets('title and description are saved', (tester) async {
    final repo = await _open(tester);
    expect(find.text('Mô tả cũ'), findsOneWidget);
    await _type(tester, _title, '  Bộ giao diện mới ');
    await _type(tester, _description, 'Mô tả mới');
    await _submit(tester);
    expect(repo.saved, ('Bộ giao diện mới', 'Mô tả mới'));
    expect(find.text('Đã cập nhật thông tin.'), findsOneWidget);
  });

  testWidgets('nothing changed, nothing to save', (tester) async {
    await _open(tester);
    final button = tester.widget<FilledButton>(
      find.ancestor(of: _save, matching: find.byType(FilledButton)),
    );
    expect(button.onPressed, isNull);
  });

  testWidgets('a short title is refused before sending', (tester) async {
    final repo = await _open(tester);
    await _type(tester, _title, 'Abc');
    await _submit(tester);
    expect(find.text('Tiêu đề cần từ 5 đến 120 ký tự.'), findsOneWidget);
    expect(repo.saved, isNull);
  });

  for (final (field, message) in const [
    ('title', 'Tiêu đề cần từ 5 đến 120 ký tự.'),
    ('description', 'Mô tả tối đa 5000 ký tự.'),
  ]) {
    testWidgets('a server error on $field shows at that field', (tester) async {
      final repo = await _open(tester);
      repo.failure = ApiException.fromResponse(400, {
        'error': {
          'code': 'VALIDATION_ERROR',
          'details': {'field': field},
        },
      });
      await _type(tester, _description, 'Mô tả khác');
      await _submit(tester);
      final target = field == 'title' ? _title : _description;
      expect(tester.widget<TextField>(target).decoration!.errorText, message);
    });
  }

  testWidgets('a stale asset offers a reload', (tester) async {
    final repo = await _open(tester);
    repo.failure = ApiException.of(412, 'PRECONDITION_FAILED');
    await _type(tester, _description, 'Mô tả khác');
    await _submit(tester);
    expect(find.text('Tải lại'), findsOneWidget);
  });

  for (final size in const [Size(393, 852), Size(320, 640)]) {
    for (final text in const [1.0, 1.3]) {
      testWidgets('fits ${size.width}x${size.height} at $text', (tester) async {
        await _open(tester, size: size, text: text);
        expect(tester.takeException(), isNull);
      });
    }
  }
}
