import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/core/utils/formatters.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/market_repository.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/marketplace_preview.dart';
import 'package:freelance_digital_mobile/features/project/presentation/project_detail_screen.dart';

import 'support/api_fakes.dart';

Map<String, Object?> _raw(String id, {bool demo = false, List? licenses}) => {
  'id': id,
  'title': 'Asset $id',
  'asset_type': 'SOURCE_CODE',
  'price_vnd': 900000,
  'seller_id': '',
  'demo': ?(demo ? true : null),
  'licenses': ?licenses,
};

void main() {
  test('demoAsset_isHiddenFromMobileListing', () async {
    final (api, _) = client(
      (r) => json(
        200,
        ok(
          r.path == '/assets'
              ? {
                  'items': [_raw('real'), _raw('demo', demo: true)],
                }
              : <String, Object?>{},
        ),
      ),
      FakeTokens('t'),
    );
    final found = await ApiMarketRepository(api).search(const MarketFilter());
    expect(found.map((a) => a.id), ['real']);
  });

  test('demoAsset_detail_isNotFound', () async {
    final (api, _) = client(
      (_) => json(200, ok(_raw('demo', demo: true))),
      FakeTokens('t'),
    );
    await expectLater(
      ApiMarketRepository(api).asset('demo'),
      throwsA(isA<ApiException>().having((e) => e.status, 'status', 404)),
    );
  });

  test('multipleLicenses_showsFromPrice', () {
    final many = marketAssetFromApi(
      _raw(
        'a',
        licenses: [
          {'tier': 'commercial', 'price_vnd': 3000000},
          {'tier': 'personal', 'price_vnd': 1490000},
        ],
      ),
      origin: 'https://x.test',
    );
    expect(many.priceLabel, 'Từ ${formatVnd(1490000)}');

    final one = marketAssetFromApi(
      _raw(
        'b',
        licenses: [
          {'tier': 'personal', 'price_vnd': 500000},
        ],
      ),
      origin: 'https://x.test',
    );
    expect(one.priceLabel, formatVnd(500000));

    final legacy = marketAssetFromApi(_raw('c'), origin: 'https://x.test');
    expect(legacy.priceLabel, formatVnd(900000));
  });

  testWidgets('realAsset_trustInfo_hasNoSampleWording', (tester) async {
    final asset = MarketplacePreview.assets.firstWhere(
      (a) => a.onchain && a.id != 'a1',
    );
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light(),
        home: ProjectDetailScreen(asset: asset),
      ),
    );
    await tester.pumpAndSettle();
    final row = find.text('Đã đăng ký trên blockchain');
    await tester.ensureVisible(row);
    await tester.pumpAndSettle();
    await tester.tap(row);
    await tester.pumpAndSettle();
    expect(find.textContaining('dữ liệu xem trước'), findsNothing);
    expect(find.textContaining('dữ liệu mẫu'), findsNothing);
  });
}
