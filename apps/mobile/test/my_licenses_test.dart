import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/orders/data/licenses_repository.dart';

import 'support/api_fakes.dart';

Map<String, Object?> _raw({String? revoked}) => {
  'code': 'PRV-1',
  'order_id': 'o1',
  'asset_id': 'a1',
  'asset_title': 'Template',
  'asset_version': 2,
  'buyer_id': 'b1',
  'seller_id': 's1',
  'tier': 'commercial',
  'exclusive': false,
  'project_name': 'Shop X',
  'attribution_required': true,
  'terms_version': '2026-11',
  'issued_at': '2026-11-02T00:00:00Z',
  'revoked_at': revoked,
};

class _Repo implements LicensesRepository {
  _Repo(this.items);
  final List<IssuedLicense> items;

  @override
  Future<List<IssuedLicense>> mine() async => items;

  @override
  Future<IssuedLicense> verify(String code) async {
    if (code != 'PRV-1') throw ApiException.of(404, 'NOT_FOUND');
    return IssuedLicense.fromApi({
      'code': 'PRV-1',
      'status': 'ACTIVE',
      'asset_title': 'Template',
      'asset_version': 2,
      'tier': 'commercial',
      'issued_at': '2026-11-02T00:00:00Z',
    });
  }
}

Future<GoRouter> _pump(
  WidgetTester tester,
  String path,
  List<IssuedLicense> items, {
  Size size = const Size(393, 852),
  double text = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final router = createAppRouter(initialLocation: path);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [licensesRepositoryProvider.overrideWithValue(_Repo(items))],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return router;
}

void main() {
  test('reads_my_buyer_licenses', () async {
    final (api, adapter) = client(
      (_) => json(
        200,
        ok({
          'items': [_raw()],
        }),
      ),
      FakeTokens('t'),
    );
    final mine = await ApiLicensesRepository(api).mine();
    expect(adapter.requests.single.path, '/me/licenses');
    expect(adapter.requests.single.queryParameters, {'role': 'buyer'});
    final l = mine.single;
    expect(l.code, 'PRV-1');
    expect(l.tier, 'commercial');
    expect(l.projectName, 'Shop X');
    expect(l.active, isTrue);
    expect(
      IssuedLicense.fromApi(_raw(revoked: '2026-11-05T00:00:00Z')).active,
      isFalse,
    );
  });

  test('lookup_404_is_an_api_error', () async {
    final (api, adapter) = client(
      (_) => json(404, failure('NOT_FOUND')),
      FakeTokens('t'),
    );
    await expectLater(
      ApiLicensesRepository(api).verify('NOPE'),
      throwsA(isA<ApiException>().having((e) => e.status, 'status', 404)),
    );
    expect(adapter.requests.single.path, '/licenses/NOPE');
  });

  testWidgets('list_is_empty_with_a_hint', (tester) async {
    await _pump(tester, RouteNames.licenses, const []);
    expect(
      find.text('Giấy phép sẽ xuất hiện ở đây sau khi đơn được thanh toán.'),
      findsOneWidget,
    );
  });

  testWidgets('detail_shows_the_code_and_copies_it', (tester) async {
    String? copied;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      SystemChannels.platform,
      (call) async {
        if (call.method == 'Clipboard.setData') {
          copied = (call.arguments as Map)['text'] as String;
        }
        return null;
      },
    );
    addTearDown(
      () => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        null,
      ),
    );
    final router = await _pump(tester, RouteNames.licenses, [
      IssuedLicense.fromApi(_raw()),
    ]);
    expect(find.textContaining('Thương mại'), findsOneWidget);
    await tester.tap(find.text('Template'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.licenseDetailPath('PRV-1'));
    expect(find.text('PRV-1'), findsOneWidget);
    expect(find.text('Shop X'), findsOneWidget);
    expect(find.text('Còn hiệu lực'), findsOneWidget);
    expect(find.textContaining('hiện công khai'), findsOneWidget);
    await tester.tap(find.byTooltip('Sao chép mã'));
    await tester.pump();
    expect(copied, 'PRV-1');
  });

  testWidgets('revoked_license_says_so', (tester) async {
    await _pump(tester, RouteNames.licenseDetailPath('PRV-1'), [
      IssuedLicense.fromApi(_raw(revoked: '2026-11-05T00:00:00Z')),
    ]);
    expect(find.textContaining('Đã thu hồi'), findsOneWidget);
  });

  testWidgets('lookup_shows_result_without_buyer_data', (tester) async {
    await _pump(tester, RouteNames.licenseVerify, const []);
    await tester.enterText(find.byKey(const Key('license-code')), 'NOPE');
    await tester.tap(find.byTooltip('Tra cứu'));
    await tester.pumpAndSettle();
    expect(find.text('Không tìm thấy giấy phép với mã này.'), findsOneWidget);

    await tester.enterText(find.byKey(const Key('license-code')), 'PRV-1');
    await tester.tap(find.byTooltip('Tra cứu'));
    await tester.pumpAndSettle();
    expect(find.text('Giấy phép hợp lệ'), findsOneWidget);
    expect(find.textContaining('Người mua'), findsNothing);
    expect(find.textContaining('người mua được bảo mật'), findsOneWidget);
  });

  for (final (size, text) in [
    (const Size(320, 640), 1.0),
    (const Size(320, 640), 1.3),
    (const Size(393, 852), 1.3),
  ]) {
    testWidgets('detail_fits_${size.width}_$text', (tester) async {
      await _pump(
        tester,
        RouteNames.licenseDetailPath('PRV-1'),
        [IssuedLicense.fromApi(_raw())],
        size: size,
        text: text,
      );
      expect(tester.takeException(), isNull);
    });
  }
}
