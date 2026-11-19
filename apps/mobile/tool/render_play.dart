// Run: flutter test --no-pub tool/render_play.dart
// Renders UI-01 to UI-20 of the Play build (ADR-055) at both review sizes, into
// the git-ignored .superpowers/sdd/2026-11-18-mobile-play/ui folder.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/app_config.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/providers/core_providers.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/market_repository.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/marketplace_preview.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/seller_repository.dart';
import 'package:freelance_digital_mobile/features/marketplace/providers/market_providers.dart';
import 'package:freelance_digital_mobile/features/marketplace/providers/seller_providers.dart';

import 'preview_fonts.dart';

const _out = '../../.superpowers/sdd/2026-11-18-mobile-play/ui';

/// The sample listings, with a second page that fails (UI-17).
class _Market extends PreviewMarketRepository {
  @override
  Future<MarketPage<MarketAsset>> browse(
    MarketFilter filter, {
    String? cursor,
  }) async {
    if (cursor != null) throw StateError('offline');
    return MarketPage(MarketplacePreview.assets, nextCursor: 'next');
  }
}

/// An asset priced per tier, with an exclusive license (UI-20).
class _Seller extends PreviewSellerRepository {
  @override
  Future<MarketPage<SellerAsset>> mine({String? cursor}) async => MarketPage([
    SellerAsset.fromApi({
      'id': 'a1',
      'title': 'Dashboard Admin React',
      'status': 'REGISTERED',
      'sale_status': 'LISTED',
      'price_vnd': 890000,
      'updated_at': '2026-11-13T10:00:00Z',
      'licenses': [
        {'tier': 'personal', 'price_vnd': 890000},
        {'tier': 'commercial', 'price_vnd': 2490000},
        {
          'tier': 'extended',
          'price_vnd': 9000000,
          'slots': 1,
          'prior_licenses': 'none',
        },
      ],
    }),
  ]);
}

typedef _Step = Future<void> Function(WidgetTester tester);

Future<void> _settle(WidgetTester tester) async {
  // Progress bars never settle: a fixed run of frames is enough for a picture.
  for (var i = 0; i < 12; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

_Step _tap(Finder Function() target) => (tester) async {
  final found = target();
  if (found.evaluate().isEmpty) {
    // ignore: avoid_print
    print('MISSING TARGET: $found');
    return;
  }
  await tester.ensureVisible(found.first);
  await _settle(tester);
  await tester.tap(found.first, warnIfMissed: false);
  await _settle(tester);
};

_Step _text(String label) => _tap(() => find.text(label));
_Step _tip(String label) => _tap(() => find.byTooltip(label));
_Step get _chatMenu => _tap(() => find.byIcon(Icons.more_horiz_rounded));

Future<void> _toEnd(WidgetTester tester) async {
  for (var i = 0; i < 6; i++) {
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -1500));
    await _settle(tester);
  }
}

Future<void> _brief(WidgetTester tester) async {
  final field = find.byKey(const Key('job-description'));
  await tester.ensureVisible(field);
  await _settle(tester);
  await tester.enterText(field, 'Cần xây dựng trang bán hàng có giỏ hàng.');
  await _settle(tester);
}

final _shots = <(String, String, List<_Step>)>[
  ('ui01-asset', RouteNames.projectDetailPath('a1'), const []),
  ('ui01-menu', RouteNames.projectDetailPath('a1'), [_tip('Tuỳ chọn khác')]),
  ('ui02-earnings', RouteNames.wallet, const []),
  ('ui02-settings', RouteNames.settings, const []),
  ('ui03-order', RouteNames.orderDetailPath('o1'), const []),
  (
    'ui04-confirm',
    RouteNames.orderDetailPath('o1'),
    [_text('Xác nhận hoàn tất')],
  ),
  ('ui05-problem', RouteNames.orderDetailPath('o1'), [_text('Báo vấn đề')]),
  ('ui06-after-purchase', RouteNames.orderDetailPath('o2'), const []),
  ('ui07-cases', RouteNames.cases, const []),
  ('ui08-violation', RouteNames.reportAssetPath('a1'), const []),
  ('ui09-licenses', RouteNames.licenses, const []),
  (
    'ui10-report',
    RouteNames.chatThreadPath('devstudio'),
    [_chatMenu, _text('Báo cáo')],
  ),
  ('ui10-blocked', RouteNames.settingsBlocked, const []),
  ('ui11-terms', RouteNames.termsAccept, const []),
  ('ui12-delete', RouteNames.settingsDelete, const []),
  ('ui13-kyc', RouteNames.profileKyc, [_text('Mặt sau')]),
  ('ui14-profile', RouteNames.profile, const []),
  ('ui15-skills', RouteNames.profileSkills, const []),
  ('ui16-limits', RouteNames.myAssets, const []),
  ('ui17-load-more', RouteNames.marketplace, [_toEnd]),
  ('ui18-billing', RouteNames.billing, const []),
  (
    'ui19-confirm',
    RouteNames.jobCreate,
    [_brief, _text('Tối ưu bằng AI, 5 Credit')],
  ),
  ('ui20-licenses', RouteNames.editLicensesPath('a1'), const []),
  (
    'ui20-price',
    RouteNames.editLicensesPath('a1'),
    [_tap(() => find.byKey(const Key('license-row-commercial')))],
  ),
];

void main() {
  testWidgets('Render the Play screens', (tester) async {
    await loadAppFonts(tester);
    await tester.runAsync(() async {
      final icons = FontLoader('MaterialIcons')
        ..addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'));
      await icons.load();
      final lucide = FontLoader('LucideHome')
        ..addFont(rootBundle.load('assets/fonts/LucideHome.ttf'));
      await lucide.load();
    });
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    for (final size in const [Size(393, 852), Size(320, 640)]) {
      tester.view.physicalSize = size;
      for (final (name, location, steps) in _shots) {
        final key = GlobalKey();
        final router = createAppRouter(
          initialLocation: location,
          storeBuild: true,
        );
        await tester.pumpWidget(
          RepaintBoundary(
            key: key,
            child: ProviderScope(
              key: ValueKey('$name$size'),
              overrides: [
                appConfigProvider.overrideWithValue(
                  const AppConfig(
                    apiOrigin: '',
                    privyAppId: '',
                    privyClientId: '',
                    reownProjectId: '',
                    storeBuild: true,
                  ),
                ),
                marketRepositoryProvider.overrideWithValue(_Market()),
                sellerRepositoryProvider.overrideWithValue(_Seller()),
              ],
              child: MaterialApp.router(
                debugShowCheckedModeBanner: false,
                theme: AppTheme.light(),
                routerConfig: router,
              ),
            ),
          ),
        );
        await _settle(tester);
        final images = tester.widgetList<Image>(find.byType(Image)).toList();
        await tester.runAsync(() async {
          for (final image in images) {
            await precacheImage(image.image, key.currentContext!);
          }
        });
        await _settle(tester);
        for (final step in steps) {
          await step(tester);
        }
        final problem = tester.takeException();
        if (problem != null) {
          // ignore: avoid_print
          print('EXCEPTION $name $size: $problem');
        }
        final boundary =
            key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
        final file = File('$_out/${size.width.toInt()}/$name.png');
        await tester.runAsync(() async {
          final image = await boundary.toImage();
          final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
          await file.parent.create(recursive: true);
          await file.writeAsBytes(bytes!.buffer.asUint8List());
          image.dispose();
        });
        await tester.pumpWidget(const SizedBox.shrink());
        router.dispose();
      }
    }
  });
}
