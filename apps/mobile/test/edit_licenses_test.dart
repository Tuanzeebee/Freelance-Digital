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

const _personal = {
  'tier': 'personal',
  'price_vnd': 500000,
  'price_avax_wei': '1000',
  'attribution_required': false,
};
const _commercial = {
  'tier': 'commercial',
  'price_vnd': 900000,
  'price_avax_wei': '2000',
  'attribution_required': true,
};
const _extended = {
  'tier': 'extended',
  'price_vnd': 3000000,
  'price_avax_wei': '3000',
  'slots': 3,
  'attribution_required': false,
};
const _exclusive = {
  'tier': 'extended',
  'price_vnd': 9000000,
  'price_avax_wei': '4000',
  'slots': 1,
  'attribution_required': false,
  'prior_licenses': 'some',
  'prior_licenses_note': 'Đã cấp cho khách A',
};

SellerAsset _asset(List<Map<String, Object?>> licenses) => SellerAsset.fromApi({
  'id': 'a1',
  'title': 'Bộ giao diện',
  'status': 'REGISTERED',
  'sale_status': 'LISTED',
  'updated_at': '2026-11-13T10:00:00.123456Z',
  'licenses': licenses,
});

class _Seller extends PreviewSellerRepository {
  _Seller(this.asset);
  SellerAsset asset;
  List<SellerLicense>? saved;
  Object? failure;

  @override
  Future<MarketPage<SellerAsset>> mine({String? cursor}) async =>
      MarketPage([asset]);

  @override
  Future<SellerAsset> setLicenses(
    SellerAsset a,
    List<SellerLicense> licenses,
  ) async {
    if (failure case final f?) throw f;
    saved = licenses;
    return a;
  }
}

Future<_Seller> _open(
  WidgetTester tester,
  List<Map<String, Object?>> licenses, {
  Size size = const Size(393, 852),
  double text = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final repo = _Seller(_asset(licenses));
  final router = createAppRouter(initialLocation: RouteNames.myAssets);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [sellerRepositoryProvider.overrideWithValue(repo)],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  await tester.tap(find.text('Sửa giá theo gói'));
  await tester.pumpAndSettle();
  return repo;
}

Future<void> _tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

Finder _switch(String tier) => find.byKey(Key('license-switch-$tier'));
Finder _row(String tier) => find.byKey(Key('license-row-$tier'));
final _warranty = find.byKey(const Key('license-warranty'));

Future<void> _price(WidgetTester tester, String tier, String vnd) async {
  await _tap(tester, _row(tier));
  await tester.enterText(find.byKey(const Key('license-price')), vnd);
  await _tap(tester, find.text('Áp dụng giá'));
}

FilledButton _saveButton(WidgetTester tester) => tester.widget<FilledButton>(
  find.widgetWithText(FilledButton, 'Lưu thay đổi'),
);

Future<void> _save(WidgetTester tester) async {
  await _tap(tester, _warranty);
  await _tap(tester, find.text('Lưu thay đổi'));
}

void main() {
  test('the PATCH keeps every field of every license', () async {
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
    final asset = _asset([_personal, _commercial, _exclusive]);
    await ApiSellerRepository(api).setLicenses(asset, [
      asset.licenses[0].withPrice(650000),
      asset.licenses[1],
      asset.licenses[2],
    ]);
    final patch = adapter.requests.single;
    expect(patch.method, 'PATCH');
    expect(patch.path, '/assets/a1');
    expect(patch.headers['If-Match'], asset.etag);
    expect(patch.data, {
      'rights_warranty': true,
      'licenses': [
        {..._personal, 'price_vnd': 650000},
        _commercial,
        _exclusive,
      ],
    });
  });

  testWidgets('a new price saves with everything else unchanged', (
    tester,
  ) async {
    final repo = await _open(tester, [_personal, _commercial, _extended]);
    await _price(tester, 'commercial', '1200000');
    await _save(tester);
    final saved = repo.saved!;
    expect(saved.map((l) => l.priceVnd), [500000, 1200000, 3000000]);
    expect(saved[1].attributionRequired, isTrue);
    expect(saved[1].priceAvaxWei, '2000');
    expect(saved[2].slots, 3, reason: 'slots do not change on mobile');
    expect(find.text('Đã cập nhật các gói.'), findsOneWidget);
  });

  testWidgets('a tier can be turned off', (tester) async {
    final repo = await _open(tester, [_personal, _commercial]);
    await _tap(tester, _switch('commercial'));
    expect(find.text('Đang tắt'), findsNWidgets(2));
    await _save(tester);
    expect(repo.saved!.map((l) => l.tier), ['personal']);
  });

  testWidgets('turning on a new tier asks for its price first', (tester) async {
    final repo = await _open(tester, [_personal]);
    await _tap(tester, _switch('commercial'));
    await tester.enterText(find.byKey(const Key('license-price')), '700000');
    await _tap(tester, find.text('Áp dụng giá'));
    await _save(tester);
    expect(repo.saved!.map((l) => (l.tier, l.priceVnd)), [
      ('personal', 500000),
      ('commercial', 700000),
    ]);
  });

  testWidgets('the last tier cannot be turned off', (tester) async {
    await _open(tester, [_personal]);
    expect(tester.widget<Switch>(_switch('personal')).onChanged, isNull);
    expect(find.text('Cần giữ ít nhất một gói đang bật.'), findsOneWidget);
  });

  testWidgets('the exclusive license is read only and has no link', (
    tester,
  ) async {
    final repo = await _open(tester, [_personal, _exclusive]);
    expect(_switch('extended'), findsNothing);
    expect(_row('extended'), findsNothing);
    expect(find.text('Quản lý trên web'), findsNWidgets(1));
    expect(
      find.ancestor(
        of: find.text('Quản lý trên web'),
        matching: find.byType(InkWell),
      ),
      findsNothing,
    );
    await _price(tester, 'personal', '600000');
    await _save(tester);
    final exclusive = repo.saved!.last;
    expect((exclusive.slots, exclusive.priceVnd), (1, 9000000));
    expect(exclusive.priorLicenses, 'some');
    expect(exclusive.priorLicensesNote, 'Đã cấp cho khách A');
  });

  testWidgets('Extended cannot be added here, slots live on the web', (
    tester,
  ) async {
    await _open(tester, [_personal]);
    expect(_switch('extended'), findsNothing);
    expect(find.text('Quản lý trên web'), findsOneWidget);
  });

  testWidgets('no control changes slots', (tester) async {
    await _open(tester, [_personal, _extended]);
    expect(find.text('3.000.000đ, 3 suất'), findsOneWidget);
    await _tap(tester, _row('extended'));
    expect(find.byKey(const Key('license-price')), findsOneWidget);
    expect(find.byIcon(Icons.add_rounded), findsNothing);
    expect(find.byIcon(Icons.remove_rounded), findsNothing);
  });

  testWidgets('saving needs a change and the rights confirmation', (
    tester,
  ) async {
    await _open(tester, [_personal, _commercial]);
    expect(_saveButton(tester).onPressed, isNull);
    await _tap(tester, _warranty);
    expect(_saveButton(tester).onPressed, isNull, reason: 'nothing changed');
    await _tap(tester, _warranty);
    await _price(tester, 'personal', '510000');
    expect(_saveButton(tester).onPressed, isNull, reason: 'not confirmed');
    await _tap(tester, _warranty);
    expect(_saveButton(tester).onPressed, isNotNull);
  });

  testWidgets('an invalid price stays in the sheet', (tester) async {
    await _open(tester, [_personal]);
    await _tap(tester, _row('personal'));
    await tester.enterText(find.byKey(const Key('license-price')), '0');
    await _tap(tester, find.text('Áp dụng giá'));
    expect(find.text('Nhập giá từ 1đ đến 1.000 tỷ đồng.'), findsOneWidget);
  });

  testWidgets('a stale asset offers a reload and keeps nothing old', (
    tester,
  ) async {
    final repo = await _open(tester, [_personal, _commercial]);
    repo.failure = ApiException.of(412, 'PRECONDITION_FAILED');
    await _price(tester, 'personal', '510000');
    await _save(tester);
    expect(
      find.text('Tài sản vừa thay đổi. Tải lại để xem bản mới nhất.'),
      findsOneWidget,
    );
    repo
      ..failure = null
      ..asset = SellerAsset.fromApi({
        'id': 'a1',
        'title': 'Bộ giao diện',
        'status': 'REGISTERED',
        'sale_status': 'LISTED',
        'updated_at': '2026-11-14T10:00:00Z',
        'licenses': [
          {..._personal, 'price_vnd': 520000},
          _commercial,
        ],
      });
    await _tap(tester, find.text('Tải lại'));
    expect(find.text('520.000đ'), findsOneWidget);
    expect(find.text('510.000đ'), findsNothing);
  });

  testWidgets('a sold exclusive license explains why nothing can change', (
    tester,
  ) async {
    final repo = await _open(tester, [_personal, _exclusive]);
    repo.failure = ApiException.of(409, 'EXCLUSIVE_SOLD');
    await _price(tester, 'personal', '510000');
    await _save(tester);
    expect(
      find.textContaining('độc quyền của tài sản này đã bán'),
      findsOneWidget,
    );
  });

  testWidgets('a refused license is marked on its row', (tester) async {
    final repo = await _open(tester, [_personal, _commercial]);
    repo.failure = ApiException.fromResponse(400, {
      'error': {
        'code': 'VALIDATION_ERROR',
        'details': {'field': 'licenses[1].price_vnd'},
      },
    });
    await _price(tester, 'commercial', '910000');
    await _save(tester);
    expect(find.text('Giá này chưa hợp lệ.'), findsOneWidget);
  });

  for (final size in const [Size(393, 852), Size(320, 640)]) {
    for (final text in const [1.0, 1.3]) {
      testWidgets('fits ${size.width}x${size.height} at $text', (tester) async {
        await _open(tester, [_personal, _exclusive], size: size, text: text);
        expect(tester.takeException(), isNull);
        await _tap(tester, _row('personal'));
        expect(tester.takeException(), isNull);
      });
    }
  }
}
